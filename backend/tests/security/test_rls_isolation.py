"""Row-level-security isolation against a REAL PostgreSQL connection pool (P0-1).

Runs only with TEST_DATABASE_URL (throwaway DB). Uses the production binding code path
`app.db.database.get_db(school_id)` on a pool of a NON-bypass role, commits, and deliberately reuses
the same few connections for alternating schools.
"""

import asyncio

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.models.exam import Exam, ExamAttempt
from app.models.question_bank import Question

from pg_support import tenant_session, use_app_pool

MODELS = {"exams": Exam, "exam_attempts": ExamAttempt, "questions": Question}


async def _school_ids(session, table: str) -> set:
    rows = await session.execute(text(f"SELECT DISTINCT school_id FROM {table}"))
    return {str(r[0]) for r in rows}


async def _counts(session) -> dict:
    out = {}
    for table in MODELS:
        out[table] = (await session.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one()
    return out


def test_test_role_really_enforces_rls(pg):
    pg.run(pg.assert_role_enforces_rls())


@pytest.mark.parametrize("who,other", [("Alpha", "Beta"), ("Beta", "Alpha")])
def test_school_sees_only_its_own_rows(pg, monkeypatch, who, other):
    use_app_pool(monkeypatch, pg)
    mine, theirs = pg.schools[who], pg.schools[other]

    async def go():
        async with tenant_session(mine["school_id"]) as s:
            for table in MODELS:
                assert await _school_ids(s, table) <= {str(mine["school_id"])}, f"{table} leaked another school"
            assert (await s.execute(text("SELECT count(*) FROM exams WHERE id = :i"), {"i": theirs["exam_id"]})).scalar_one() == 0
            assert (await s.execute(text("SELECT count(*) FROM exam_attempts WHERE id = :i"), {"i": theirs["attempt_id"]})).scalar_one() == 0
            assert (await s.execute(text("SELECT count(*) FROM questions WHERE id = ANY(:ids)"), {"ids": theirs["question_ids"]})).scalar_one() == 0
            assert (await s.execute(text("SELECT count(*) FROM exams WHERE id = :i"), {"i": mine["exam_id"]})).scalar_one() == 1

    pg.run(go())


def test_pooled_connection_reuse_never_leaks_tenant_across_commits(pg, monkeypatch):
    """pool_size=1/max_overflow=0 forces every session onto the SAME physical connection."""
    use_app_pool(monkeypatch, pg, pool_size=1, max_overflow=0)
    order = ["Alpha", "Beta"] * 15

    async def go():
        pids = set()
        for label in order:
            me = pg.schools[label]
            async with tenant_session(me["school_id"]) as s:
                pids.add((await s.execute(text("SELECT pg_backend_pid()"))).scalar_one())
                for table in MODELS:
                    assert await _school_ids(s, table) == {str(me["school_id"])}, f"{label}: {table} saw the wrong school"
                await s.commit()  # production code commits; the tenant binding must survive and then be reset
        return pids

    assert len(pg.run(go())) == 1, "expected a single reused backend connection"


def test_concurrent_requests_from_two_schools_stay_isolated(pg, monkeypatch):
    use_app_pool(monkeypatch, pg, pool_size=3, max_overflow=0)

    async def one(label: str) -> None:
        me = pg.schools[label]
        async with tenant_session(me["school_id"]) as s:
            await asyncio.sleep(0)  # interleave
            assert await _school_ids(s, "exams") == {str(me["school_id"])}
            assert await _school_ids(s, "exam_attempts") == {str(me["school_id"])}
            assert await _school_ids(s, "questions") == {str(me["school_id"])}

    async def go():
        await asyncio.gather(*[one("Alpha" if i % 2 == 0 else "Beta") for i in range(40)])

    pg.run(go())


def test_school_cannot_write_rows_for_another_school(pg, monkeypatch):
    use_app_pool(monkeypatch, pg)
    a, b = pg.schools["Alpha"], pg.schools["Beta"]

    async def go():
        async with tenant_session(a["school_id"]) as s:
            # UPDATE of the other school's exam matches no visible rows.
            res = await s.execute(text("UPDATE exams SET title = 'hijacked' WHERE id = :i"), {"i": b["exam_id"]})
            assert res.rowcount == 0
            res = await s.execute(text("DELETE FROM exam_attempts WHERE id = :i"), {"i": b["attempt_id"]})
            assert res.rowcount == 0
            await s.rollback()
        async with tenant_session(a["school_id"]) as s:
            with pytest.raises(DBAPIError):  # INSERT for another school violates the policy
                await s.execute(
                    text("INSERT INTO exams (id, title, school_id, class_level, subject, duration_minutes, total_marks, status) "
                         "VALUES (gen_random_uuid(), 'x', :sid, 12, 'Physics', 10, 1, 'Scheduled')"),
                    {"sid": b["school_id"]},
                )
            await s.rollback()

    pg.run(go())
    async def verify():
        async with pg.admin_sm() as s:
            return (await s.execute(text("SELECT title FROM exams WHERE id = :i"), {"i": b["exam_id"]})).scalar_one()
    assert pg.run(verify()) != "hijacked"


def test_tenant_binding_is_cleared_when_session_ends(pg, monkeypatch):
    use_app_pool(monkeypatch, pg, pool_size=1, max_overflow=0)
    a = pg.schools["Alpha"]

    async def go():
        async with tenant_session(a["school_id"]) as s:
            await s.execute(text("SELECT 1"))
        # same physical connection, new unscoped session
        sm = __import__("app.db.database", fromlist=["AsyncSessionLocal"]).AsyncSessionLocal
        async with sm() as raw:
            return (await raw.execute(text("SELECT coalesce(current_setting('app.current_school_id', true), '')"))).scalar_one()

    assert pg.run(go()) == "", "tenant id leaked onto the pooled connection after the request ended"


@pytest.mark.xfail(
    reason="P0-1 known gap: the policy keeps `current_setting(...) IS NULL OR ...`, so a session that never "
           "bound a tenant sees every school. Expected to pass once policies fail closed.",
    strict=False,
)
def test_unbound_session_fails_closed(pg, monkeypatch):
    use_app_pool(monkeypatch, pg, pool_size=1, max_overflow=0)

    async def go():
        async with tenant_session(None) as s:
            return await _counts(s)

    counts = pg.run(go())
    assert all(n == 0 for n in counts.values()), f"unbound session saw rows: {counts}"

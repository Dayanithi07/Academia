"""Exam flow on a REAL PostgreSQL: start -> autosave -> submit (idempotent) -> grade, plus deadline,
sweeper and duplicate-submit behaviour. Only runs with TEST_DATABASE_URL (throwaway DB).

Valkey/Redis is replaced by an in-memory fake (autosave state, deadline cache, submit lock); every
database call goes through the production `get_db(school_id)` binding on a NON-bypass role.
"""

import asyncio
from uuid import uuid4
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.schemas.exam import ExamSubmitRequest
from app.services import exam_service as exam_service_module
from app.services.exam_service import ExamService

from pg_support import snapshot, tenant_session, use_app_pool


@pytest.fixture
def fake_valkey(monkeypatch):
    state = SimpleNamespace(autosave={}, deadlines={}, locks=set())

    async def set_deadline(attempt_id, deadline):
        state.deadlines[attempt_id] = deadline
        return deadline

    async def get_deadline(attempt_id):
        return state.deadlines.get(attempt_id)

    async def get_autosave(attempt_id):
        return state.autosave.get(attempt_id)

    async def delete_autosave(attempt_id):
        state.autosave.pop(attempt_id, None)

    async def acquire_lock(key):  # SET NX semantics
        if key in state.locks:
            return False
        state.locks.add(key)
        return True

    monkeypatch.setattr(exam_service_module, "set_exam_deadline", set_deadline)
    monkeypatch.setattr(exam_service_module, "get_exam_deadline", get_deadline)
    monkeypatch.setattr(exam_service_module, "get_autosave_state", get_autosave)
    monkeypatch.setattr(exam_service_module, "delete_autosave_state", delete_autosave)
    monkeypatch.setattr(exam_service_module, "acquire_submit_lock", acquire_lock)
    return state


@pytest.fixture
def school(pg, monkeypatch, fake_valkey):
    """A fresh school whose seeded attempt is removed, so the student can start from scratch."""
    use_app_pool(monkeypatch, pg, pool_size=3, max_overflow=2)
    ids = pg.run(pg.seed_school("Flow"))

    async def clear():
        async with pg.admin_sm() as s:
            await s.execute(text("DELETE FROM exam_attempts WHERE id = :i"), {"i": ids["attempt_id"]})
            await s.commit()

    pg.run(clear())
    return ids


def _svc(ids):
    """Run `fn(service)` in a tenant-bound session like an authenticated request."""

    async def call(fn):
        async with tenant_session(ids["school_id"]) as db:
            return snapshot(await fn(ExamService(db)))

    return call


def _admin(pg, sql, **params):
    async def go():
        async with pg.admin_sm() as s:
            res = await s.execute(text(sql), params)
            await s.commit()
            return res

    return pg.run(go())


def _scalar(pg, sql, **params):
    async def go():
        async with pg.admin_sm() as s:
            return (await s.execute(text(sql), params)).scalar_one()

    return pg.run(go())


def _start(pg, ids):
    return pg.run(_svc(ids)(lambda s: s.start_exam(ids["exam_id"], ids["student_id"], ids["student_name"], ids["school_id"])))


def test_full_flow_start_autosave_submit_idempotent_then_grade(pg, school, fake_valkey):
    ids = school
    started = _start(pg, ids)
    assert len(started.questions) == 3 and started.server_deadline > datetime.now(timezone.utc)
    attempt_id = started.attempt_id

    # start again: resumes the same attempt, never a second row
    assert _start(pg, ids).attempt_id == attempt_id
    assert _scalar(pg, "SELECT count(*) FROM exam_attempts WHERE exam_id = :e", e=ids["exam_id"]) == 1

    q1, q2, q3 = [str(q.id) for q in started.questions]
    fake_valkey.autosave[str(attempt_id)] = {"answers": {q1: "autosaved one"}, "marked_ids": []}
    resumed = _start(pg, ids)
    assert resumed.saved_answers == {q1: "autosaved one"}

    body = ExamSubmitRequest(attempt_id=attempt_id, idempotency_key=f"idem-key-{uuid4().hex}", answers={q2: "final two"})
    submit = lambda: pg.run(_svc(ids)(lambda s: s.submit_exam(body, ids["student_id"], ids["exam_id"], ids["school_id"])))
    first = submit()
    assert first.status == "Submitted" and first.submit_reason == "student"
    assert first.answers == {q1: "autosaved one", q2: "final two"}, "autosave must be merged with final answers"

    retry = submit()  # same key: idempotent
    assert retry.id == first.id and retry.submitted_at == first.submitted_at
    other_key = ExamSubmitRequest(attempt_id=attempt_id, idempotency_key=f"idem-key-{uuid4().hex}", answers={q3: "late edit"})
    again = pg.run(_svc(ids)(lambda s: s.submit_exam(other_key, ids["student_id"], ids["exam_id"], ids["school_id"])))
    assert again.id == first.id and q3 not in (again.answers or {}), "a submitted attempt cannot be changed"
    assert _scalar(pg, "SELECT count(*) FROM exam_attempts WHERE exam_id = :e", e=ids["exam_id"]) == 1

    with pytest.raises(HTTPException) as err:
        _start(pg, ids)
    assert err.value.status_code == 409  # already submitted

    # grading
    grade = lambda sid=ids["school_id"], **kw: pg.run(
        _svc({**ids, "school_id": sid})(lambda s: s.grade_subjective(ids["exam_id"], attempt_id, sid, **kw))
    )
    _admin(pg, "UPDATE exams SET closes_at = now() + interval '1 hour', opens_at = now() - interval '1 hour' WHERE id = :e", e=ids["exam_id"])
    with pytest.raises(HTTPException) as err:
        grade(question_scores={q1: 2, q2: 1})
    assert err.value.status_code == 409, "scripts must stay closed until the exam closes"

    _admin(pg, "UPDATE exams SET closes_at = now() - interval '1 minute', opens_at = now() - interval '2 hours' WHERE id = :e", e=ids["exam_id"])
    graded = grade(question_scores={q1: 2, q2: 1})
    assert graded.status == "Evaluated" and graded.score == 3.0
    with pytest.raises(HTTPException) as err:
        grade(question_scores={q1: 99})
    assert err.value.status_code == 422

    other = pg.schools["Alpha"]
    with pytest.raises(HTTPException) as err:  # another school's teacher cannot grade this script
        grade(sid=other["school_id"], score=1)
    assert err.value.status_code == 404


def test_late_submit_after_grace_keeps_only_autosaved_answers(pg, school, fake_valkey):
    ids = school
    started = _start(pg, ids)
    q1, q2, _q3 = [str(q.id) for q in started.questions]
    fake_valkey.autosave[str(started.attempt_id)] = {"answers": {q1: "saved in time"}, "marked_ids": []}
    _admin(pg, "UPDATE exam_attempts SET deadline_at = now() - interval '5 minutes' WHERE id = :a", a=started.attempt_id)

    body = ExamSubmitRequest(attempt_id=started.attempt_id, idempotency_key=f"late-key-{uuid4().hex}", answers={q2: "typed after the deadline"})
    result = pg.run(_svc(ids)(lambda s: s.submit_exam(body, ids["student_id"], ids["exam_id"], ids["school_id"])))
    assert result.status == "Submitted" and result.submit_reason == "timeout"
    assert result.answers == {q1: "saved in time"}
    assert result.submitted_at <= datetime.now(timezone.utc) - timedelta(minutes=4), "submit time is capped at the deadline"


def test_start_after_deadline_closes_the_attempt(pg, school):
    ids = school
    started = _start(pg, ids)
    _admin(pg, "UPDATE exam_attempts SET deadline_at = now() - interval '1 minute' WHERE id = :a", a=started.attempt_id)
    with pytest.raises(HTTPException) as err:
        _start(pg, ids)
    assert err.value.status_code == 409
    assert _scalar(pg, "SELECT status FROM exam_attempts WHERE id = :a", a=started.attempt_id) == "Submitted"


def test_sweeper_closes_only_expired_attempts_of_its_school_once(pg, school):
    ids = school
    started = _start(pg, ids)
    _admin(pg, "UPDATE exam_attempts SET deadline_at = now() - interval '1 minute' WHERE id = :a", a=started.attempt_id)
    count = lambda: pg.run(_svc(ids)(lambda s: s.close_expired_attempts(school_id=ids["school_id"])))
    assert count() == 1
    assert _scalar(pg, "SELECT submit_reason FROM exam_attempts WHERE id = :a", a=started.attempt_id) == "timeout"
    assert count() == 0, "second sweep must be a no-op"
    # the other school's still-open attempt is untouched
    alpha = pg.schools["Alpha"]
    assert _scalar(pg, "SELECT status FROM exam_attempts WHERE id = :a", a=alpha["attempt_id"]) == "In Progress"


def test_duplicate_concurrent_submits_leave_one_submitted_attempt(pg, school):
    ids = school
    started = _start(pg, ids)
    q1 = str(started.questions[0].id)
    body = ExamSubmitRequest(attempt_id=started.attempt_id, idempotency_key=f"race-key-{uuid4().hex}", answers={q1: "x"})

    async def attempt():
        try:
            async with tenant_session(ids["school_id"]) as db:
                res = snapshot(await ExamService(db).submit_exam(body, ids["student_id"], ids["exam_id"], ids["school_id"]))
                return ("ok", res.id)
        except HTTPException as exc:
            return ("http", exc.status_code)

    async def burst():
        return await asyncio.gather(*[attempt() for _ in range(6)])

    results = pg.run(burst())
    assert any(kind == "ok" for kind, _ in results)
    assert all(kind == "ok" and val == started.attempt_id or (kind == "http" and val == 409) for kind, val in results), results
    assert _scalar(pg, "SELECT count(*) FROM exam_attempts WHERE exam_id = :e AND status = 'Submitted'", e=ids["exam_id"]) == 1
    # a client retry after the burst settles returns the same attempt
    retry = pg.run(_svc(ids)(lambda s: s.submit_exam(body, ids["student_id"], ids["exam_id"], ids["school_id"])))
    assert retry.id == started.attempt_id


def test_student_cannot_submit_or_start_in_another_school(pg, school):
    ids = school
    started = _start(pg, ids)
    alpha = pg.schools["Alpha"]
    body = ExamSubmitRequest(attempt_id=started.attempt_id, idempotency_key=f"xschool-key-{uuid4().hex}", answers={})

    async def call(fn):
        async with tenant_session(alpha["school_id"]) as db:
            return snapshot(await fn(ExamService(db)))

    with pytest.raises(HTTPException) as err:
        pg.run(call(lambda s: s.submit_exam(body, ids["student_id"], ids["exam_id"], alpha["school_id"])))
    assert err.value.status_code == 404
    with pytest.raises(HTTPException) as err:
        pg.run(call(lambda s: s.start_exam(ids["exam_id"], ids["student_id"], "x", alpha["school_id"])))
    assert err.value.status_code == 404

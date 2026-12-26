"""Paper approval workflow on a REAL PostgreSQL: Draft -> Submitted -> Approved / Rejected -> resubmit,
self-approval blocked, wrong-state and cross-school attempts refused. Needs TEST_DATABASE_URL."""

import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models.question_bank import Paper, Question
from app.services.paper_service import PaperService

from pg_support import snapshot, tenant_session, use_app_pool


@pytest.fixture
def env(pg, monkeypatch):
    use_app_pool(monkeypatch, pg, pool_size=2, max_overflow=2)
    ids = pg.run(pg.seed_school("Papers"))

    async def draft():
        async with pg.admin_sm() as s:
            paper = Paper(school_id=ids["school_id"], uploaded_by_id=ids["teacher_id"], title=f"Draft {uuid.uuid4().hex[:6]}", board="CBSE",
                          class_level=12, subject="Physics", chapter="Current Electricity", topic="Ohm's law", resource_type="Question Paper",
                          year="2024", r2_key=f"papers/{uuid.uuid4().hex}.pdf", file_size_bytes=2048, status="Draft", visibility="Private")
            s.add(paper)
            await s.flush()
            s.add_all([Question(paper_id=paper.id, school_id=ids["school_id"], stem=f"Distinct draft question {uuid.uuid4().hex} about resistivity",
                                board="CBSE", class_level=12, subject="Physics", chapter="Current Electricity", topic="Ohm's law", marks=2,
                                difficulty="Easy", confidence=0.8, status="Draft") for _ in range(2)])
            await s.commit()
            return paper.id

    ids["new_paper"] = lambda: pg.run(draft())
    return ids


def _call(pg, ids, fn, school_id=None):
    async def go():
        async with tenant_session(school_id or ids["school_id"]) as db:
            return snapshot(await fn(PaperService(db)))

    return pg.run(go())


def _status(pg, paper_id):
    async def go():
        async with pg.admin_sm() as s:
            paper = (await s.execute(text("SELECT status FROM papers WHERE id = :i"), {"i": paper_id})).scalar_one()
            qs = (await s.execute(text("SELECT DISTINCT status FROM questions WHERE paper_id = :i"), {"i": paper_id})).scalars().all()
            return paper, sorted(qs)

    return pg.run(go())


def test_draft_to_submitted_to_approved_self_approval_blocked(pg, env):
    paper_id = env["new_paper"]()
    sid = env["school_id"]
    assert _status(pg, paper_id)[0] == "Draft"

    with pytest.raises(HTTPException) as err:  # cannot approve a draft
        _call(pg, env, lambda s: s.approve_paper(paper_id, sid, approver_id=env["hod_id"]))
    assert err.value.status_code == 400

    submitted = _call(pg, env, lambda s: s.submit_paper(paper_id, school_id=sid))
    assert submitted.status == "Submitted"
    with pytest.raises(HTTPException) as err:  # cannot submit twice
        _call(pg, env, lambda s: s.submit_paper(paper_id, school_id=sid))
    assert err.value.status_code == 400

    with pytest.raises(HTTPException) as err:  # the uploader cannot approve their own paper
        _call(pg, env, lambda s: s.approve_paper(paper_id, sid, approver_id=env["teacher_id"]))
    assert err.value.status_code == 403
    assert _status(pg, paper_id)[0] == "Submitted"

    other = pg.schools["Alpha"]["school_id"]
    with pytest.raises(HTTPException) as err:  # another school's HOD cannot see or approve it
        _call(pg, env, lambda s: s.approve_paper(paper_id, other, approver_id=pg.schools["Alpha"]["hod_id"]), school_id=other)
    assert err.value.status_code == 404

    approved = _call(pg, env, lambda s: s.approve_paper(paper_id, sid, visibility="Private", approver_id=env["hod_id"]))
    assert approved.status == "Approved"
    assert _status(pg, paper_id) == ("Approved", ["Approved"]), "approval promotes every question of the paper"
    with pytest.raises(HTTPException) as err:  # an approved paper cannot be approved or submitted again
        _call(pg, env, lambda s: s.approve_paper(paper_id, sid, approver_id=env["hod_id"]))
    assert err.value.status_code == 400


def test_reject_then_resubmit_then_approve(pg, env):
    paper_id = env["new_paper"]()
    sid = env["school_id"]
    _call(pg, env, lambda s: s.submit_paper(paper_id, school_id=sid))
    rejected = _call(pg, env, lambda s: s.reject_paper(paper_id, "  Fix question 2 wording  ", sid))
    assert rejected.status == "Rejected" and rejected.hod_feedback == "Fix question 2 wording"
    with pytest.raises(HTTPException) as err:
        _call(pg, env, lambda s: s.reject_paper(paper_id, "again", sid))
    assert err.value.status_code == 400

    assert _call(pg, env, lambda s: s.submit_paper(paper_id, school_id=sid)).status == "Submitted"
    approved = _call(pg, env, lambda s: s.approve_paper(paper_id, sid, approver_id=env["hod_id"]))
    assert approved.status == "Approved"


def test_public_approval_waits_for_admin(pg, env):
    paper_id = env["new_paper"]()
    sid = env["school_id"]
    _call(pg, env, lambda s: s.submit_paper(paper_id, school_id=sid))
    approved = _call(pg, env, lambda s: s.approve_paper(paper_id, sid, visibility="Public", approver_id=env["hod_id"]))
    assert approved.status == "Approved" and approved.admin_approval_status == "Pending"

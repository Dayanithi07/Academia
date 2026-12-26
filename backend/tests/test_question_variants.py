"""Tests for F-8 Option A: Question.variant_of and 'Variant' duplicate resolution."""

import asyncio
from types import SimpleNamespace
from uuid import uuid4

import app.main  # noqa: F401  (ensures repo root is on sys.path)
from app.api.v1.endpoints.hod import resolve_duplicate
from app.dependencies.auth import CurrentUser
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import DuplicateResolveRequest
from app.services.audit_service import AuditService


def test_resolve_duplicate_variant_links_candidate_and_keeps_both(monkeypatch):
    school_id = uuid4()
    source_id = uuid4()
    candidate_id = uuid4()
    flag_id = uuid4()

    flag = SimpleNamespace(
        id=flag_id,
        school_id=school_id,
        source_question_id=source_id,
        candidate_question_id=candidate_id,
        resolution="Pending",
        hod_note=None,
    )
    cand = SimpleNamespace(
        id=candidate_id,
        school_id=school_id,
        status="Approved",
        variant_of=None,
    )

    async def fake_resolve(self, fid, resolution, sid, hod_note=None):
        flag.resolution = resolution
        flag.hod_note = hod_note
        return flag

    async def fake_get_q(self, qid, school_id=None):
        return cand if qid == candidate_id else None

    async def fake_audit(self, **kw):
        return None

    class _FakeDB:
        def __init__(self):
            self.commits = 0

        async def commit(self):
            self.commits += 1

    monkeypatch.setattr(PaperRepository, "resolve_duplicate", fake_resolve)
    monkeypatch.setattr(PaperRepository, "get_question", fake_get_q)
    monkeypatch.setattr(AuditService, "record", fake_audit)

    db = _FakeDB()
    hod_user = CurrentUser(user_id=str(uuid4()), role="HOD", school_id=str(school_id))
    body = DuplicateResolveRequest(resolution="Variant", note="2M vs 5M version")

    res = asyncio.run(resolve_duplicate(flag_id, body, current_user=hod_user, db=db))
    assert res["resolution"] == "Variant"
    assert cand.variant_of == source_id
    assert db.commits == 1

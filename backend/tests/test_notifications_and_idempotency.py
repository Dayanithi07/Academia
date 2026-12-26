"""In-app notifications on exam/result/takedown/registration events and idempotency-key safety."""

import asyncio
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError

from app.repositories import notification_repo as nr
from app.schemas.exam import ExamSubmitRequest
from app.services import exam_service as svc

SCHOOL = uuid4()


def run(coro):
    return asyncio.run(coro)


class FakeNotes:
    emitted: list = []
    fail = False

    def __init__(self, db=None):
        pass

    async def emit_safe(self, **kw):
        if FakeNotes.fail:
            return None  # mimics real emit_safe swallowing errors
        FakeNotes.emitted.append(kw)

    emit = emit_safe


@pytest.fixture(autouse=True)
def fake_notes(monkeypatch):
    FakeNotes.emitted = []
    FakeNotes.fail = False
    monkeypatch.setattr(nr, "NotificationRepository", FakeNotes)
    yield


def test_emit_safe_swallows_failure():
    class Db:
        async def rollback(self):
            pass

    repo = nr.NotificationRepository(Db())

    async def boom(**kw):
        raise RuntimeError("secret detail")

    repo.emit = boom
    assert run(repo.emit_safe(school_id=SCHOOL, title="t", detail="d")) is None


def _service(attempts, exam=None, fail_save=False):
    class Repo:
        db = SimpleNamespace(rollback=_noop)

        async def get_attempt_by_idempotency(self, key):
            return next((a for a in attempts if a.idempotency_key == key), None)

        async def get_attempt(self, attempt_id, school_id=None):
            return next((a for a in attempts if a.id == attempt_id), None)

        async def get_exam(self, exam_id, school_id=None):
            return exam

        async def save_attempt(self, attempt):
            if fail_save:
                raise IntegrityError("x", {}, Exception("dup"))
            return attempt

        async def create_exam(self, e):
            e.id = uuid4()
            return e

    s = svc.ExamService.__new__(svc.ExamService)
    s.exams = Repo()
    s.papers = None
    return s


async def _noop(*a, **k):
    return None


@pytest.fixture
def timer(monkeypatch):
    async def get_state(_):
        return {}

    async def lock(_):
        return True

    monkeypatch.setattr(svc, "get_autosave_state", get_state)
    monkeypatch.setattr(svc, "delete_autosave_state", _noop)
    monkeypatch.setattr(svc, "acquire_submit_lock", lock)
    monkeypatch.setattr(svc, "get_exam_deadline", _noop)


def _attempt(student, key="x-start", status="In Progress"):
    return SimpleNamespace(
        id=uuid4(), student_id=student, exam_id=uuid4(), school_id=SCHOOL, status=status,
        idempotency_key=key, deadline_at=datetime.now(timezone.utc) + timedelta(minutes=5),
        answers=None, score=None, submitted_at=None, submit_reason=None,
    )


def _submit(s, a, student, key="shared-key"):
    async def own(*args, **kw):
        return a

    s.require_own_attempt = own
    body = ExamSubmitRequest(attempt_id=a.id, idempotency_key=key, answers={})
    return run(s.submit_exam(body, student))


def test_two_students_same_key_do_not_collide(timer):
    a1, a2 = _attempt(uuid4()), _attempt(uuid4())
    s = _service([a1, a2], exam=SimpleNamespace(school_id=SCHOOL))
    r1 = _submit(s, a1, a1.student_id)
    r2 = _submit(s, a2, a2.student_id)
    assert r1 is a1 and r2 is a2
    assert a1.idempotency_key != a2.idempotency_key


def test_same_student_retry_returns_same_attempt(timer):
    a = _attempt(uuid4())
    s = _service([a], exam=SimpleNamespace(school_id=SCHOOL))
    first = _submit(s, a, a.student_id)
    again = _submit(s, a, a.student_id)
    assert first is again is a


def test_legacy_plain_key_still_recognised(timer):
    a = _attempt(uuid4(), key="shared-key", status="Submitted")
    s = _service([a])
    assert _submit(s, a, a.student_id) is a


def test_foreign_attempt_never_returned(timer):
    other = _attempt(uuid4(), key="shared-key", status="Submitted")
    mine = _attempt(uuid4())
    s = _service([other, mine], exam=SimpleNamespace(school_id=SCHOOL))
    assert _submit(s, mine, mine.student_id) is mine


def test_integrity_error_becomes_409(timer):
    a = _attempt(uuid4())
    s = _service([a], exam=SimpleNamespace(school_id=SCHOOL), fail_save=True)
    with pytest.raises(HTTPException) as e:
        _submit(s, a, a.student_id)
    assert e.value.status_code == 409


def test_publish_notifies_students():
    s = _service([])
    exam = SimpleNamespace(
        title="Mid", subject="Physics", duration_minutes=60,
        opens_at=datetime.now(timezone.utc) + timedelta(days=1), closes_at=None,
    )
    run(s._notify_published(exam, SCHOOL))
    n = FakeNotes.emitted[0]
    assert n["target_role"] == "Student" and n["path"] == "/student/exams"
    assert "opens" in n["detail"] and "Mid" in n["detail"]


def test_grade_notifies_student_results(timer):
    student = uuid4()
    a = _attempt(student, status="Submitted")
    a.exam_id = uuid4()
    a.max_score = 10
    a.appeal_status = None
    exam = SimpleNamespace(school_id=SCHOOL, title="Mid", closes_at=None)
    s = _service([a], exam=exam)

    async def req(*args, **kw):
        return exam

    s.require_school_exam = req
    run(s.grade_subjective(a.exam_id, a.id, SCHOOL, score=5))
    n = FakeNotes.emitted[0]
    assert n["target_user_id"] == student and n["path"] == "/student/results"
    assert a.status == "Evaluated"


def test_grade_succeeds_when_emit_fails(timer):
    FakeNotes.fail = True
    a = _attempt(uuid4(), status="Submitted")
    a.max_score = 10
    a.appeal_status = None
    exam = SimpleNamespace(school_id=SCHOOL, title="Mid", closes_at=None)
    s = _service([a], exam=exam)

    async def req(*args, **kw):
        return exam

    s.require_school_exam = req
    assert run(s.grade_subjective(a.exam_id, a.id, SCHOOL, score=5)) is a

"""Open/close window, per-attempt deadline, closing sweep and integrity events."""

import asyncio
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.models.exam import Exam, ExamAttempt
from app.schemas.exam import (
    AttemptEventIn,
    AttemptEventsRequest,
    ExamCreate,
    ExamOut,
    effective_status,
)
from app.services import exam_service as svc

NOW = datetime.now(timezone.utc)
SCHOOL = uuid4()


def run(coro):
    return asyncio.run(coro)


class FakeRepo:
    def __init__(self, exam=None, attempts=None):
        self.exam = exam
        self.attempts = attempts or []
        self.events = []

    async def get_exam(self, exam_id, school_id=None):
        return self.exam

    async def get_exams_by_ids(self, exam_ids, school_id=None):
        if self.exam and self.exam.id in exam_ids:
            if school_id is None or self.exam.school_id == school_id:
                return {self.exam.id: self.exam}
        return {}

    async def save_attempt(self, attempt):
        return attempt

    async def create_attempt(self, attempt):
        attempt.id = uuid4()
        attempt.violation_count = 0
        self.attempts.append(attempt)
        return attempt

    async def list_student_attempts(self, student_id, school_id=None):
        return [a for a in self.attempts if a.student_id == student_id]

    async def list_expired_attempts(self, now, school_id=None, exam_id=None, limit=200):
        return [a for a in self.attempts if a.status == "In Progress" and a.deadline_at <= now]

    async def get_attempt(self, attempt_id, school_id=None):
        return next((a for a in self.attempts if a.id == attempt_id), None)

    async def count_events(self, attempt_id):
        return len(self.events)

    async def add_events(self, events, attempt, counted):
        self.events.extend(events)
        attempt.violation_count = (attempt.violation_count or 0) + counted


@pytest.fixture
def service(monkeypatch):
    store = {}

    async def noop(*a, **k):
        return None

    async def get_state(attempt_id):
        return store.get(attempt_id)

    monkeypatch.setattr(svc, "get_autosave_state", get_state)
    monkeypatch.setattr(svc, "delete_autosave_state", noop)
    monkeypatch.setattr(svc, "set_exam_deadline", noop)
    monkeypatch.setattr(svc, "get_exam_deadline", noop)

    def make(exam, attempts=None):
        s = svc.ExamService.__new__(svc.ExamService)
        s.exams = FakeRepo(exam, attempts)

        async def questions(_exam):
            return [SimpleNamespace(id=uuid4(), stem="q", marks=2, options=None, correct_option="A")]

        s.questions_for = questions
        return s

    make.store = store
    return make


def exam(**kw):
    base = dict(
        id=uuid4(), school_id=SCHOOL, class_level=10, subject="Maths", duration_minutes=60,
        total_marks=10, status="Live", opens_at=None, closes_at=None,
        violation_policy="warn", max_violations=3, title="T",
    )
    base.update(kw)
    return SimpleNamespace(**base)


def body(**kw):
    base = dict(title="Unit test", class_level=10, subject="Maths", duration_minutes=60, total_marks=50)
    base.update(kw)
    return ExamCreate(**base)


def attempt(ex, **kw):
    base = dict(
        id=uuid4(), exam_id=ex.id, student_id=uuid4(), student_name="S", started_at=NOW,
        deadline_at=NOW + timedelta(minutes=30), max_score=2.0, status="In Progress",
        school_id=SCHOOL, violation_count=0, answers=None,
    )
    base.update(kw)
    return SimpleNamespace(**base)


def test_window_rules():
    v = svc.ExamService._validate_window
    assert v(body()) == (None, None)
    with pytest.raises(HTTPException) as e:
        v(body(publish=True, opens_at=NOW + timedelta(hours=1), closes_at=NOW + timedelta(minutes=90)))
    assert "shorter than the examination duration" in e.value.detail
    with pytest.raises(HTTPException):
        v(body(opens_at=NOW + timedelta(hours=2), closes_at=NOW + timedelta(hours=1)))
    with pytest.raises(HTTPException):
        v(body(publish=True, opens_at=NOW - timedelta(hours=3), closes_at=NOW - timedelta(hours=1)))
    with pytest.raises(HTTPException):
        v(body(publish=True, opens_at=NOW + timedelta(hours=1)))  # no closing time
    opens, closes = v(body(publish=True, closes_at=NOW + timedelta(hours=3)))
    assert opens is not None and closes is not None  # opens now by default


def test_naive_datetimes_rejected():
    with pytest.raises(ValueError):
        body(opens_at=datetime(2030, 1, 1, 10, 0))


def test_effective_status_follows_the_clock():
    o, c = NOW + timedelta(hours=1), NOW + timedelta(hours=3)
    assert effective_status("Live", o, c) == "Scheduled"
    assert effective_status("Live", NOW - timedelta(hours=1), c) == "Live"
    assert effective_status("Live", NOW - timedelta(hours=4), NOW - timedelta(hours=1)) == "Completed"
    assert effective_status("Live", None, None) == "Live"
    assert effective_status("Scheduled", None, None) == "Scheduled"


def test_start_blocked_outside_window(service):
    ex = exam(opens_at=NOW + timedelta(hours=1), closes_at=NOW + timedelta(hours=3))
    with pytest.raises(HTTPException) as e:
        run(service(ex).start_exam(ex.id, uuid4(), "S", SCHOOL))
    assert "not opened" in e.value.detail
    ex = exam(opens_at=NOW - timedelta(hours=3), closes_at=NOW - timedelta(minutes=1))
    with pytest.raises(HTTPException) as e:
        run(service(ex).start_exam(ex.id, uuid4(), "S", SCHOOL))
    assert "closed" in e.value.detail


def test_deadline_is_capped_by_closing_time(service):
    closes = NOW + timedelta(minutes=20)
    ex = exam(opens_at=NOW - timedelta(minutes=5), closes_at=closes)
    res = run(service(ex).start_exam(ex.id, uuid4(), "S", SCHOOL))
    assert res.server_deadline == closes  # 60 min duration, only 20 left in the window
    ex2 = exam(closes_at=NOW + timedelta(hours=5))
    res2 = run(service(ex2).start_exam(ex2.id, uuid4(), "S", SCHOOL))
    # Measured from when the test runs, not from import time, so slow collection cannot break it.
    assert res2.server_deadline - datetime.now(timezone.utc) <= timedelta(minutes=60, seconds=5)
    assert res2.server_deadline - datetime.now(timezone.utc) >= timedelta(minutes=59)


def test_closing_finalises_open_attempts_from_autosave(service):
    ex = exam()
    a = attempt(ex, deadline_at=NOW - timedelta(seconds=1))
    live = attempt(ex)
    s = service(ex, [a, live])
    s.exams.get_exam = FakeRepo(ex).get_exam
    qid = None

    async def questions(_e):
        nonlocal qid
        q = SimpleNamespace(id=uuid4(), marks=2, correct_option="A")
        qid = str(q.id)
        return [q]

    s.questions_for = questions
    service.store[str(a.id)] = {"answers": {}}
    assert run(s.close_expired_attempts()) == 1
    assert a.status == "Submitted" and a.submit_reason == "timeout"
    assert a.submitted_at <= NOW  # stamped no later than the deadline
    assert live.status == "In Progress"


def test_violation_counting_and_auto_submit(service):
    ex = exam(violation_policy="auto_submit", max_violations=2)
    a = attempt(ex)
    s = service(ex, [a])
    req = lambda *kinds: AttemptEventsRequest(
        attempt_id=a.id, events=[AttemptEventIn(kind=k) for k in kinds]
    )
    res = run(s.record_events(req("copy", "window_blur", "tab_hidden"), a.student_id, ex.id, SCHOOL))
    assert res.violation_count == 1 and not res.auto_submitted  # copy/blur are logged, not counted
    res = run(s.record_events(req("fullscreen_exit"), a.student_id, ex.id, SCHOOL))
    assert res.violation_count == 2 and res.auto_submitted
    assert a.status == "Submitted" and a.submit_reason == "violations"


def test_warn_policy_never_auto_submits(service):
    ex = exam(violation_policy="warn", max_violations=1)
    a = attempt(ex)
    s = service(ex, [a])
    res = run(s.record_events(
        AttemptEventsRequest(attempt_id=a.id, events=[AttemptEventIn(kind="tab_hidden")] * 5),
        a.student_id, ex.id, SCHOOL))
    assert res.violation_count == 5 and not res.auto_submitted and a.status == "In Progress"


def test_events_are_capped_and_ownership_enforced(service):
    ex = exam()
    a = attempt(ex)
    s = service(ex, [a])
    s.exams.events = [object()] * svc.MAX_EVENTS_PER_ATTEMPT
    res = run(s.record_events(
        AttemptEventsRequest(attempt_id=a.id, events=[AttemptEventIn(kind="tab_hidden")]),
        a.student_id, ex.id, SCHOOL))
    assert res.violation_count == 0  # table full: nothing more stored or counted
    with pytest.raises(HTTPException) as e:  # another student's attempt
        run(s.record_events(
            AttemptEventsRequest(attempt_id=a.id, events=[AttemptEventIn(kind="copy")]),
            uuid4(), ex.id, SCHOOL))
    assert e.value.status_code == 404
    done = attempt(ex, status="Submitted")
    s.exams.attempts.append(done)
    with pytest.raises(HTTPException) as e:
        run(s.record_events(
            AttemptEventsRequest(attempt_id=done.id, events=[AttemptEventIn(kind="copy")]),
            done.student_id, ex.id, SCHOOL))
    assert e.value.status_code == 409


def test_grading_waits_for_closing_time(service):
    ex = exam(closes_at=NOW + timedelta(hours=1))
    a = attempt(ex, status="Submitted")
    s = service(ex, [a])
    with pytest.raises(HTTPException) as e:
        run(s.grade_subjective(ex.id, a.id, SCHOOL, 1.0))
    assert "close" in e.value.detail


def test_event_schema_rejects_unknown_kinds_and_huge_batches():
    with pytest.raises(ValueError):
        AttemptEventIn(kind="screenshot")
    with pytest.raises(ValueError):
        AttemptEventsRequest(attempt_id=uuid4(), events=[AttemptEventIn(kind="copy")] * 21)
    with pytest.raises(ValueError):
        AttemptEventIn(kind="copy", duration_ms=-1)


def test_exam_out_reports_computed_status():
    o = ExamOut(
        id=uuid4(), title="T", school_id=SCHOOL, class_level=10, subject="M", duration_minutes=30,
        total_marks=10, active_takers=0, status="Live",
        opens_at=NOW - timedelta(hours=3), closes_at=NOW - timedelta(hours=1),
    )
    assert o.status == "Completed"


def test_close_expired_attempts_batches_exam_lookup(service):
    ex = exam()
    a1 = attempt(ex, deadline_at=NOW - timedelta(minutes=5))
    a2 = attempt(ex, deadline_at=NOW - timedelta(minutes=2))
    s = service(ex, [a1, a2])
    batch_calls = []

    async def spy_get_exams_by_ids(exam_ids, school_id=None):
        batch_calls.append((set(exam_ids), school_id))
        return {ex.id: ex} if ex.id in exam_ids else {}

    async def fail_get_exam(*_args, **_kwargs):
        raise AssertionError("close_expired_attempts should not call get_exam in a loop")

    s.exams.get_exams_by_ids = spy_get_exams_by_ids
    s.exams.get_exam = fail_get_exam

    closed = run(s.close_expired_attempts(school_id=SCHOOL))
    assert closed == 2
    assert batch_calls == [({ex.id}, SCHOOL)]
    assert a1.status == "Submitted" and a1.submit_reason == "timeout"
    assert a2.status == "Submitted" and a2.submit_reason == "timeout"

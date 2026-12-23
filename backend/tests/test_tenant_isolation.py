"""Regression tests for Phase 1: Cross-school tenant isolation (S1) and grading bounds (S9)."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db
from app.main import app
from app.models.exam import Exam, ExamAttempt
from app.models.governance import ContentGrant, TakedownRequest
from app.models.question_bank import Paper, Question
from app.repositories.exam_repo import ExamRepository
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.paper_repo import PaperRepository
from app.repositories.user_repo import UserRepository
from app.services import exam_timer


class InMemoryDB:
    def __init__(self):
        self.users: list[SimpleNamespace] = []
        self.papers: list[Paper] = []
        self.questions: list[Question] = []
        self.exams: list[Exam] = []
        self.attempts: list[ExamAttempt] = []
        self.grants: list[ContentGrant] = []
        self.takedowns: list[TakedownRequest] = []

    def add(self, obj):
        if isinstance(obj, TakedownRequest):
            if not getattr(obj, "id", None):
                obj.id = uuid4()
            if not getattr(obj, "reported_at", None):
                obj.reported_at = datetime.now(timezone.utc)
            self.takedowns.append(obj)

    async def commit(self):
        return None

    async def refresh(self, obj):
        return obj

    async def delete(self, obj):
        if obj in self.questions:
            self.questions.remove(obj)


@pytest.fixture
def tenant_env(monkeypatch):
    db = InMemoryDB()
    now = datetime.now(timezone.utc)

    dpa_school_id = uuid4()
    sxh_school_id = uuid4()

    dpa_teacher = SimpleNamespace(
        id=uuid4(), school_id=dpa_school_id, role="Teacher", name="DPA Teacher"
    )
    dpa_hod = SimpleNamespace(
        id=uuid4(), school_id=dpa_school_id, role="HOD", name="DPA HOD"
    )
    dpa_student = SimpleNamespace(
        id=uuid4(), school_id=dpa_school_id, role="Student", name="DPA Student"
    )
    sxh_teacher = SimpleNamespace(
        id=uuid4(), school_id=sxh_school_id, role="Teacher", name="SXH Teacher"
    )
    sxh_hod = SimpleNamespace(
        id=uuid4(), school_id=sxh_school_id, role="HOD", name="SXH HOD"
    )
    sxh_student = SimpleNamespace(
        id=uuid4(), school_id=sxh_school_id, role="Student", name="SXH Student"
    )
    admin_user = SimpleNamespace(
        id=uuid4(), school_id=dpa_school_id, role="Admin", name="Platform Admin"
    )
    db.users.extend([
        dpa_teacher, dpa_hod, dpa_student,
        sxh_teacher, sxh_hod, sxh_student,
        admin_user,
    ])

    dpa_submitted_paper = Paper(
        id=uuid4(),
        school_id=dpa_school_id,
        uploaded_by_id=dpa_teacher.id,
        title="DPA Physics Paper",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Optics",
        topic="Ray Optics",
        resource_type="Previous Year Paper",
        year="2025",
        r2_key="papers/dpa.pdf",
        file_size_bytes=1024,
        status="Submitted",
        created_at=now,
        updated_at=now,
    )
    dpa_approved_paper = Paper(
        id=uuid4(),
        school_id=dpa_school_id,
        uploaded_by_id=dpa_teacher.id,
        title="DPA Approved Bank Paper",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Electrostatics",
        topic="Gauss Law",
        resource_type="Sample Paper",
        year="2025",
        r2_key="papers/dpa_approved.pdf",
        file_size_bytes=1024,
        status="Approved",
        created_at=now,
        updated_at=now,
    )
    sxh_approved_paper = Paper(
        id=uuid4(),
        school_id=sxh_school_id,
        uploaded_by_id=sxh_teacher.id,
        title="SXH Approved Math Paper",
        board="CBSE",
        class_level=12,
        subject="Mathematics",
        chapter="Calculus",
        topic="Integrals",
        resource_type="Sample Paper",
        year="2025",
        r2_key="papers/sxh_approved.pdf",
        file_size_bytes=1024,
        status="Approved",
        created_at=now,
        updated_at=now,
    )
    db.papers.extend([dpa_submitted_paper, dpa_approved_paper, sxh_approved_paper])

    dpa_q = Question(
        id=uuid4(),
        paper_id=dpa_approved_paper.id,
        school_id=dpa_school_id,
        stem="State Gauss's Law in electrostatics.",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Electrostatics",
        topic="Gauss Law",
        marks=5,
        difficulty="Medium",
        confidence=1.0,
        status="Approved",
        options=["A", "B", "C", "D"],
        correct_option=0,
        created_at=now,
        updated_at=now,
    )
    sxh_q = Question(
        id=uuid4(),
        paper_id=sxh_approved_paper.id,
        school_id=sxh_school_id,
        stem="Evaluate integral of sin(x) dx.",
        board="CBSE",
        class_level=12,
        subject="Mathematics",
        chapter="Calculus",
        topic="Integrals",
        marks=5,
        difficulty="Easy",
        confidence=1.0,
        status="Approved",
        options=["-cos(x)", "cos(x)", "sin(x)", "-sin(x)"],
        correct_option=0,
        created_at=now,
        updated_at=now,
    )
    db.questions.extend([dpa_q, sxh_q])

    dpa_exam = Exam(
        id=uuid4(),
        title="DPA Term 1 Physics",
        school_id=dpa_school_id,
        class_level=12,
        subject="Physics",
        duration_minutes=60,
        total_marks=5,
        question_ids=[str(dpa_q.id)],
        active_takers=1,
        status="Live",
        created_at=now,
        updated_at=now,
    )
    sxh_exam = Exam(
        id=uuid4(),
        title="SXH Term 1 Math",
        school_id=sxh_school_id,
        class_level=12,
        subject="Mathematics",
        duration_minutes=60,
        total_marks=5,
        question_ids=[str(sxh_q.id)],
        active_takers=1,
        status="Live",
        created_at=now,
        updated_at=now,
    )
    db.exams.extend([dpa_exam, sxh_exam])

    dpa_submitted_attempt = ExamAttempt(
        id=uuid4(),
        exam_id=dpa_exam.id,
        student_id=dpa_student.id,
        student_name=dpa_student.name,
        started_at=now - timedelta(minutes=20),
        submitted_at=now - timedelta(minutes=5),
        score=3.0,
        max_score=5.0,
        status="Submitted",
        idempotency_key=f"sub-{uuid4()}",
        school_id=dpa_school_id,
        answers={str(dpa_q.id): "0"},
        created_at=now,
        updated_at=now,
    )
    dpa_in_progress_attempt = ExamAttempt(
        id=uuid4(),
        exam_id=dpa_exam.id,
        student_id=dpa_student.id,
        student_name=dpa_student.name,
        started_at=now - timedelta(minutes=5),
        submitted_at=None,
        score=None,
        max_score=5.0,
        status="In Progress",
        idempotency_key=f"inp-{uuid4()}",
        school_id=dpa_school_id,
        answers={},
        created_at=now,
        updated_at=now,
    )
    sxh_submitted_attempt = ExamAttempt(
        id=uuid4(),
        exam_id=sxh_exam.id,
        student_id=sxh_student.id,
        student_name=sxh_student.name,
        started_at=now - timedelta(minutes=20),
        submitted_at=now - timedelta(minutes=5),
        score=4.0,
        max_score=5.0,
        status="Submitted",
        idempotency_key=f"sxh-sub-{uuid4()}",
        school_id=sxh_school_id,
        answers={str(sxh_q.id): "0"},
        created_at=now,
        updated_at=now,
    )
    db.attempts.extend([
        dpa_submitted_attempt,
        dpa_in_progress_attempt,
        sxh_submitted_attempt,
    ])

    # Wire repository methods to InMemoryDB honoring school_id filters
    async def get_user_by_id(self, user_id):
        return next((u for u in db.users if u.id == user_id), None)

    async def list_papers(self, status=None, school_id=None):
        return [
            p for p in db.papers
            if (school_id is None or p.school_id == school_id)
            and (status is None or p.status == status)
        ]

    async def get_papers_by_ids(self, paper_ids):
        wanted = set(paper_ids)
        return {p.id: p for p in db.papers if p.id in wanted}

    async def get_paper(self, paper_id, school_id=None):
        return next(
            (p for p in db.papers if p.id == paper_id and (school_id is None or p.school_id == school_id)),
            None,
        )

    async def save_paper(self, paper):
        return paper

    async def list_paper_questions(self, paper_id, school_id=None):
        return [
            q for q in db.questions
            if q.paper_id == paper_id and (school_id is None or q.school_id == school_id)
        ]

    async def get_question(self, question_id, school_id=None):
        return next(
            (q for q in db.questions if q.id == question_id and (school_id is None or q.school_id == school_id)),
            None,
        )

    async def list_approved_questions(
        self,
        *,
        board=None,
        class_level=None,
        subject=None,
        chapter=None,
        difficulty=None,
        school_id=None,
        school_ids=None,
    ):
        rows = [q for q in db.questions if q.status == "Approved"]
        if school_ids is not None:
            rows = [q for q in rows if q.school_id in school_ids]
        elif school_id is not None:
            rows = [q for q in rows if q.school_id == school_id]
        if subject:
            rows = [q for q in rows if q.subject == subject]
        return rows

    async def get_exam(self, exam_id, school_id=None):
        return next(
            (e for e in db.exams if e.id == exam_id and (school_id is None or e.school_id == school_id)),
            None,
        )

    async def list_exams(self, school_id=None):
        return [e for e in db.exams if school_id is None or e.school_id == school_id]

    async def get_attempt(self, attempt_id, school_id=None):
        return next(
            (a for a in db.attempts if a.id == attempt_id and (school_id is None or a.school_id == school_id)),
            None,
        )

    async def get_attempt_by_idempotency(self, idempotency_key):
        return next((a for a in db.attempts if a.idempotency_key == idempotency_key), None)

    async def list_attempts_for_exam(self, exam_id, school_id=None):
        return [
            a for a in db.attempts
            if a.exam_id == exam_id and (school_id is None or a.school_id == school_id)
        ]

    async def list_student_attempts(self, student_id, school_id=None):
        return [
            a for a in db.attempts
            if a.student_id == student_id and (school_id is None or a.school_id == school_id)
        ]

    async def save_attempt(self, attempt):
        return attempt

    async def list_active_grants_for_target(self, target_school):
        cur = datetime.now(timezone.utc)
        return [
            g for g in db.grants
            if g.target_school == target_school and g.active and g.expires_at > cur
        ]

    async def has_active_grant(self, source_school, target_school):
        cur = datetime.now(timezone.utc)
        return any(
            g.source_school == source_school
            and g.target_school == target_school
            and g.active
            and g.expires_at > cur
            for g in db.grants
        )

    monkeypatch.setattr(UserRepository, "get_by_id", get_user_by_id)
    monkeypatch.setattr(PaperRepository, "list_papers", list_papers)
    monkeypatch.setattr(PaperRepository, "get_papers_by_ids", get_papers_by_ids)
    monkeypatch.setattr(PaperRepository, "get_paper", get_paper)
    monkeypatch.setattr(PaperRepository, "save_paper", save_paper)
    monkeypatch.setattr(PaperRepository, "list_paper_questions", list_paper_questions)
    monkeypatch.setattr(PaperRepository, "get_question", get_question)
    monkeypatch.setattr(PaperRepository, "list_approved_questions", list_approved_questions)
    monkeypatch.setattr(ExamRepository, "get_exam", get_exam)
    monkeypatch.setattr(ExamRepository, "list_exams", list_exams)
    monkeypatch.setattr(ExamRepository, "get_attempt", get_attempt)
    monkeypatch.setattr(ExamRepository, "get_attempt_by_idempotency", get_attempt_by_idempotency)
    monkeypatch.setattr(ExamRepository, "list_attempts_for_exam", list_attempts_for_exam)
    monkeypatch.setattr(ExamRepository, "list_student_attempts", list_student_attempts)
    monkeypatch.setattr(ExamRepository, "save_attempt", save_attempt)
    monkeypatch.setattr(GovernanceRepository, "list_active_grants_for_target", list_active_grants_for_target)
    monkeypatch.setattr(GovernanceRepository, "has_active_grant", has_active_grant)

    async def _noop(*args, **kwargs):
        return None

    async def _true(*args, **kwargs):
        return True

    monkeypatch.setattr(exam_timer, "save_autosave_state", _noop)
    monkeypatch.setattr(exam_timer, "get_autosave_state", _noop)
    monkeypatch.setattr(exam_timer, "delete_autosave_state", _noop)
    monkeypatch.setattr(exam_timer, "get_exam_deadline", _noop)
    monkeypatch.setattr(exam_timer, "acquire_submit_lock", _true)

    active_user = {"user": sxh_teacher}

    def override_current_user():
        u = active_user["user"]
        return CurrentUser(user_id=str(u.id), role=u.role, school_id=str(u.school_id))

    async def override_tenant_db():
        yield db

    app.dependency_overrides[get_current_user] = override_current_user
    app.dependency_overrides[get_tenant_db] = override_tenant_db

    yield SimpleNamespace(
        client=TestClient(app),
        db=db,
        active_user=active_user,
        dpa_school_id=dpa_school_id,
        sxh_school_id=sxh_school_id,
        dpa_teacher=dpa_teacher,
        dpa_hod=dpa_hod,
        dpa_student=dpa_student,
        sxh_teacher=sxh_teacher,
        sxh_hod=sxh_hod,
        sxh_student=sxh_student,
        admin_user=admin_user,
        dpa_submitted_paper=dpa_submitted_paper,
        dpa_q=dpa_q,
        sxh_q=sxh_q,
        dpa_exam=dpa_exam,
        sxh_exam=sxh_exam,
        dpa_submitted_attempt=dpa_submitted_attempt,
        dpa_in_progress_attempt=dpa_in_progress_attempt,
        sxh_submitted_attempt=sxh_submitted_attempt,
    )

    app.dependency_overrides.clear()


def test_sxh_teacher_cannot_read_or_grade_dpa_exam(tenant_env):
    env = tenant_env
    env.active_user["user"] = env.sxh_teacher

    # Cannot list DPA exam scripts
    res = env.client.get(f"/api/v1/teacher/exams/{env.dpa_exam.id}/scripts")
    assert res.status_code in (403, 404)

    # Cannot grade DPA attempt on DPA exam
    res = env.client.patch(
        f"/api/v1/teacher/exams/{env.dpa_exam.id}/scripts/{env.dpa_submitted_attempt.id}/grade",
        json={"score": 4.0},
    )
    assert res.status_code in (403, 404)

    # Cannot grade DPA attempt via SXH's own exam_id either
    res = env.client.patch(
        f"/api/v1/teacher/exams/{env.sxh_exam.id}/scripts/{env.dpa_submitted_attempt.id}/grade",
        json={"score": 4.0},
    )
    assert res.status_code in (403, 404)


def test_grading_bounds_and_exam_attempt_mismatch(tenant_env):
    env = tenant_env
    env.active_user["user"] = env.dpa_teacher

    # Attempt belonging to a different exam_id (SXH attempt on DPA exam)
    res = env.client.patch(
        f"/api/v1/teacher/exams/{env.dpa_exam.id}/scripts/{env.sxh_submitted_attempt.id}/grade",
        json={"score": 4.0},
    )
    assert res.status_code in (400, 404)

    # Negative marks rejected
    res = env.client.patch(
        f"/api/v1/teacher/exams/{env.dpa_exam.id}/scripts/{env.dpa_submitted_attempt.id}/grade",
        json={"score": -1.0},
    )
    assert res.status_code in (400, 422)

    # Marks exceeding max_score rejected
    res = env.client.patch(
        f"/api/v1/teacher/exams/{env.dpa_exam.id}/scripts/{env.dpa_submitted_attempt.id}/grade",
        json={"score": 999.0},
    )
    assert res.status_code in (400, 422)

    # Valid grade within bounds succeeds
    res = env.client.patch(
        f"/api/v1/teacher/exams/{env.dpa_exam.id}/scripts/{env.dpa_submitted_attempt.id}/grade",
        json={"score": 4.5},
    )
    assert res.status_code == 200
    assert res.json()["score"] == 4.5


def test_sxh_hod_cannot_approve_reject_or_see_dpa_papers_in_reports(tenant_env):
    env = tenant_env
    env.active_user["user"] = env.sxh_hod

    res = env.client.post(f"/api/v1/hod/papers/{env.dpa_submitted_paper.id}/approve")
    assert res.status_code in (403, 404)

    res = env.client.post(
        f"/api/v1/hod/papers/{env.dpa_submitted_paper.id}/reject",
        json={"feedback": "Cross-school rejection attempt"},
    )
    assert res.status_code in (403, 404)

    # HOD reports must only include SXH approved questions (Mathematics), not DPA (Physics)
    res = env.client.get("/api/v1/hod/reports")
    assert res.status_code == 200
    data = res.json()
    subjects = {row["subject"] for row in data["subject_summary"]}
    assert subjects == {"Mathematics"}
    assert data["total_approved"] == 1


def test_sxh_student_cannot_start_autosave_or_submit_dpa_exam(tenant_env):
    env = tenant_env
    env.active_user["user"] = env.sxh_student

    res = env.client.post(f"/api/v1/student/exams/{env.dpa_exam.id}/start")
    assert res.status_code in (403, 404)

    res = env.client.put(
        f"/api/v1/student/exams/{env.dpa_exam.id}/autosave",
        json={
            "attempt_id": str(env.dpa_in_progress_attempt.id),
            "answers": {str(env.dpa_q.id): "0"},
            "marked_ids": [],
        },
    )
    assert res.status_code in (403, 404)

    res = env.client.post(
        f"/api/v1/student/exams/{env.dpa_exam.id}/submit",
        json={
            "attempt_id": str(env.dpa_in_progress_attempt.id),
            "idempotency_key": f"cross-{uuid4()}",
            "answers": {str(env.dpa_q.id): "0"},
        },
    )
    assert res.status_code in (403, 404)


def test_student_cannot_file_takedown_and_question_bank_requires_grant(tenant_env):
    env = tenant_env

    # Student attempting to file a takedown request -> 403
    env.active_user["user"] = env.sxh_student
    res = env.client.post(
        f"/api/v1/question-bank/{env.sxh_q.id}/takedown-request",
        json={"reason": "Student should not be able to file takedown"},
    )
    assert res.status_code == 403

    # SXH Teacher cannot browse DPA question bank without an active ContentGrant -> 403
    env.active_user["user"] = env.sxh_teacher
    res = env.client.get(f"/api/v1/question-bank?school_id={env.dpa_school_id}")
    assert res.status_code == 403

    # Default browse only returns SXH questions
    res = env.client.get("/api/v1/question-bank")
    assert res.status_code == 200
    assert [q["id"] for q in res.json()] == [str(env.sxh_q.id)]

    # With an active ContentGrant from DPA -> SXH, SXH Teacher can read DPA questions
    env.db.grants.append(
        ContentGrant(
            id=uuid4(),
            source_school=str(env.dpa_school_id),
            target_school=str(env.sxh_school_id),
            resource_title="Physics Bank",
            granted_by=str(env.admin_user.id),
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
            active=True,
        )
    )
    res = env.client.get(f"/api/v1/question-bank?school_id={env.dpa_school_id}")
    assert res.status_code == 200
    assert [q["id"] for q in res.json()] == [str(env.dpa_q.id)]

    # Teacher can file takedown on own school's question -> 200
    res = env.client.post(
        f"/api/v1/question-bank/{env.sxh_q.id}/takedown-request",
        json={"reason": "Typo in question stem"},
    )
    assert res.status_code == 200

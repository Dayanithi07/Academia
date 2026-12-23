"""Tests for A1 (admin content governance), A2 (telemetry), and A3 (last_login_at)."""

from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import hash_password
from app.db.database import get_db
from app.dependencies.auth import CurrentUser, get_current_user
from app.main import app
from app.models.exam import AuditLog, Exam, ExamAttempt
from app.models.governance import TakedownRequest
from app.models.question_bank import Paper, Question
from app.models.school import School
from app.models.user import User
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.user_repo import UserRepository
from app.services import session_store
from app.services.audit_service import AuditService


class _Result:
    def __init__(self, rows=None, scalar=None):
        self._rows = rows or []
        self._scalar = scalar

    def scalars(self):
        return self

    def all(self):
        return self._rows

    def first(self):
        return self._rows[0] if self._rows else None

    def scalar_one_or_none(self):
        if self._scalar is not None:
            return self._scalar
        return self._rows[0] if self._rows else None

    def scalar_one(self):
        return self._scalar if self._scalar is not None else 0


class TelemetryFakeSession:
    def __init__(self, *, schools, users, papers, questions, exams, attempts, takedowns, audits):
        self.schools = schools
        self.users = users
        self.papers = papers
        self.questions = questions
        self.exams = exams
        self.attempts = attempts
        self.takedowns = takedowns
        self.audits = audits
        self.committed = False

    async def execute(self, stmt):
        sql = str(stmt)
        if sql.strip().upper() == "SELECT 1":
            return _Result(scalar=1)
        if "count(schools.id)" in sql:
            return _Result(scalar=len(self.schools))
        if "count(users.id)" in sql:
            return _Result(scalar=len(self.users))
        if "count(papers.id)" in sql:
            return _Result(scalar=len(self.papers))
        if "count(questions.id)" in sql and "GROUP BY" in sql:
            counts = {}
            for q in self.questions:
                counts[q.paper_id] = counts.get(q.paper_id, 0) + 1
            return _Result(rows=list(counts.items()))
        if "count(questions.id)" in sql and "WHERE questions.paper_id" in sql:
            pid = next(iter(stmt.compile().params.values()), None)
            cnt = sum(1 for q in self.questions if q.paper_id == pid)
            return _Result(scalar=cnt)
        if "count(questions.id)" in sql:
            return _Result(scalar=len(self.questions))
        if "count(exam_attempts.id)" in sql:
            return _Result(scalar=len(self.attempts))
        if "count(exams.id)" in sql:
            return _Result(scalar=sum(1 for e in self.exams if e.status == "Live"))
        if "sum(exams.active_takers)" in sql:
            return _Result(scalar=sum(e.active_takers for e in self.exams if e.status == "Live"))
        if "count(audit_logs.id)" in sql and "WHERE" in sql:
            errs = sum(
                1
                for a in self.audits
                if a.is_error or str(a.http_status).startswith(("4", "5"))
            )
            return _Result(scalar=errs)
        if "count(audit_logs.id)" in sql:
            return _Result(scalar=len(self.audits))
        if "SELECT schools.id, schools.name" in sql:
            return _Result(rows=[(s.id, s.name) for s in self.schools])
        if "SELECT schools.name" in sql:
            sid = next(iter(stmt.compile().params.values()), None)
            name = next((s.name for s in self.schools if s.id == sid), None)
            return _Result(scalar=name)
        if "SELECT takedown_requests.title, takedown_requests.status" in sql:
            return _Result(rows=[(t.title, t.status) for t in self.takedowns])
        if "SELECT takedown_requests.status" in sql:
            title_val = str(next(iter(stmt.compile().params.values()), "")).lower()
            statuses = [t.status for t in self.takedowns if t.title.strip().lower() == title_val]
            return _Result(rows=statuses)
        if "FROM papers" in sql and "WHERE papers.id" in sql:
            pid = next(iter(stmt.compile().params.values()), None)
            matched = [p for p in self.papers if p.id == pid]
            return _Result(rows=matched)
        if "FROM papers" in sql:
            return _Result(rows=list(self.papers))
        if "FROM audit_logs" in sql:
            return _Result(rows=list(self.audits))
        if "FROM users" in sql:
            return _Result(rows=list(self.users))
        return _Result()

    async def commit(self):
        self.committed = True

    async def refresh(self, obj):
        return obj


@pytest.fixture
def governance_env(monkeypatch):
    now = datetime.now(timezone.utc)
    school = School(
        id=uuid4(),
        name="Delhi Public Academy",
        code="DPA-01",
        board="CBSE",
        classes=[10, 12],
        students=120,
        status="Active",
    )
    user = User(
        id=uuid4(),
        name="Admin User",
        email="admin@dpa.edu.in",
        school_id=school.id,
        school_name=school.name,
        role="Admin",
        password_hash=hash_password("secret123"),
        status="Active",
        last_login=now,
        created_at=now,
    )
    paper = Paper(
        id=uuid4(),
        school_id=school.id,
        uploaded_by_id=user.id,
        title="CBSE Class 12 Physics Set A",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Electrostatics",
        topic="Gauss Law",
        resource_type="Sample Paper",
        year="2026",
        r2_key="papers/physics.pdf",
        file_size_bytes=1024,
        status="Approved",
        visibility="Public",
        admin_approval_status="Pending",
        created_at=now,
        updated_at=now,
    )
    question = Question(
        id=uuid4(),
        paper_id=paper.id,
        school_id=school.id,
        stem="State Gauss's Law.",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Electrostatics",
        topic="Gauss Law",
        marks=3,
        difficulty="Medium",
        confidence=0.95,
        status="Submitted",
    )
    exam = Exam(
        id=uuid4(),
        title="Physics Mid-Term",
        school_id=school.id,
        class_level=12,
        subject="Physics",
        duration_minutes=90,
        total_marks=70,
        active_takers=24,
        status="Live",
    )
    attempt = ExamAttempt(
        id=uuid4(),
        exam_id=exam.id,
        student_id=user.id,
        student_name="Aarav",
        started_at=now,
        max_score=70,
        status="In Progress",
        idempotency_key="k1",
        school_id=school.id,
    )
    takedown = TakedownRequest(
        id=uuid4(),
        title="CBSE Class 12 Physics Set A",
        short_title="Physics Set A",
        source_school=school.name,
        uploader="Teacher X",
        reason="Copyright check",
        status="Pending",
        reported_at=now,
    )
    audit_ok = AuditLog(
        id=uuid4(),
        timestamp=now,
        date=now.date(),
        actor=str(user.id),
        actor_role="Admin",
        school=str(school.id),
        action="school.create",
        target_resource=school.name,
        ip_address="127.0.0.1",
        http_status="200",
        is_error=False,
    )
    audit_err = AuditLog(
        id=uuid4(),
        timestamp=now,
        date=now.date(),
        actor=str(user.id),
        actor_role="Admin",
        school=str(school.id),
        action="takedown.resolve",
        target_resource="Missing",
        ip_address="127.0.0.1",
        http_status="404",
        is_error=True,
    )

    db = TelemetryFakeSession(
        schools=[school],
        users=[user],
        papers=[paper],
        questions=[question],
        exams=[exam],
        attempts=[attempt],
        takedowns=[takedown],
        audits=[audit_ok, audit_err],
    )
    recorded_audits = []

    async def override_db():
        yield db

    async def override_admin():
        return CurrentUser(user_id=str(user.id), role="Admin", school_id=str(school.id))

    async def fake_audit(self, **kwargs):
        recorded_audits.append(kwargs)
        return SimpleNamespace(**kwargs)

    monkeypatch.setattr(AuditService, "record", fake_audit)
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_admin
    yield db, school, user, paper, recorded_audits
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_admin_content_list_and_status_update(governance_env):
    _, school, _, paper, recorded_audits = governance_env
    client = TestClient(app)

    res = client.get("/api/v1/admin/content")
    assert res.status_code == 200
    items = res.json()
    assert len(items) == 1
    assert items[0]["id"] == str(paper.id)
    assert items[0]["school"] == school.name
    assert items[0]["question_count"] == 1
    assert items[0]["status"] == "Pending"
    assert items[0]["visibility"] == "Public"
    assert items[0]["admin_approval_status"] == "Pending"
    assert items[0]["flag_state"] == "Flagged"

    patch_res = client.patch(
        f"/api/v1/admin/content/{paper.id}",
        json={"status": "Approved", "hod_feedback": "Verified by admin"},
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["status"] == "Approved"
    assert updated["admin_approval_status"] == "Approved"
    assert paper.admin_approval_status == "Approved"
    assert paper.status == "Approved"
    assert paper.hod_feedback == "Verified by admin"
    assert len(recorded_audits) == 1
    assert recorded_audits[0]["action"] == "content.status_update"

    missing_res = client.patch(
        f"/api/v1/admin/content/{uuid4()}",
        json={"status": "Rejected"},
    )
    assert missing_res.status_code == 404


def test_admin_telemetry_live_counts_and_redis_fallback(governance_env, monkeypatch):
    class HealthyRedis:
        async def ping(self):
            return True

    class DownRedis:
        async def ping(self):
            raise ConnectionError("redis down")

    client = TestClient(app)

    monkeypatch.setattr(session_store, "_redis", HealthyRedis())
    res = client.get("/api/v1/admin/telemetry")
    assert res.status_code == 200
    data = res.json()
    assert data["db_healthy"] is True
    assert data["redis_healthy"] is True
    assert data["postgres_rls_status"] == "Active"
    assert data["error_rate_percent"] == 50.0
    assert data["counts"] == {
        "schools": 1,
        "users": 1,
        "papers": 1,
        "questions": 1,
        "attempts": 1,
        "active_concurrent_exams": 1,
        "active_exam_takers": 24,
        "concurrent_takers_cap": 1000,
    }
    assert len(data["recent_activities"]) >= 3

    monkeypatch.setattr(session_store, "_redis", DownRedis())
    fallback_res = client.get("/api/v1/admin/telemetry")
    assert fallback_res.status_code == 200
    assert fallback_res.json()["redis_healthy"] is False
    assert fallback_res.json()["db_healthy"] is True


def test_login_sets_last_login_at_and_user_out_exposes_it(governance_env, monkeypatch):
    db, _, user, _, _ = governance_env
    user.last_login = None

    class NoopRedis:
        async def incr(self, key):
            return 1

        async def expire(self, key, seconds):
            pass

        async def delete(self, key):
            pass

        async def decr(self, key):
            return 0

    async def by_email(self, email):
        return user if email.lower() == user.email.lower() else None

    async def save(self, value):
        return value

    async def list_users(self, limit=100, offset=0):
        return db.users[offset : offset + limit]

    monkeypatch.setattr(session_store, "_redis", NoopRedis())
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(UserRepository, "get_by_email", by_email)
    monkeypatch.setattr(UserRepository, "save", save)
    monkeypatch.setattr(UserRepository, "list_all", list_users)

    client = TestClient(app)
    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": user.email, "password": "secret123"},
    )
    assert login_res.status_code == 200
    assert user.last_login is not None

    users_res = client.get("/api/v1/admin/users")
    assert users_res.status_code == 200
    assert users_res.json()[0]["last_login_at"] is not None

"""Phase 2 security hardening & performance regression tests."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from app.core.config import settings
from app.core.security import create_access_token
from app.db.database import get_db
from app.dependencies.auth import CurrentUser, _user_status_cache, get_current_user
from app.main import app
from app.models.exam import AuditLog
from app.models.school import School
from app.models.user import User
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.user_repo import UserRepository
from app.services import email_service, session_store


class _Result:
    def __init__(self, items):
        self._items = items

    def scalars(self):
        return self._items

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None


@pytest.fixture(autouse=True)
def _reset_caches():
    _user_status_cache.clear()
    session_store._otp_mem_counters.clear()
    email_service._otp_mem_store.clear()
    yield
    _user_status_cache.clear()
    session_store._otp_mem_counters.clear()
    email_service._otp_mem_store.clear()


def test_security_headers_present_on_health():
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"
    assert res.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert res.headers.get("Permissions-Policy") == "camera=(), microphone=(), geolocation=()"


def test_access_token_ttl_is_10_minutes():
    assert settings.ACCESS_TOKEN_EXPIRE_MINUTES == 10


def test_metrics_blocked_in_production(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    client = TestClient(app)
    assert client.get("/metrics").status_code == 403


def test_csv_formula_injection_neutralized(monkeypatch):
    admin_id = uuid4()
    school_id = uuid4()
    now = datetime.now(timezone.utc)

    malicious_logs = [
        AuditLog(
            id=uuid4(),
            timestamp=now,
            date=now.date(),
            actor="=cmd|'/C calc'!A0",
            actor_role="+1+1",
            school="-2+3",
            action="@SUM(1+1)",
            target_resource="\t=HYPERLINK()",
            ip_address="127.0.0.1",
            http_status="200",
            is_error=False,
        )
    ]

    async def fake_list_audit_logs(self, **kwargs):
        return malicious_logs

    async def override_admin():
        return CurrentUser(user_id=str(admin_id), role="Admin", school_id=str(school_id))

    async def fake_db():
        yield None

    monkeypatch.setattr(GovernanceRepository, "list_audit_logs", fake_list_audit_logs)
    app.dependency_overrides[get_current_user] = override_admin
    app.dependency_overrides[get_db] = fake_db
    try:
        client = TestClient(app)
        res = client.get("/api/v1/admin/audit-logs?export_csv=true")
        assert res.status_code == 200
        text = res.text
        assert "'=cmd|'/C calc'!A0" in text
        assert "'+1+1" in text
        assert "'-2+3" in text
        assert "'@SUM(1+1)" in text
        assert "'\t=HYPERLINK()" in text
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_db, None)


def test_otp_rate_limit_and_expired_verification_token(monkeypatch):
    class FakeRedis:
        def __init__(self):
            self.counts = {}

        async def incr(self, key):
            self.counts[key] = self.counts.get(key, 0) + 1
            return self.counts[key]

        async def expire(self, key, seconds):
            return True

    async def fake_verify_otp_code(email, otp):
        return False

    async def fake_db():
        yield None

    monkeypatch.setattr(session_store, "_redis", FakeRedis())
    monkeypatch.setattr("app.api.v1.endpoints.registration.verify_otp_code", fake_verify_otp_code)
    app.dependency_overrides[get_db] = fake_db

    try:
        client = TestClient(app)
        email = "student.ratelimit@example.com"
        for _ in range(5):
            r = client.post("/api/v1/auth/verify-otp", json={"email": email, "otp": "000000"})
            assert r.status_code == 400
        blocked = client.post("/api/v1/auth/verify-otp", json={"email": email, "otp": "000000"})
        assert blocked.status_code == 429

        expired_token = jwt.encode(
            {
                "sub": email,
                "type": "otp_verified",
                "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
            },
            settings.JWT_SECRET_KEY,
            algorithm="HS256",
        )
        req_res = client.post(
            "/api/v1/auth/request-account",
            json={
                "otp_token": expired_token,
                "role": "Student",
                "name": "Test Student",
                "school_id": str(uuid4()),
                "password": "Password1",
            },
        )
        assert req_res.status_code == 400
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_hod_cannot_self_approve_own_paper():
    import asyncio
    from app.models.question_bank import Paper
    from app.services.paper_service import PaperService

    school_id = uuid4()
    hod_id = uuid4()
    paper = Paper(
        id=uuid4(),
        school_id=school_id,
        uploaded_by_id=hod_id,
        title="Self Uploaded Paper",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Optics",
        resource_type="Sample Paper",
        year="2026",
        r2_key="p.pdf",
        file_size_bytes=100,
        status="Submitted",
    )

    class FakeRepo:
        async def get_paper(self, pid):
            return paper if pid == paper.id else None

    svc = PaperService.__new__(PaperService)
    svc.repo = FakeRepo()

    with pytest.raises(Exception) as exc_info:
        asyncio.run(svc.approve_paper(paper.id, school_id, approver_id=hod_id))
    assert getattr(exc_info.value, "status_code", None) == 403


def test_notifications_list_and_mark_read(monkeypatch):
    from datetime import datetime, timezone
    from app.dependencies.auth import CurrentUser, get_current_user
    from app.repositories.notification_repo import NotificationRepository

    user_id = uuid4()
    school_id = uuid4()
    notif = SimpleNamespace(
        id=uuid4(),
        school_id=school_id,
        target_role="HOD",
        target_user_id=None,
        title="New Paper Submitted",
        detail="Physics Unit Test awaiting review",
        path="/hod/submissions",
        is_read=False,
        created_at=datetime.now(timezone.utc),
    )

    async def fake_list(self, uid, role, sid, limit=25):
        return [notif]

    async def fake_mark_all(self, uid, role, sid):
        notif.is_read = True
        return 1

    async def fake_db():
        yield object()

    async def fake_user():
        return CurrentUser(user_id=str(user_id), role="HOD", school_id=str(school_id))

    monkeypatch.setattr(NotificationRepository, "list_for_user", fake_list)
    monkeypatch.setattr(NotificationRepository, "mark_all_read", fake_mark_all)
    app.dependency_overrides[get_db] = fake_db
    app.dependency_overrides[get_current_user] = fake_user
    try:
        client = TestClient(app)
        res = client.get("/api/v1/notifications")
        assert res.status_code == 200
        data = res.json()
        assert len(data) == 1
        assert data[0]["unread"] is True

        read_res = client.post("/api/v1/notifications/read-all")
        assert read_res.status_code == 200
        assert read_res.json()["marked_read"] == 1
        assert notif.is_read is True
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_current_user, None)


def test_registration_options_does_not_leak_teachers_without_school_id():
    school_a = School(
        id=uuid4(), name="School A", code="SA-01", board="CBSE", classes=[10], students=0, status="Active"
    )
    school_b = School(
        id=uuid4(), name="School B", code="SB-01", board="ICSE", classes=[12], students=0, status="Active"
    )
    teacher_a = User(
        id=uuid4(), name="Teacher A", email="ta@a.edu", school_id=school_a.id,
        school_name=school_a.name, role="Teacher", password_hash="x", status="Active",
    )
    teacher_b = User(
        id=uuid4(), name="Teacher B", email="tb@b.edu", school_id=school_b.id,
        school_name=school_b.name, role="Teacher", password_hash="x", status="Active",
    )

    class FakeRegDB:
        async def execute(self, stmt):
            sql = str(stmt)
            if "FROM schools" in sql:
                return _Result([school_a, school_b])
            if "FROM users" in sql:
                params = stmt.compile().params
                sid = next((v for v in params.values() if str(v) in (str(school_a.id), str(school_b.id))), None)
                teachers = [t for t in (teacher_a, teacher_b) if str(t.school_id) == str(sid)]
                return _Result(teachers)
            return _Result([])

    async def override_db():
        yield FakeRegDB()

    app.dependency_overrides[get_db] = override_db
    try:
        client = TestClient(app)
        res_no_school = client.get("/api/v1/auth/registration-options")
        assert res_no_school.status_code == 200
        body = res_no_school.json()
        assert len(body["schools"]) == 2
        assert body["teachers"] == []

        res_with_school = client.get(f"/api/v1/auth/registration-options?school_id={school_a.id}")
        assert res_with_school.status_code == 200
        teachers = res_with_school.json()["teachers"]
        assert len(teachers) == 1
        assert teachers[0]["name"] == "Teacher A"
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_hod_cannot_self_approve_own_paper():
    import asyncio
    from app.models.question_bank import Paper
    from app.services.paper_service import PaperService

    school_id = uuid4()
    hod_id = uuid4()
    paper = Paper(
        id=uuid4(),
        school_id=school_id,
        uploaded_by_id=hod_id,
        title="Self Uploaded Paper",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Optics",
        resource_type="Sample Paper",
        year="2026",
        r2_key="p.pdf",
        file_size_bytes=100,
        status="Submitted",
    )

    class FakeRepo:
        async def get_paper(self, pid):
            return paper if pid == paper.id else None

    svc = PaperService.__new__(PaperService)
    svc.repo = FakeRepo()

    with pytest.raises(Exception) as exc_info:
        asyncio.run(svc.approve_paper(paper.id, school_id, approver_id=hod_id))
    assert getattr(exc_info.value, "status_code", None) == 403


def test_notifications_list_and_mark_read(monkeypatch):
    from datetime import datetime, timezone
    from app.dependencies.auth import CurrentUser, get_current_user
    from app.repositories.notification_repo import NotificationRepository

    user_id = uuid4()
    school_id = uuid4()
    notif = SimpleNamespace(
        id=uuid4(),
        school_id=school_id,
        target_role="HOD",
        target_user_id=None,
        title="New Paper Submitted",
        detail="Physics Unit Test awaiting review",
        path="/hod/submissions",
        is_read=False,
        created_at=datetime.now(timezone.utc),
    )

    async def fake_list(self, uid, role, sid, limit=25):
        return [notif]

    async def fake_mark_all(self, uid, role, sid):
        notif.is_read = True
        return 1

    async def fake_db():
        yield object()

    async def fake_user():
        return CurrentUser(user_id=str(user_id), role="HOD", school_id=str(school_id))

    monkeypatch.setattr(NotificationRepository, "list_for_user", fake_list)
    monkeypatch.setattr(NotificationRepository, "mark_all_read", fake_mark_all)
    app.dependency_overrides[get_db] = fake_db
    app.dependency_overrides[get_current_user] = fake_user
    try:
        client = TestClient(app)
        res = client.get("/api/v1/notifications")
        assert res.status_code == 200
        data = res.json()
        assert len(data) == 1
        assert data[0]["unread"] is True

        read_res = client.post("/api/v1/notifications/read-all")
        assert read_res.status_code == 200
        assert read_res.json()["marked_read"] == 1
        assert notif.is_read is True
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_current_user, None)


def test_suspended_user_access_token_rejected(monkeypatch):
    user_id = uuid4()
    school_id = uuid4()
    suspended_user = SimpleNamespace(
        id=user_id,
        school_id=school_id,
        role="Admin",
        status="Suspended",
        name="Suspended Admin",
    )

    async def fake_get_by_id(self, uid):
        return suspended_user if uid == user_id else None

    async def fake_db():
        yield object()

    monkeypatch.setattr(UserRepository, "get_by_id", fake_get_by_id)
    app.dependency_overrides[get_db] = fake_db
    try:
        token = create_access_token(str(user_id), "Admin", str(school_id))
        client = TestClient(app)
        res = client.get(
            "/api/v1/admin/schools",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert res.status_code == 403
        assert "suspended" in res.json()["detail"].lower()
    finally:
        app.dependency_overrides.pop(get_db, None)


def test_hod_cannot_self_approve_own_paper():
    import asyncio
    from app.models.question_bank import Paper
    from app.services.paper_service import PaperService

    school_id = uuid4()
    hod_id = uuid4()
    paper = Paper(
        id=uuid4(),
        school_id=school_id,
        uploaded_by_id=hod_id,
        title="Self Uploaded Paper",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Optics",
        resource_type="Sample Paper",
        year="2026",
        r2_key="p.pdf",
        file_size_bytes=100,
        status="Submitted",
    )

    class FakeRepo:
        async def get_paper(self, pid):
            return paper if pid == paper.id else None

    svc = PaperService.__new__(PaperService)
    svc.repo = FakeRepo()

    with pytest.raises(Exception) as exc_info:
        asyncio.run(svc.approve_paper(paper.id, school_id, approver_id=hod_id))
    assert getattr(exc_info.value, "status_code", None) == 403


def test_notifications_list_and_mark_read(monkeypatch):
    from datetime import datetime, timezone
    from app.dependencies.auth import CurrentUser, get_current_user
    from app.repositories.notification_repo import NotificationRepository

    user_id = uuid4()
    school_id = uuid4()
    notif = SimpleNamespace(
        id=uuid4(),
        school_id=school_id,
        target_role="HOD",
        target_user_id=None,
        title="New Paper Submitted",
        detail="Physics Unit Test awaiting review",
        path="/hod/submissions",
        is_read=False,
        created_at=datetime.now(timezone.utc),
    )

    async def fake_list(self, uid, role, sid, limit=25):
        return [notif]

    async def fake_mark_all(self, uid, role, sid):
        notif.is_read = True
        return 1

    async def fake_db():
        yield object()

    async def fake_user():
        return CurrentUser(user_id=str(user_id), role="HOD", school_id=str(school_id))

    monkeypatch.setattr(NotificationRepository, "list_for_user", fake_list)
    monkeypatch.setattr(NotificationRepository, "mark_all_read", fake_mark_all)
    app.dependency_overrides[get_db] = fake_db
    app.dependency_overrides[get_current_user] = fake_user
    try:
        client = TestClient(app)
        res = client.get("/api/v1/notifications")
        assert res.status_code == 200
        data = res.json()
        assert len(data) == 1
        assert data[0]["unread"] is True

        read_res = client.post("/api/v1/notifications/read-all")
        assert read_res.status_code == 200
        assert read_res.json()["marked_read"] == 1
        assert notif.is_read is True
    finally:
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(get_current_user, None)

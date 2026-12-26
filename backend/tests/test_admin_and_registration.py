"""Tests for Admin Governance and Registration Request endpoints."""

from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.db.database import get_db
from app.dependencies.auth import CurrentUser, get_current_user
from app.main import app
from app.models.registration import RegistrationRequest
from app.models.school import School
from app.models.user import User
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.school_repo import SchoolRepository
from app.repositories.user_repo import UserRepository
from app.services.audit_service import AuditService


class FakeScalarResult:
    def __init__(self, items):
        self._items = items

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None

    def scalars(self):
        return self._items


class FakeAsyncSession:
    def __init__(self, schools=None, users=None, requests=None):
        self.schools = schools if schools is not None else []
        self.users = users if users is not None else []
        self.requests = requests if requests is not None else []
        self.committed = False

    def add(self, obj):
        if isinstance(obj, School):
            if not getattr(obj, "id", None):
                obj.id = uuid4()
            if getattr(obj, "students", None) is None:
                obj.students = 0
            self.schools.append(obj)
        elif isinstance(obj, User):
            if not getattr(obj, "id", None):
                obj.id = uuid4()
            if getattr(obj, "status", None) is None:
                obj.status = "Active"
            self.users.append(obj)
        elif isinstance(obj, RegistrationRequest):
            if not getattr(obj, "id", None):
                obj.id = uuid4()
            self.requests.append(obj)

    async def get(self, model, obj_id):
        pool = {
            School: self.schools,
            User: self.users,
            RegistrationRequest: self.requests,
        }.get(model, [])
        return next((item for item in pool if item.id == obj_id), None)

    async def execute(self, stmt):
        stmt_str = str(stmt)
        if "UPDATE registration_requests" in stmt_str:
            # Simulate syncing registration request from user update
            params = stmt.compile().params
            email_match = next(
                (v for k, v in params.items() if "lower" in k or "email" in k), None
            )
            for req in self.requests:
                if email_match is None or req.email.lower() == str(email_match).lower():
                    if "role" in params:
                        req.role = params["role"]
                    if "name" in params:
                        req.name = params["name"]
                    if "school_id" in params:
                        req.school_id = params["school_id"]
            return FakeScalarResult([])
        if "FROM users" in stmt_str:
            params = stmt.compile().params
            email_val = next((str(v).lower() for v in params.values()), None)
            matched = [u for u in self.users if email_val and u.email.lower() == email_val]
            return FakeScalarResult(matched)
        return FakeScalarResult([])

    async def commit(self):
        self.committed = True

    async def refresh(self, obj):
        return obj


@pytest.fixture
def admin_env(monkeypatch):
    school = School(
        id=uuid4(),
        name="Delhi Public Academy",
        code="DPA-01",
        board="CBSE",
        classes=[10, 12],
        students=0,
        status="Active",
    )
    user = User(
        id=uuid4(),
        name="Aarav Sharma",
        email="aarav@dpa.edu.in",
        school_id=school.id,
        school_name=school.name,
        role="Student",
        password_hash="hashed",
        status="Active",
    )
    reg_req = RegistrationRequest(
        id=uuid4(),
        email="aarav@dpa.edu.in",
        role="Student",
        name="Aarav Sharma",
        roll_no="10A-01",
        class_grade=10,
        school_id=school.id,
        teacher_id=None,
        password_hash="hashed",
        status="Pending",
        created_at=datetime.now(timezone.utc),
    )
    db = FakeAsyncSession(schools=[school], users=[user], requests=[reg_req])

    async def override_db():
        yield db

    async def override_admin():
        return CurrentUser(user_id=str(uuid4()), role="Admin", school_id=str(school.id))

    async def fake_count_schools(self):
        return len(db.schools)

    async def fake_list_schools(self):
        return db.schools

    async def fake_get_school_by_id(self, sid):
        return next((s for s in db.schools if s.id == sid), None)

    async def fake_get_school_by_code(self, code):
        return next((s for s in db.schools if s.code.lower() == code.strip().lower()), None)

    async def fake_get_school_by_name(self, name):
        return next((s for s in db.schools if s.name.lower() == name.strip().lower()), None)

    async def fake_create_school(self, obj):
        db.add(obj)
        return obj

    async def fake_save_school(self, obj):
        return obj

    async def fake_count_users(self):
        return len(db.users)

    async def fake_list_users(self, limit=100, offset=0):
        return db.users[offset : offset + limit]

    async def fake_get_user_by_id(self, uid):
        return next((u for u in db.users if u.id == uid), None)

    async def fake_get_user_by_email(self, email):
        return next((u for u in db.users if u.email.lower() == email.strip().lower()), None)

    async def fake_create_user(self, obj):
        db.add(obj)
        return obj

    async def fake_save_user(self, obj):
        return obj

    async def fake_audit(self, **kwargs):
        return SimpleNamespace(**kwargs)

    async def fake_revoke_grant(self, gid):
        return None

    async def fake_resolve_takedown(self, tid, decision):
        return None

    monkeypatch.setattr(SchoolRepository, "count", fake_count_schools)
    monkeypatch.setattr(SchoolRepository, "list_all", fake_list_schools)
    monkeypatch.setattr(SchoolRepository, "get_by_id", fake_get_school_by_id)
    monkeypatch.setattr(SchoolRepository, "get_by_code", fake_get_school_by_code)
    monkeypatch.setattr(SchoolRepository, "get_by_name", fake_get_school_by_name)
    monkeypatch.setattr(SchoolRepository, "create", fake_create_school)
    monkeypatch.setattr(SchoolRepository, "save", fake_save_school)

    monkeypatch.setattr(UserRepository, "count", fake_count_users)
    monkeypatch.setattr(UserRepository, "list_all", fake_list_users)
    monkeypatch.setattr(UserRepository, "get_by_id", fake_get_user_by_id)
    monkeypatch.setattr(UserRepository, "get_by_email", fake_get_user_by_email)
    monkeypatch.setattr(UserRepository, "create", fake_create_user)
    monkeypatch.setattr(UserRepository, "save", fake_save_user)

    monkeypatch.setattr(AuditService, "record", fake_audit)
    monkeypatch.setattr(GovernanceRepository, "revoke_grant", fake_revoke_grant)
    monkeypatch.setattr(GovernanceRepository, "resolve_takedown", fake_resolve_takedown)

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_admin
    yield db, school, user, reg_req
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_create_and_update_school_stores_all_fields(admin_env):
    db, _, _, _ = admin_env
    client = TestClient(app)

    res = client.post(
        "/api/v1/admin/schools",
        json={
            "name": "Modern Vidya Niketan",
            "code": "MVN-05",
            "board": "ICSE",
            "classes": [10, 12],
        },
    )
    assert res.status_code == 200
    created = res.json()
    assert created["name"] == "Modern Vidya Niketan"
    assert created["code"] == "MVN-05"
    assert created["board"] == "ICSE"
    assert created["classes"] == [10, 12]
    assert created["status"] == "Active"
    assert len(db.schools) == 2

    # Duplicate code returns 400 instead of 500
    dup = client.post(
        "/api/v1/admin/schools",
        json={
            "name": "Duplicate School",
            "code": "mvn-05",
            "board": "CBSE",
            "classes": [10],
        },
    )
    assert dup.status_code == 409

    # Update school including code
    upd = client.patch(
        f"/api/v1/admin/schools/{created['id']}",
        json={
            "name": "Modern Vidya Niketan Updated",
            "code": "MVN-06",
            "board": "CBSE",
            "classes": [12],
            "status": "Inactive",
        },
    )
    assert upd.status_code == 200
    body = upd.json()
    assert body["code"] == "MVN-06"
    assert body["board"] == "CBSE"
    assert body["classes"] == [12]
    assert body["status"] == "Inactive"


def test_update_user_with_school_id_and_role_syncs_registration(admin_env):
    db, school, user, reg_req = admin_env
    client = TestClient(app)

    res = client.patch(
        f"/api/v1/admin/users/{user.id}",
        json={
            "name": "Aarav Sharma",
            "email": user.email,
            "school_id": str(school.id),
            "role": "teacher",
        },
    )
    assert res.status_code == 200
    assert res.json()["role"] == "Teacher"
    assert user.role == "Teacher"
    assert reg_req.role == "Teacher"


def test_patch_registration_request_updates_role_and_user(admin_env):
    db, school, user, reg_req = admin_env
    client = TestClient(app)

    res = client.patch(
        f"/api/v1/admin/registration-requests/{reg_req.id}",
        json={"role": "teacher"},
    )
    assert res.status_code == 200
    assert res.json()["role"] == "Teacher"
    assert reg_req.role == "Teacher"
    assert user.role == "Teacher"


def test_decide_registration_request_supports_role_override(admin_env, monkeypatch):
    db, school, _, _ = admin_env

    async def fake_send_email(*args, **kwargs):
        return None

    monkeypatch.setattr("app.api.v1.endpoints.registration.send_email", fake_send_email)

    pending = RegistrationRequest(
        id=uuid4(),
        email="newteacher@dpa.edu.in",
        role="Student",
        name="New Teacher",
        roll_no="",
        class_grade=12,
        school_id=school.id,
        teacher_id=None,
        password_hash="hashed",
        status="Pending",
        created_at=datetime.now(timezone.utc),
    )
    db.requests.append(pending)

    client = TestClient(app)
    res = client.post(
        f"/api/v1/admin/registration-requests/{pending.id}/decision",
        json={"decision": "Approved", "role": "teacher"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "Approved"
    assert res.json()["role"] == "Teacher"
    created_user = next(u for u in db.users if u.email == "newteacher@dpa.edu.in")
    assert created_user.role == "Teacher"


def test_bulk_import_csv_supports_school_name_headers(admin_env):
    db, _, _, _ = admin_env
    client = TestClient(app)
    csv_text = (
        "Name,Email,School,Role\n"
        "Dr. Kavita Rao,k.rao@dpa-cbse.edu.in,Delhi Public Academy,Teacher\n"
    )
    res = client.post("/api/v1/admin/users/bulk-import", json={"csv_text": csv_text})
    assert res.status_code == 200
    assert res.json()["imported_count"] == 1
    assert any(u.email == "k.rao@dpa-cbse.edu.in" and u.role == "Teacher" for u in db.users)


def test_missing_grant_and_takedown_return_404(admin_env):
    client = TestClient(app)
    assert client.delete(f"/api/v1/admin/grants/{uuid4()}").status_code == 404
    assert (
        client.post(
            f"/api/v1/admin/takedowns/{uuid4()}/resolve",
            json={"decision": "Approved"},
        ).status_code
        == 404
    )

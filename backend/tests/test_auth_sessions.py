"""Sessions and sign-in limits, with the database and Valkey replaced by fakes."""

from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.core.security import hash_password
from app.db.database import get_db
from app.main import app
from app.repositories.user_repo import UserRepository
from app.services import session_store


class FakeRedis:
    def __init__(self):
        self.data = {}

    async def set(self, key, value, ex=None):
        self.data[key] = value

    async def exists(self, key):
        return int(key in self.data)

    async def incr(self, key):
        self.data[key] = int(self.data.get(key, 0)) + 1
        return self.data[key]

    async def decr(self, key):
        self.data[key] = int(self.data.get(key, 0)) - 1
        return self.data[key]

    async def expire(self, key, seconds):
        pass

    async def delete(self, key):
        self.data.pop(key, None)


PASSWORD = "correct horse battery"


@pytest.fixture
def user(monkeypatch):
    account = SimpleNamespace(
        id=uuid4(), school_id=uuid4(), role="Student", status="Active",
        name="Test Student", email="a@example.com", password_hash=hash_password(PASSWORD), last_login=None,
    )

    async def by_email(self, email):
        return account if email == account.email else None

    async def by_id(self, user_id):
        return account if user_id == account.id else None

    async def save(self, value):
        return value

    async def no_db():
        yield None

    monkeypatch.setattr(UserRepository, "get_by_email", by_email)
    monkeypatch.setattr(UserRepository, "get_by_id", by_id)
    monkeypatch.setattr(UserRepository, "save", save)
    monkeypatch.setattr(session_store, "_redis", FakeRedis())
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    app.dependency_overrides[get_db] = no_db
    yield account
    app.dependency_overrides.pop(get_db)


def login(client, password=PASSWORD, email="a@example.com"):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def test_refresh_token_stays_in_the_cookie(user):
    client = TestClient(app)
    body = login(client).json()
    assert "refresh_token" not in body
    assert client.cookies.get("refresh_token")


def test_logout_ends_the_session_even_without_an_access_token(user):
    client = TestClient(app)
    login(client)
    first = client.cookies.get("refresh_token")
    assert client.post("/api/v1/auth/refresh").status_code == 200
    assert client.post("/api/v1/auth/logout").status_code == 200
    client.cookies.set("refresh_token", first)  # a copy taken before logout
    assert client.post("/api/v1/auth/refresh").status_code == 401


def test_refresh_reads_role_and_status_from_the_database(user):
    client = TestClient(app)
    login(client)
    user.role = "Teacher"
    assert client.post("/api/v1/auth/refresh").json()["role"] == "Teacher"
    user.status = "Suspended"
    assert client.post("/api/v1/auth/refresh").status_code == 401


def test_repeated_wrong_passwords_are_limited(user):
    client = TestClient(app)
    for _ in range(session_store.MAX_FAILURES_PER_ACCOUNT):
        assert login(client, "wrong").status_code == 401
    assert login(client).status_code == 429


def test_successful_logins_from_one_address_never_hit_the_limit(user):
    client = TestClient(app)
    for _ in range(session_store.MAX_FAILURES_PER_ACCOUNT + 5):
        assert login(client).status_code == 200


def test_production_rejects_a_placeholder_secret():
    with pytest.raises(ValueError):
        Settings(_env_file=None, ENVIRONMENT="production", JWT_SECRET_KEY="change-me-in-production")
    Settings(_env_file=None, ENVIRONMENT="production", JWT_SECRET_KEY="k7Qp2" * 10)
    Settings(_env_file=None, ENVIRONMENT="development", JWT_SECRET_KEY="ci-test-secret")

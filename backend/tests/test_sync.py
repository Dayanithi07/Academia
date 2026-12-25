"""GET /sync: change counters scoped per role, never 500."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.endpoints import sync
from app.core import cache, cache_policy
from app.dependencies.auth import CurrentUser, get_current_user
from tests.test_response_cache import FakeRedis, run

SCHOOL = "school-a"


@pytest.fixture
def env(monkeypatch):
    from app.core.config import settings

    redis = FakeRedis()
    monkeypatch.setattr(settings, "CACHE_ENABLED", True)
    monkeypatch.setattr(cache, "_client", redis)
    monkeypatch.setattr(cache, "_down_until", 0.0)
    app = FastAPI()
    app.include_router(sync.router)
    user = {"role": "Teacher"}
    app.dependency_overrides[get_current_user] = lambda: CurrentUser("u1", user["role"], SCHOOL)
    return redis, TestClient(app), user


def versions(client):
    return client.get("/sync").json()["versions"]


def test_versions_start_at_zero_and_bump_on_invalidate(env):
    _, client, _ = env
    assert versions(client) == dict(papers=0, bank=0, exams=0, student=0, admin=0, public=0)
    run(cache_policy.papers_changed(SCHOOL))  # nothing was cached: still visible
    run(cache_policy.exams_changed(SCHOOL))
    v = versions(client)
    assert v["papers"] == 2 and v["bank"] == 1 and v["exams"] == 1  # papers + duplicates, bank


def test_other_schools_do_not_leak(env):
    _, client, _ = env
    run(cache_policy.papers_changed("school-b"))
    assert versions(client)["papers"] == 0


def test_admin_counter_is_only_for_admins(env):
    _, client, user = env
    run(cache_policy.schools_changed())
    run(cache_policy.users_changed())
    user["role"] = "Student"
    assert versions(client)["admin"] == 0
    assert versions(client)["public"] == 2
    user["role"] = "Admin"
    assert versions(client)["admin"] > 0


def test_student_counter_is_per_user(env):
    _, client, _ = env
    run(cache_policy.student_changed("u1"))
    run(cache_policy.student_changed("u2"))
    assert versions(client)["student"] == 1


def test_valkey_down_returns_zeros_not_500(env):
    redis, client, _ = env
    redis.fail = True
    r = client.get("/sync")
    assert r.status_code == 200 and r.headers["x-cache"] == "BYPASS"
    assert set(r.json()["versions"].values()) == {0}


def test_disabled_cache_returns_zeros(env, monkeypatch):
    from app.core.config import settings

    _, client, _ = env
    run(cache_policy.papers_changed(SCHOOL))
    monkeypatch.setattr(settings, "CACHE_ENABLED", False)
    r = client.get("/sync")
    assert r.headers["x-cache"] == "BYPASS" and set(r.json()["versions"].values()) == {0}

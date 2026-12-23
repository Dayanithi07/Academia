"""Response cache: scoping, invalidation, ETag revalidation, fail-open, single-flight."""

import asyncio

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from redis.exceptions import RedisError

from app.core import cache, cache_policy
from app.core.config import settings


class FakePipeline:
    def __init__(self, redis):
        self.redis, self.ops = redis, []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def __getattr__(self, name):
        def queue(*args, **kwargs):
            self.ops.append((name, args, kwargs))

        return queue

    async def execute(self):
        return [await getattr(self.redis, n)(*a, **k) for n, a, k in self.ops]


class FakeRedis:
    def __init__(self):
        self.data, self.sets, self.fail = {}, {}, False

    def _check(self):
        if self.fail:
            raise RedisError("down")

    def pipeline(self, transaction=False):
        return FakePipeline(self)

    async def get(self, key):
        self._check()
        return self.data.get(key)

    async def set(self, key, value, ex=None):
        self._check()
        self.data[key] = value

    async def sadd(self, name, *keys):
        self._check()
        self.sets.setdefault(name, set()).update(keys)

    async def expire(self, name, ttl):
        self._check()

    async def smembers(self, name):
        self._check()
        return set(self.sets.get(name, ()))

    async def delete(self, *names):
        self._check()
        for n in names:
            self.data.pop(n, None)
            self.sets.pop(n, None)


@pytest.fixture
def fake(monkeypatch):
    redis = FakeRedis()
    monkeypatch.setattr(settings, "CACHE_ENABLED", True)
    monkeypatch.setattr(cache, "_client", redis)
    monkeypatch.setattr(cache, "_down_until", 0.0)
    cache._local.clear()
    cache._local_tags.clear()
    cache.stats.update(hit=0, miss=0, bypass=0, error=0)
    return redis


class Counter:
    def __init__(self, value="v1"):
        self.calls, self.value = 0, value

    async def load(self):
        self.calls += 1
        return {"value": self.value}


def run(coro):
    return asyncio.run(coro)


def test_second_read_is_a_hit_and_skips_the_loader(fake):
    counter = Counter()
    key = cache.make_key("school-a", "bank")
    first = run(cache.fetch(key, 60, [("school-a", "bank")], counter.load))
    second = run(cache.fetch(key, 60, [("school-a", "bank")], counter.load))
    assert (first[1], second[1]) == ("MISS", "HIT")
    assert first[0] == second[0]
    assert counter.calls == 1
    assert cache.stats["hit"] == 1 and cache.stats["miss"] == 1


def test_keys_never_cross_scopes_or_params(fake):
    keys = {
        cache.make_key("school-a", "bank"),
        cache.make_key("school-b", "bank"),
        cache.make_key("school-a", "bank", {"subject": "Physics"}),
        cache.make_key("school-a", "bank", {"subject": "Maths"}),
        cache.make_key("u-1", "student"),
    }
    assert len(keys) == 5
    assert cache.make_key("s", "r", {"a": None}) == cache.make_key("s", "r")


def test_invalidate_clears_only_the_tagged_scope(fake):
    a, b = Counter("a"), Counter("b")
    ka, kb = cache.make_key("school-a", "bank"), cache.make_key("school-b", "bank")
    run(cache.fetch(ka, 60, [("school-a", "bank")], a.load))
    run(cache.fetch(kb, 60, [("school-b", "bank")], b.load))

    run(cache_policy.papers_changed("school-a"))

    assert ka not in fake.data and kb in fake.data
    assert run(cache.fetch(ka, 60, [("school-a", "bank")], a.load))[1] == "MISS"
    assert run(cache.fetch(kb, 60, [("school-b", "bank")], b.load))[1] == "HIT"


def test_one_entry_can_carry_several_tags(fake):
    counter = Counter()
    key = cache.make_key("school-a", "bank", {"school": "school-b"})
    tags = [("school-a", "bank"), ("school-b", "bank")]
    run(cache.fetch(key, 60, tags, counter.load))
    run(cache_policy.bank_changed("school-b"))
    assert key not in fake.data


def test_grant_change_clears_both_schools_and_the_grant_lookup(fake):
    counter = Counter()
    run(cache.fetch(cache.make_key("target", "grants-target"), 60, [("target", "grants-target")], counter.load))
    run(cache.fetch(cache.make_key("target", "bank"), 60, [("target", "bank")], counter.load))
    run(cache_policy.grants_changed("source", "target"))
    assert not fake.data


def test_redis_down_fails_open_and_serves_from_the_loader(fake):
    fake.fail = True
    counter = Counter()
    key = cache.make_key("school-a", "bank")
    body, status = run(cache.fetch(key, 60, [("school-a", "bank")], counter.load))
    assert status == "MISS" and '"value":"v1"' in body
    assert cache.stats["error"] >= 1
    # During the cooldown a short in-process copy absorbs repeat reads.
    assert run(cache.fetch(key, 60, [("school-a", "bank")], counter.load))[1] == "HIT"
    assert counter.calls == 1


def test_invalidation_never_raises_when_redis_is_down(fake):
    fake.fail = True
    run(cache_policy.exams_changed("school-a"))


def test_local_fallback_is_cleared_by_invalidation(fake):
    fake.fail = True
    counter = Counter()
    key = cache.make_key("school-a", "exams")
    run(cache.fetch(key, 60, [("school-a", "exams")], counter.load))
    run(cache_policy.exams_changed("school-a"))
    assert run(cache.fetch(key, 60, [("school-a", "exams")], counter.load))[1] == "MISS"


def test_concurrent_misses_share_one_load(fake):
    counter = Counter()

    async def slow():
        counter.calls += 1
        await asyncio.sleep(0.05)
        return {"value": "x"}

    async def go():
        key = cache.make_key("school-a", "bank")
        return await asyncio.gather(*(cache.fetch(key, 60, [("school-a", "bank")], slow) for _ in range(5)))

    results = run(go())
    assert counter.calls == 1
    assert len({body for body, _ in results}) == 1


def test_a_failing_loader_is_not_cached(fake):
    async def boom():
        raise ValueError("nope")

    key = cache.make_key("school-a", "bank")
    with pytest.raises(ValueError):
        run(cache.fetch(key, 60, [("school-a", "bank")], boom))
    assert key not in fake.data
    assert run(cache.fetch(key, 60, [("school-a", "bank")], Counter().load))[1] == "MISS"


def test_oversized_entries_are_not_stored(fake, monkeypatch):
    monkeypatch.setattr(cache, "MAX_ENTRY_BYTES", 10)
    key = cache.make_key("school-a", "bank")
    run(cache.fetch(key, 60, [("school-a", "bank")], Counter().load))
    assert key not in fake.data


def test_disabled_cache_always_loads(monkeypatch):
    monkeypatch.setattr(settings, "CACHE_ENABLED", False)
    counter = Counter()
    key = cache.make_key("school-a", "bank")
    assert run(cache.fetch(key, 60, [], counter.load))[1] == "BYPASS"
    assert run(cache.fetch(key, 60, [], counter.load))[1] == "BYPASS"
    assert counter.calls == 2


def _app(counter, **serve_kwargs):
    app = FastAPI()

    @app.get("/items")
    async def items(request: Request):
        return await cache_policy.serve(
            request, "school-a", cache_policy.EXAMS, counter.load, **serve_kwargs
        )

    return TestClient(app)


def test_http_headers_and_etag_revalidation(fake):
    counter = Counter()
    client = _app(counter)
    first = client.get("/items")
    assert first.status_code == 200 and first.json() == {"value": "v1"}
    assert first.headers["x-cache"] == "MISS"
    assert first.headers["cache-control"] == "private, no-cache"
    assert first.headers["vary"] == "Authorization"

    second = client.get("/items", headers={"If-None-Match": first.headers["etag"]})
    assert second.status_code == 304 and second.content == b""
    assert second.headers["x-cache"] == "HIT"
    assert counter.calls == 1

    counter.value = "v2"
    run(cache_policy.exams_changed("school-a"))
    third = client.get("/items", headers={"If-None-Match": first.headers["etag"]})
    assert third.status_code == 200 and third.json() == {"value": "v2"}


def test_only_shared_reference_data_gets_a_browser_max_age(fake):
    assert cache_policy.BROWSER_MAX_AGE == {cache_policy.REGISTRATION: 300}


def test_every_resource_has_a_ttl():
    resources = {
        v for k, v in vars(cache_policy).items()
        if k.isupper() and isinstance(v, str) and k not in {"ADMIN", "PUBLIC"}
    }
    assert resources == set(cache_policy.TTL)

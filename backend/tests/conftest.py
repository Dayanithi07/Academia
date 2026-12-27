"""The response cache is off in tests unless a test turns it on, so no test talks to Valkey."""

import pytest

from app.core.config import settings


@pytest.fixture(autouse=True)
def _cache_disabled(monkeypatch):
    monkeypatch.setattr(settings, "CACHE_ENABLED", False)


@pytest.fixture(autouse=True)
def _isolate_external_services(monkeypatch):
    """No test may reach the real Gemini API or reuse a cached storage client."""
    from app.core.config import settings
    from app.services import storage_r2

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_API_KEY_FALLBACK", "")
    storage_r2._build_s3_client.cache_clear()
    yield
    storage_r2._build_s3_client.cache_clear()

"""The response cache is off in tests unless a test turns it on, so no test talks to Valkey."""

import pytest

from app.core.config import settings


@pytest.fixture(autouse=True)
def _cache_disabled(monkeypatch):
    monkeypatch.setattr(settings, "CACHE_ENABLED", False)

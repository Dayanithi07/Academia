"""Failure counters: exposed to Prometheus, bounded labels, and safe when things break."""

import asyncio

import pytest
from prometheus_client import generate_latest

from app.core import metrics


def _sample(name: str, label: str, value: str) -> float:
    for line in generate_latest().decode().splitlines():
        if line.startswith(name + "{") and f'{label}="{value}"' in line:
            return float(line.rsplit(" ", 1)[1])
    return 0.0


def test_record_failure_increments_labelled_counter():
    before = _sample("academia_failures_total", "kind", "storage_failure")
    metrics.record_failure("storage_failure", "R2 timeout")
    assert _sample("academia_failures_total", "kind", "storage_failure") == before + 1


def test_unknown_kind_is_bucketed_to_other():
    before = _sample("academia_failures_total", "kind", "other")
    metrics.record_failure("some-user-controlled-string-123")
    assert _sample("academia_failures_total", "kind", "other") == before + 1


def test_low_confidence_only_counts_below_threshold():
    before = _sample("academia_failures_total", "kind", "low_confidence_classification")
    assert metrics.record_confidence(0.9) is False
    assert metrics.record_confidence(0.3) is True
    assert metrics.record_confidence(None) is False
    assert _sample("academia_failures_total", "kind", "low_confidence_classification") == before + 1
    assert "academia_classification_confidence_bucket" in generate_latest().decode()


def test_degraded_gauge_toggles():
    metrics.set_degraded("valkey", True)
    assert _sample("academia_degraded", "component", "valkey") == 1.0
    metrics.set_degraded("valkey", False)
    assert _sample("academia_degraded", "component", "valkey") == 0.0


def test_never_raises_without_prometheus_or_sentry(monkeypatch):
    monkeypatch.setattr(metrics, "_FAILURES", None)
    monkeypatch.setattr(metrics, "_DEGRADED", None)
    monkeypatch.setattr(metrics, "_CONFIDENCE", None)
    metrics.record_failure("sweeper_error", "x" * 5000)
    metrics.record_confidence(0.1)
    metrics.set_degraded("r2", True)


def test_sentry_event_is_rate_limited(monkeypatch):
    sent = []

    class Client:
        def is_active(self):
            return True

    import sentry_sdk

    monkeypatch.setattr(sentry_sdk, "get_client", lambda: Client())
    monkeypatch.setattr(sentry_sdk, "capture_message", lambda *a, **k: sent.append(a))
    monkeypatch.setattr(metrics, "_last_sentry", {})
    for _ in range(5):
        metrics.record_failure("task_dispatch_failure", "broker down")
    assert len(sent) == 1


def test_sweeper_task_failure_is_recorded():
    from app.main import _watch_sweeper

    async def boom():
        raise RuntimeError("sweeper died")

    async def run():
        task = asyncio.create_task(boom())
        task.add_done_callback(_watch_sweeper)
        await asyncio.sleep(0.05)

    before = _sample("academia_failures_total", "kind", "sweeper_error")
    asyncio.run(run())
    assert _sample("academia_failures_total", "kind", "sweeper_error") == before + 1


def test_r2_storage_failure_increments_counter(monkeypatch):
    import pytest
    from fastapi import HTTPException
    from app.services import storage_r2

    monkeypatch.setattr(storage_r2.settings, "R2_ENDPOINT_URL", "")
    monkeypatch.setattr(storage_r2.settings, "R2_ACCESS_KEY_ID", "")

    before = _sample("academia_failures_total", "kind", "storage_failure")
    with pytest.raises(HTTPException):
        storage_r2.upload_to_r2(b"%PDF-1.4\ntest", "paper.pdf", "school-1")
    assert _sample("academia_failures_total", "kind", "storage_failure") == before + 1

    with pytest.raises(HTTPException):
        storage_r2.download_from_r2("schools/school-1/papers/x.pdf")
    assert _sample("academia_failures_total", "kind", "storage_failure") == before + 2


def test_extraction_failure_increments_counter(monkeypatch):
    from app.services import extraction

    monkeypatch.setattr(extraction.settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(extraction, "read_pages", lambda content, mime="application/pdf": ["no numbered questions here"])

    before = _sample("academia_failures_total", "kind", "extraction_failure")
    assert extraction.extract_questions(b"%PDF-1.4\nblank") == []
    assert _sample("academia_failures_total", "kind", "extraction_failure") == before + 1


def test_classification_low_confidence_increments_counter(monkeypatch):
    from types import SimpleNamespace
    from app.services import classification

    class FakeClassifier:
        def classify(self, *args, **kwargs):
            return SimpleNamespace(
                method="tfidf",
                confidence=0.25,
                accepted=False,
                chapter="Electrostatics",
                topic="Coulomb's Law",
            )

    monkeypatch.setattr(classification, "get_classifier", lambda: FakeClassifier())

    before = _sample("academia_failures_total", "kind", "low_confidence_classification")
    placed = classification.place_question(
        "Define electric flux.",
        board="CBSE",
        class_level=12,
        subject="Physics",
        form_chapter="Electrostatics",
        form_topic="Gauss's Law",
        extracted_chapter=None,
        extraction_confidence=0.9,
    )
    assert placed.confidence == 0.25
    assert placed.predicted is False
    assert _sample("academia_failures_total", "kind", "low_confidence_classification") == before + 1


def test_celery_dispatch_failure_increments_counter(monkeypatch):
    from app.services import celery_dispatch

    def boom(*args, **kwargs):
        raise RuntimeError("broker offline")

    monkeypatch.setattr(celery_dispatch._celery, "send_task", boom)
    before = _sample("academia_failures_total", "kind", "task_dispatch_failure")
    with pytest.raises(celery_dispatch.DispatchError):
        celery_dispatch.dispatch_ingest_paper("paper-1", "key-1", "school-1")
    assert _sample("academia_failures_total", "kind", "task_dispatch_failure") == before + 1


def test_cache_mark_down_increments_degraded_counter():
    from app.core import cache

    before = _sample("academia_failures_total", "kind", "cache_degraded")
    cache._mark_down("read")
    assert _sample("academia_failures_total", "kind", "cache_degraded") == before + 1
    assert _sample("academia_degraded", "component", "valkey") == 1.0

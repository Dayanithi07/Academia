"""Failure counters: exposed to Prometheus, bounded labels, and safe when things break."""

import asyncio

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

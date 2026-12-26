"""Failure counters and degraded-mode gauges for the Prometheus `/metrics` endpoint.

Everything here is a no-op when `prometheus_client` is missing, and each event is also mirrored to
Sentry (breadcrumb always, a rate-limited event) when Sentry has been initialised. It never raises,
so it is safe to call from `except` blocks and background tasks.

    from app.core.metrics import record_failure, record_confidence, set_degraded

    record_failure("storage_failure", "R2 put_object timed out")
    record_confidence(result.confidence)         # also counts low-confidence classifications
    set_degraded("valkey", True)                 # gauge 1 while a dependency is being bypassed

Call sites for the owners of those files (only app/main.py is wired so far: sweeper task death,
unhandled 500s, /ready database and Valkey gauges):

* services/extraction.py          extract_questions: record_failure("extraction_failure") when Gemini fails
                                  and when the rule parser returns no questions.
* ai_engine / worker ingest       record_confidence(result.confidence) per classified question.
* services/storage_r2.py          every except around put/get/delete: record_failure("storage_failure").
* services/celery_dispatch.py     dispatch exception: record_failure("task_dispatch_failure").
* services/session_store.py,
  core/cache.py                   each fail-open/fail-closed decision on RedisError:
                                  record_failure("cache_degraded") and set_degraded("valkey", True/False).
* services/exam_sweeper.py        except around one sweep: record_failure("sweeper_error").
"""

from __future__ import annotations

import logging
import time

log = logging.getLogger("app.metrics")

# Fixed label values keep Prometheus cardinality bounded; anything else is recorded as "other".
FAILURE_KINDS = (
    "extraction_failure",      # PDF/LLM/rule extraction raised or returned nothing
    "low_confidence_classification",
    "storage_failure",        # R2 upload/download/delete failed
    "task_dispatch_failure",  # Celery/queue enqueue failed
    "cache_degraded",         # Valkey/Redis unavailable and a fail-open/closed decision was taken
    "sweeper_error",          # exam sweeper loop raised
    "unhandled_exception",
    "readiness_failure",
)
LOW_CONFIDENCE_THRESHOLD = 0.6
_SENTRY_MIN_INTERVAL = 60.0  # seconds between Sentry events of one kind

try:  # pragma: no cover - exercised implicitly
    from prometheus_client import REGISTRY, Counter, Gauge, Histogram

    def _get(factory, name: str, doc: str, *args, **kw):
        try:
            return factory(name, doc, *args, **kw)
        except ValueError:  # already registered (module reloaded by the dev server)
            return REGISTRY._names_to_collectors.get(name)  # type: ignore[attr-defined]

    _FAILURES = _get(Counter, "academia_failures", "Operational failures by kind", ["kind"])
    _DEGRADED = _get(Gauge, "academia_degraded", "1 while a dependency is degraded or bypassed", ["component"])
    _CONFIDENCE = _get(
        Histogram, "academia_classification_confidence", "Classifier confidence",
        buckets=(0.2, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 1.0),
    )
except Exception:  # prometheus_client not installed
    _FAILURES = _DEGRADED = _CONFIDENCE = None

_last_sentry: dict[str, float] = {}


def _sentry(kind: str, detail: str | None, level: str = "warning") -> None:
    try:
        import sentry_sdk

        sentry_sdk.add_breadcrumb(category="academia.failure", message=kind, data={"detail": detail}, level=level)
        if not sentry_sdk.get_client().is_active():
            return
        now = time.monotonic()
        if now - _last_sentry.get(kind, -1e9) >= _SENTRY_MIN_INTERVAL:
            _last_sentry[kind] = now
            sentry_sdk.capture_message(f"{kind}: {detail or ''}".strip(": "), level=level)
    except Exception:
        pass


def record_failure(kind: str, detail: str | None = None) -> None:
    """Count one failure of `kind` (see FAILURE_KINDS) and mirror it to Sentry. Never raises."""
    label = kind if kind in FAILURE_KINDS else "other"
    try:
        if _FAILURES is not None:
            _FAILURES.labels(kind=label).inc()
    except Exception:
        pass
    log.warning("failure kind=%s detail=%s", label, (detail or "")[:200])
    _sentry(label, detail)


def record_confidence(confidence: float | None, threshold: float = LOW_CONFIDENCE_THRESHOLD) -> bool:
    """Observe a classifier confidence; count it as a failure kind when below `threshold`.
    Returns True when it was low confidence."""
    if confidence is None:
        return False
    try:
        if _CONFIDENCE is not None:
            _CONFIDENCE.observe(float(confidence))
    except Exception:
        pass
    if float(confidence) < threshold:
        record_failure("low_confidence_classification", f"confidence={float(confidence):.2f}")
        return True
    return False


def set_degraded(component: str, degraded: bool) -> None:
    """Gauge: 1 while `component` (e.g. 'valkey', 'database', 'r2') is degraded or bypassed."""
    try:
        if _DEGRADED is not None:
            _DEGRADED.labels(component=component[:32]).set(1 if degraded else 0)
    except Exception:
        pass
    if degraded:
        _sentry("cache_degraded" if component in ("valkey", "redis", "cache") else "readiness_failure", f"component={component}", "warning")

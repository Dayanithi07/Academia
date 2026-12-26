"""Production configuration checks.

`evaluate(env)` is pure: it takes a mapping of environment variable names to values and
returns findings. It never reads files and never puts a secret value in a message, so the
same code serves the startup hook and `scripts/check_production_ready.py`.
"""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from typing import Any, Mapping
from urllib.parse import urlparse

log = logging.getLogger(__name__)

FAIL, WARN = "fail", "warn"
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "0.0.0.0", ""}
# Defaults from app/core/config.py: running on them in production means "not configured".
_DEFAULT_DATABASE_HOST = "postgres"
_DEFAULT_REDIS_HOST = "redis"
_PLACEHOLDER_WORDS = ("change", "replace", "ci-test", "example", "secret", "password")
_TRUTHY = {"1", "true", "yes", "on"}


class ProductionConfigError(RuntimeError):
    """Raised at startup when ENVIRONMENT=production and a refusal check fails."""


@dataclass(frozen=True)
class Finding:
    level: str  # "fail" or "warn"
    code: str
    message: str  # never contains a secret value


def _get(env: Mapping[str, Any], key: str) -> str:
    value = env.get(key)
    return "" if value is None else str(value).strip()


def _host(url: str) -> str:
    try:
        return (urlparse(url).hostname or "").lower()
    except ValueError:
        return ""


def _origins(env: Mapping[str, Any]) -> list[str] | None:
    raw = env.get("CORS_ORIGINS")
    if raw is None or raw == "":
        return None
    if isinstance(raw, (list, tuple, set)):
        return [str(o).strip() for o in raw]
    text = str(raw).strip()
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return [str(o).strip() for o in parsed]
    except ValueError:
        pass
    return [o.strip() for o in text.split(",") if o.strip()]


def evaluate(env: Mapping[str, Any]) -> list[Finding]:
    """Every problem found, as fail or warn findings. Does not decide what to do with them."""
    out: list[Finding] = []

    def fail(code: str, msg: str) -> None:
        out.append(Finding(FAIL, code, msg))

    def warn(code: str, msg: str) -> None:
        out.append(Finding(WARN, code, msg))

    if _get(env, "ENVIRONMENT").lower() != "production":
        fail("environment", "ENVIRONMENT is not 'production'")

    secret = _get(env, "JWT_SECRET_KEY")
    if not secret:
        fail("jwt_secret", "JWT_SECRET_KEY is not set")
    elif len(secret) < 32:
        fail("jwt_secret", "JWT_SECRET_KEY is shorter than 32 characters")
    elif any(w in secret.lower() for w in _PLACEHOLDER_WORDS):
        fail("jwt_secret", "JWT_SECRET_KEY looks like a placeholder or default value")

    db = _get(env, "DATABASE_URL")
    if not db:
        fail("database_url", "DATABASE_URL is not set")
    elif _host(db) in _LOCAL_HOSTS or _host(db) == _DEFAULT_DATABASE_HOST:
        fail("database_url", "DATABASE_URL points at localhost or the development default host")

    redis_url = _get(env, "REDIS_URL")
    if not redis_url:
        fail("redis_url", "REDIS_URL is not set")
    else:
        host = _host(redis_url)
        if host in _LOCAL_HOSTS or host == _DEFAULT_REDIS_HOST:
            fail("redis_url", "REDIS_URL points at localhost or the development default host")
        elif not redis_url.lower().startswith("rediss://"):
            fail("redis_tls", "REDIS_URL must use rediss:// (TLS) for a remote host")

    origins = _origins(env)
    if origins is None:
        fail("cors", "CORS_ORIGINS is not set (the default allows localhost)")
    else:
        if not origins:
            fail("cors", "CORS_ORIGINS is empty")
        if any(o == "*" for o in origins):
            fail("cors", "CORS_ORIGINS contains '*'")
        if any(_host(o) in {"localhost", "127.0.0.1", "::1"} for o in origins):
            fail("cors", "CORS_ORIGINS contains a localhost origin")

    frontend = _get(env, "FRONTEND_URL")
    if not frontend:
        fail("frontend_url", "FRONTEND_URL is not set (emailed links would be wrong)")
    elif _host(frontend) in {"localhost", "127.0.0.1", "::1"}:
        fail("frontend_url", "FRONTEND_URL points at localhost")

    missing_r2 = [k for k in ("R2_ENDPOINT_URL", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME") if not _get(env, k)]
    if missing_r2:
        fail("r2", "R2 settings missing, uploads would fail: " + ", ".join(missing_r2))

    for flag in ("DEBUG", "UVICORN_RELOAD", "RELOAD"):
        if _get(env, flag).lower() in _TRUTHY:
            fail("debug", f"{flag} is enabled")

    if not _get(env, "SENTRY_DSN"):
        warn("sentry", "SENTRY_DSN is not set: errors will not be reported")
    provider = (_get(env, "EMAIL_PROVIDER") or "resend").lower()
    if provider == "smtp":
        if not (_get(env, "SMTP_USERNAME") and _get(env, "SMTP_PASSWORD")):
            warn("email", "EMAIL_PROVIDER=smtp but SMTP_USERNAME/SMTP_PASSWORD are not set: emails will not be sent")
    elif not _get(env, "RESEND_API_KEY"):
        warn("email", "No email provider configured (RESEND_API_KEY unset): OTP and notification emails will not be sent")
    if not _get(env, "GEMINI_API_KEY"):
        warn("gemini", "GEMINI_API_KEY is not set: paper extraction uses the rule-based path only")
    if _get(env, "DEMO_PASSWORD"):
        warn("demo_password", "DEMO_PASSWORD is set: remove it, demo seeds must never run in production")
    return out


def env_from_settings(settings: Any) -> dict[str, Any]:
    """Build the mapping `evaluate` expects from the loaded Settings plus the process environment."""
    names = [
        "ENVIRONMENT", "JWT_SECRET_KEY", "DATABASE_URL", "REDIS_URL", "CORS_ORIGINS", "FRONTEND_URL",
        "R2_ENDPOINT_URL", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME",
        "SENTRY_DSN", "RESEND_API_KEY", "EMAIL_PROVIDER", "SMTP_USERNAME", "SMTP_PASSWORD", "GEMINI_API_KEY",
    ]
    env: dict[str, Any] = {n: getattr(settings, n, "") for n in names}
    for extra in ("DEBUG", "UVICORN_RELOAD", "RELOAD", "DEMO_PASSWORD"):
        env[extra] = os.environ.get(extra, "")
    return env


def run_startup_checks(settings: Any) -> list[Finding]:
    """Log every finding. In production raise ProductionConfigError listing all failures."""
    findings = evaluate(env_from_settings(settings))
    production = str(getattr(settings, "ENVIRONMENT", "")).lower() == "production"
    failures = [f for f in findings if f.level == FAIL]
    if production and failures:
        lines = "; ".join(f"[{f.code}] {f.message}" for f in failures)
        raise ProductionConfigError(f"Refusing to start in production: {lines}")
    if production:
        for f in findings:
            log.warning("Production config warning [%s]: %s", f.code, f.message)
    else:
        # Outside production only warn, and only once for the whole set.
        env_issues = [f for f in findings if f.code != "environment"]
        if env_issues:
            log.warning("Not production-ready (ignored outside production): %s", ", ".join(sorted({f.code for f in env_issues})))
    return findings

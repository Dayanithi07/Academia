import logging
from types import SimpleNamespace

import pytest

from app.core.production_checks import FAIL, WARN, ProductionConfigError, evaluate, run_startup_checks

GOOD_SECRET = "Xk9vQ2mR7tLp4WzB8nYc1HdJ6sFa3GuE0o"


def good_env(**over):
    env = {
        "ENVIRONMENT": "production",
        "JWT_SECRET_KEY": GOOD_SECRET,
        "DATABASE_URL": "postgresql+asyncpg://u:pw-not-real@db.example.org:5432/app",
        "REDIS_URL": "rediss://default:pw-not-real@cache.example.org:6379",
        "CORS_ORIGINS": ["https://app.example.org"],
        "FRONTEND_URL": "https://app.example.org",
        "R2_ENDPOINT_URL": "https://x.r2.example.org",
        "R2_ACCESS_KEY_ID": "id",
        "R2_SECRET_ACCESS_KEY": "key",
        "R2_BUCKET_NAME": "bucket",
        "SENTRY_DSN": "https://k@sentry.example.org/1",
        "RESEND_API_KEY": "rk",
        "GEMINI_API_KEY": "gk",
    }
    env.update(over)
    return env


def codes(findings, level):
    return {f.code for f in findings if f.level == level}


def test_clean_environment_has_no_findings():
    assert evaluate(good_env()) == []


@pytest.mark.parametrize(
    "over, code",
    [
        ({"JWT_SECRET_KEY": ""}, "jwt_secret"),
        ({"JWT_SECRET_KEY": "short"}, "jwt_secret"),
        ({"JWT_SECRET_KEY": "change-me-in-production-" + "x" * 20}, "jwt_secret"),
        ({"DATABASE_URL": ""}, "database_url"),
        ({"DATABASE_URL": "postgresql+asyncpg://u:p@localhost/db"}, "database_url"),
        ({"REDIS_URL": ""}, "redis_url"),
        ({"REDIS_URL": "redis://127.0.0.1:6379/0"}, "redis_url"),
        ({"REDIS_URL": "redis://cache.example.org:6379"}, "redis_tls"),
        ({"CORS_ORIGINS": ["*"]}, "cors"),
        ({"CORS_ORIGINS": ["https://a.example.org", "http://localhost:5173"]}, "cors"),
        ({"CORS_ORIGINS": None}, "cors"),
        ({"FRONTEND_URL": ""}, "frontend_url"),
        ({"R2_BUCKET_NAME": ""}, "r2"),
        ({"R2_ENDPOINT_URL": ""}, "r2"),
        ({"DEBUG": "true"}, "debug"),
        ({"ENVIRONMENT": "development"}, "environment"),
    ],
)
def test_each_refusal(over, code):
    assert code in codes(evaluate(good_env(**over)), FAIL)


@pytest.mark.parametrize(
    "over, code",
    [
        ({"SENTRY_DSN": ""}, "sentry"),
        ({"RESEND_API_KEY": ""}, "email"),
        ({"EMAIL_PROVIDER": "smtp"}, "email"),
        ({"GEMINI_API_KEY": ""}, "gemini"),
        ({"DEMO_PASSWORD": "x"}, "demo_password"),
    ],
)
def test_each_warning_is_not_a_failure(over, code):
    findings = evaluate(good_env(**over))
    assert code in codes(findings, WARN)
    assert not codes(findings, FAIL)


def test_smtp_configured_is_fine():
    env = good_env(EMAIL_PROVIDER="smtp", RESEND_API_KEY="", SMTP_USERNAME="u", SMTP_PASSWORD="p")
    assert "email" not in codes(evaluate(env), WARN)


def test_cors_accepts_json_and_comma_strings():
    assert evaluate(good_env(CORS_ORIGINS='["https://a.example.org"]')) == []
    assert evaluate(good_env(CORS_ORIGINS="https://a.example.org,https://b.example.org")) == []
    assert "cors" in codes(evaluate(good_env(CORS_ORIGINS="https://a.example.org,*")), FAIL)


def test_startup_refuses_and_lists_every_problem_without_secrets():
    bad = SimpleNamespace(**good_env(JWT_SECRET_KEY="weak-secret-VALUE", REDIS_URL="redis://localhost:6379", FRONTEND_URL=""))
    with pytest.raises(ProductionConfigError) as exc:
        run_startup_checks(bad)
    text = str(exc.value)
    for code in ("jwt_secret", "redis_url", "frontend_url"):
        assert f"[{code}]" in text
    assert "weak-secret-VALUE" not in text and "pw-not-real" not in text


def test_startup_ok_in_production_logs_warnings(caplog):
    s = SimpleNamespace(**good_env(SENTRY_DSN=""))
    with caplog.at_level(logging.WARNING):
        run_startup_checks(s)
    assert "sentry" in caplog.text


def test_outside_production_only_warns(caplog):
    s = SimpleNamespace(**good_env(ENVIRONMENT="development", DATABASE_URL="postgresql+asyncpg://u:p@localhost/db"))
    with caplog.at_level(logging.WARNING):
        findings = run_startup_checks(s)  # must not raise
    assert findings and "database_url" in caplog.text

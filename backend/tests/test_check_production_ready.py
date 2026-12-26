import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("check_production_ready", ROOT / "scripts" / "check_production_ready.py")
cpr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cpr)

GOOD = {
    "ENVIRONMENT": "production",
    "JWT_SECRET_KEY": "Xk9vQ2mR7tLp4WzB8nYc1HdJ6sFa3GuE0o",
    "DATABASE_URL": "postgresql+asyncpg://u:p@db.example.org/app",
    "REDIS_URL": "rediss://cache.example.org:6379",
    "CORS_ORIGINS": '["https://app.example.org"]',
    "FRONTEND_URL": "https://app.example.org",
    "R2_ENDPOINT_URL": "https://r2.example.org",
    "R2_ACCESS_KEY_ID": "a",
    "R2_SECRET_ACCESS_KEY": "b",
    "R2_BUCKET_NAME": "c",
}


def make_repo(tmp_path, placeholder):
    (tmp_path / "frontend/public").mkdir(parents=True)
    (tmp_path / "frontend/public/_headers").write_text("connect-src " + ("https://YOUR-API-HOST" if placeholder else "https://api.example.org"))
    (tmp_path / "backend").mkdir()
    (tmp_path / "backend/requirements.txt").write_text("fastapi>=0.115.0\n")
    (tmp_path / "Dockerfile").write_text("FROM python:3.11-slim\n")
    (tmp_path / ".github/workflows").mkdir(parents=True)
    (tmp_path / ".github/workflows/ci.yml").write_text('python-version: "3.11"\n')
    return tmp_path


def test_fails_with_empty_environment(capsys):
    assert cpr.main(env={}) == 1
    assert "FAIL" in capsys.readouterr().out


def test_passes_on_clean_env_and_repo(tmp_path, capsys):
    root = make_repo(tmp_path, placeholder=False)
    assert cpr.main(env=GOOD, root=root) == 0
    out = capsys.readouterr().out
    assert "0 failure(s)" in out and GOOD["JWT_SECRET_KEY"] not in out


def test_placeholder_in_headers_fails(tmp_path):
    assert cpr.main(env=GOOD, root=make_repo(tmp_path, placeholder=True)) == 1

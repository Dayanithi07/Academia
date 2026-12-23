from fastapi.testclient import TestClient
from app.main import app
from app.services.storage_r2 import validate_file_signature_and_size
from fastapi import HTTPException
import pytest

client = TestClient(app)


def test_health_and_metrics(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    metrics = client.get("/metrics")
    assert metrics.status_code == 200


def test_unauthenticated_routes_blocked():
    assert client.get("/api/v1/admin/schools").status_code == 401
    assert client.get("/api/v1/hod/submissions").status_code == 401
    assert client.get("/api/v1/student/exams").status_code == 401


def test_magic_byte_validation():
    assert validate_file_signature_and_size(b"%PDF-1.4 sample") == "application/pdf"
    with pytest.raises(HTTPException) as exc:
        validate_file_signature_and_size(b"MZ_FAKE_EXE_CONTENT")
    assert exc.value.status_code == 400

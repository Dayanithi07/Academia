"""Redis TLS options, R2 failure, class levels, chapter-weighted assembly, sealed scripts."""

import asyncio
import importlib.util
import ssl
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.api.v1.endpoints import teacher_exams
from app.schemas.exam import AutoAssembleRequest, ChapterWeightage, ExamCreate
from app.schemas.paper import QuestionCreate
from app.services import storage_r2
from app.services.exam_service import ExamService

PDF = b"%PDF-1.4 test"


def run(coro):
    return asyncio.run(coro)


def _load_celery_module():
    path = Path(__file__).resolve().parents[2] / "worker" / "celery_app.py"
    spec = importlib.util.spec_from_file_location("worker_celery_app", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_worker_redis_tls_verifies_certificates(monkeypatch):
    pytest.importorskip("celery")
    monkeypatch.delenv("REDIS_SSL_CA_CERTS", raising=False)
    module = _load_celery_module()
    assert module.build_ssl_options("redis://localhost:6379/1") == {}
    secure = module.build_ssl_options("rediss://host:6380/1")
    assert secure == {"ssl_cert_reqs": ssl.CERT_REQUIRED}
    monkeypatch.setenv("REDIS_SSL_CA_CERTS", "/etc/ca.pem")
    assert module.build_ssl_options("rediss://host:6380/1")["ssl_ca_certs"] == "/etc/ca.pem"


def test_r2_unconfigured_raises_503(monkeypatch):
    monkeypatch.setattr(storage_r2.settings, "R2_ENDPOINT_URL", "")
    with pytest.raises(HTTPException) as exc:
        storage_r2.upload_to_r2(PDF, "a.pdf", str(uuid4()))
    assert exc.value.status_code == 503


def test_r2_failed_upload_raises_503_without_leaking(monkeypatch):
    class Boom:
        def put_object(self, **kw):
            raise RuntimeError("secret-key-123 exploded")

    monkeypatch.setattr(storage_r2.settings, "R2_ENDPOINT_URL", "https://r2.example")
    monkeypatch.setattr(storage_r2.settings, "R2_ACCESS_KEY_ID", "id")
    monkeypatch.setattr(storage_r2.boto3, "client", lambda *a, **k: Boom())
    with pytest.raises(HTTPException) as exc:
        storage_r2.upload_to_r2(PDF, "a.pdf", str(uuid4()))
    assert exc.value.status_code == 503
    assert "secret" not in exc.value.detail


def test_r2_success_returns_key(monkeypatch):
    class Ok:
        def put_object(self, **kw):
            pass

    monkeypatch.setattr(storage_r2.settings, "R2_ENDPOINT_URL", "https://r2.example")
    monkeypatch.setattr(storage_r2.settings, "R2_ACCESS_KEY_ID", "id")
    monkeypatch.setattr(storage_r2.boto3, "client", lambda *a, **k: Ok())
    assert storage_r2.upload_to_r2(PDF, "a.pdf", "s1").startswith("schools/s1/papers/")


def test_class_level_only_10_or_12():
    base = dict(title="Unit test", subject="Physics", duration_minutes=30, total_marks=20)
    assert ExamCreate(class_level=12, **base).class_level == 12
    with pytest.raises(ValidationError):
        ExamCreate(class_level=11, **base)
    with pytest.raises(ValidationError):
        AutoAssembleRequest(class_level=11, subject="P", total_marks=20, weightages=[])
    with pytest.raises(ValidationError):
        QuestionCreate(
            stem="What is x?", board="CBSE", class_level=11, subject="P", chapter="c",
            topic="t", marks=1, difficulty="Easy",
        )


def _q(chapter, marks, difficulty="Medium", options=None):
    return SimpleNamespace(
        id=uuid4(), chapter=chapter, marks=marks, difficulty=difficulty,
        options=options, stem=f"{chapter} {marks}",
    )


class FakePapers:
    def __init__(self, questions):
        self.questions = questions

    async def list_approved_questions(self, **kw):
        return self.questions


def _assemble(questions, total, weights):
    service = ExamService.__new__(ExamService)
    service.papers = FakePapers(questions)
    body = AutoAssembleRequest(
        class_level=12, subject="Physics", total_marks=total,
        weightages=[ChapterWeightage(chapter=c, weight_percent=w) for c, w in weights],
    )
    return run(service.auto_assemble(body, uuid4()))


def test_assemble_exact_fit_mixes_difficulty():
    qs = [_q("Optics", 2, d) for d in ("Easy", "Medium", "Hard") * 3] + [
        _q("Waves", 5, d) for d in ("Easy", "Medium", "Hard") * 2
    ]
    out = _assemble(qs, 20, [("Optics", 50), ("Waves", 50)])
    assert out["assembled_marks"] == 20 and out["shortfalls"] == []
    by = {c["chapter"]: c for c in out["chapters"]}
    assert by["Optics"]["target_marks"] == 10 and by["Optics"]["assembled_marks"] == 10
    optics = [q for q in out["questions"] if q["chapter"] == "Optics"]
    assert {q["difficulty"] for q in optics} == {"Easy", "Medium", "Hard"}
    assert {"id", "chapter", "marks", "difficulty", "stem"} <= set(out["questions"][0])


def test_assemble_short_chapter_reports_shortfall():
    qs = [_q("Optics", 2)] * 1 + [_q("Waves", 5) for _ in range(4)]
    out = _assemble(qs, 20, [("Optics", 50), ("Waves", 50)])
    assert out["assembled_marks"] < 20
    assert out["shortfalls"][0]["chapter"] == "Optics"
    assert out["shortfalls"][0]["missing_marks"] == 8


def test_assemble_rejects_bad_weights_and_unknown_chapter():
    qs = [_q("Optics", 2) for _ in range(10)]
    with pytest.raises(HTTPException) as bad:
        _assemble(qs, 20, [("Optics", 60)])
    assert bad.value.status_code == 422
    with pytest.raises(HTTPException) as unknown:
        _assemble(qs, 20, [("Optics", 50), ("Nuclei", 50)])
    assert unknown.value.status_code == 422 and "Nuclei" in unknown.value.detail
    with pytest.raises(ValidationError):
        AutoAssembleRequest(class_level=12, subject="P", total_marks=5, weightages=[])


def test_scripts_sealed_until_exam_closes():
    future = SimpleNamespace(closes_at=datetime.now(timezone.utc) + timedelta(hours=1))
    with pytest.raises(HTTPException) as exc:
        teacher_exams._require_closed(future)
    assert exc.value.status_code == 409
    assert exc.value.detail == "Scripts open when the examination closes"
    teacher_exams._require_closed(SimpleNamespace(closes_at=datetime.now(timezone.utc) - timedelta(minutes=1)))
    teacher_exams._require_closed(SimpleNamespace(closes_at=None))

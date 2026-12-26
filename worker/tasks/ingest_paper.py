import os
import sys
import tempfile
import uuid
from pathlib import Path
from urllib.parse import urlparse

import boto3
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from worker.celery_app import celery_app

APP_ROOT = Path(__file__).resolve().parents[2]
BACKEND = APP_ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.document_processing.extractor import PDFExtractor
from ai_engine.duplicate_detection.detector import DuplicateDetector
from ai_engine.pipelines.paper_ingest import PaperIngestWorkflow
from ai_engine.question_extraction.splitter import QuestionSplitter

from app.core.config import settings
from app.core.metrics import record_confidence, record_failure
from app.models.question_bank import DuplicateFlag, Paper, Question
from worker.tasks.cache_bust import bust_school_cache


def _database_url() -> str:
    url = str(settings.DATABASE_URL).replace("+asyncpg", "+psycopg")
    url = url.replace("?sslmode=require", "")
    return url


def _connect_args() -> dict:
    hostname = urlparse(_database_url()).hostname
    if hostname not in ("localhost", "127.0.0.1", None):
        return {"sslmode": "require"}
    return {}


engine = create_engine(
    _database_url(),
    pool_size=2,
    max_overflow=2,
    pool_pre_ping=True,
    connect_args=_connect_args(),
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def _download_from_r2(object_key: str) -> str:
    if not settings.R2_ENDPOINT_URL or not settings.R2_ACCESS_KEY_ID:
        record_failure("storage_failure", "R2 storage is not configured")
        raise RuntimeError("R2 storage is not configured")
    client = boto3.client(
        "s3",
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
    )
    suffix = os.path.splitext(object_key)[1] or ".pdf"
    fd, path = tempfile.mkstemp(suffix=suffix)
    with os.fdopen(fd, "wb") as handle:
        client.download_fileobj(settings.R2_BUCKET_NAME, object_key, handle)
    return path


@celery_app.task(bind=True, max_retries=3, default_retry_delay=15)
def process_uploaded_paper(self, paper_id: str, r2_object_key: str, school_id: str) -> dict:
    paper_uuid = uuid.UUID(paper_id)
    school_uuid = uuid.UUID(school_id)

    with SessionLocal() as session:
        paper = session.execute(
            select(Paper).where(Paper.id == paper_uuid, Paper.school_id == school_uuid)
        ).scalar_one_or_none()
        if paper is None:
            raise RuntimeError(f"Paper {paper_id} not found for school {school_id}")
        metadata = {
            "board": paper.board,
            "class_level": paper.class_level,
            "subject": paper.subject,
            "chapter": paper.chapter,
            "topic": paper.topic,
            "year": paper.year,
            "resource_type": paper.resource_type,
        }

    pdf_path = _download_from_r2(r2_object_key)
    saved_questions = []
    try:
        workflow = PaperIngestWorkflow(
            extractor=PDFExtractor(),
            splitter=QuestionSplitter(),
            classifier=SyllabusClassifier(),
            detector=DuplicateDetector(),
        )
        parsed = workflow.extract_questions(pdf_path, metadata=metadata)

        with SessionLocal() as session:
            for item in parsed:
                marks_text = str(item.get("marks") or "").strip()
                marks = int(marks_text) if marks_text.isdigit() else 0
                confidence = min(float(item.get("confidence", 1.0)), float(item["class_confidence"]))
                record_confidence(confidence)
                raw_page = item.get("source_page") if item.get("source_page") is not None else item.get("page")
                source_page = int(raw_page) if isinstance(raw_page, int) and raw_page > 0 else None
                question = Question(
                    id=uuid.uuid4(),
                    paper_id=paper_uuid,
                    school_id=school_uuid,
                    stem=item["text"],
                    board=item["board"],
                    class_level=int(item["class_level"]),
                    subject=item["subject"],
                    chapter=item["chapter"],
                    topic=item["topic"],
                    marks=marks,
                    difficulty=item["difficulty"],
                    # Never report more certainty than the weaker of extraction and classification.
                    confidence=confidence,
                    status="Draft",
                    source_page=source_page,
                    embedding=item["embedding"],
                )
                session.add(question)
                saved_questions.append((question, item["embedding"]))

            existing = session.execute(
                select(Question).where(
                    Question.school_id == school_uuid,
                    Question.paper_id != paper_uuid,
                    Question.embedding.is_not(None),
                )
            ).scalars().all()
            existing_items = [
                (row.id, [float(value) for value in row.embedding])
                for row in existing
                if row.embedding is not None
            ]
            known = session.execute(
                select(DuplicateFlag.source_question_id, DuplicateFlag.candidate_question_id).where(
                    DuplicateFlag.school_id == school_uuid
                )
            ).all()

            # New-vs-existing AND new-vs-new, one flag per unordered pair (shared helper).
            pairs = workflow.detector.find_pairs(
                [(question.id, embedding) for question, embedding in saved_questions],
                existing_items,
                skip_pairs=[tuple(row) for row in known],
            )
            for pair in pairs:
                session.add(
                    DuplicateFlag(
                        school_id=school_uuid,
                        source_question_id=pair.source_id,
                        candidate_question_id=pair.candidate_id,
                        similarity_score=pair.similarity_score,
                        resolution="Pending",
                    )
                )
            session.commit()
        bust_school_cache(school_id)
    finally:
        try:
            os.unlink(pdf_path)
        except OSError:
            pass

    return {
        "paper_id": paper_id,
        "school_id": school_id,
        "r2_object_key": r2_object_key,
        "questions_extracted": len(saved_questions),
        "status": "ingested",
    }

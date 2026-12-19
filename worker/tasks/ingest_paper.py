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
from ai_engine.question_extraction.splitter import QuestionSplitter

from app.core.config import settings
from app.models.question_bank import DuplicateFlag, Question


def _database_url() -> str:
    url = str(settings.DATABASE_URL).replace("+asyncpg", "+psycopg")
    url = url.replace("?sslmode=require", "")
    return url


def _connect_args() -> dict:
    hostname = urlparse(_database_url()).hostname
    if hostname not in ("localhost", "127.0.0.1", None):
        return {"ssl": "require"}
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
        raise RuntimeError("R2 storage is not configured")
    client = boto3.client(
        "s3",
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
    )
    fd, path = tempfile.mkstemp(suffix=".pdf")
    with os.fdopen(fd, "wb") as handle:
        client.download_fileobj(settings.R2_BUCKET_NAME, object_key, handle)
    return path


@celery_app.task(bind=True, max_retries=3, default_retry_delay=15)
def process_uploaded_paper(self, paper_id: str, r2_object_key: str, school_id: str) -> dict:
    paper_uuid = uuid.UUID(paper_id)
    school_uuid = uuid.UUID(school_id)

    pdf_path = _download_from_r2(r2_object_key)
    try:
        extractor = PDFExtractor()
        extraction = extractor.extract_with_fallback(pdf_path)
        pages = extraction.get("pages", [])

        splitter = QuestionSplitter()
        parsed = splitter.split_questions(pages)

        classifier = SyllabusClassifier()
        detector = DuplicateDetector()

        saved_questions = []
        with SessionLocal() as session:
            for item in parsed:
                marks_text = (item.get("marks") or "").strip()
                marks = int(marks_text) if marks_text.isdigit() else 0
                result = classifier.classify(item["text"])
                question = Question(
                    id=uuid.uuid4(),
                    paper_id=paper_uuid,
                    school_id=school_uuid,
                    stem=item["text"],
                    board=result.board,
                    class_level=12,
                    subject=result.subject,
                    chapter=result.chapter,
                    topic=result.topic,
                    marks=marks,
                    difficulty=result.difficulty,
                    confidence=float(result.confidence),
                    status="Draft",
                )
                session.add(question)
                saved_questions.append(question)

            existing = session.execute(
                select(Question).where(
                    Question.school_id == school_uuid,
                    Question.embedding.is_not(None),
                )
            ).scalars().all()
            existing_items = [(str(q.id), q.embedding) for q in existing]

            for question in saved_questions:
                if question.embedding is None:
                    continue
                candidates = detector.find_duplicates(question.embedding, existing_items)
                for candidate in candidates:
                    session.add(
                        DuplicateFlag(
                            school_id=school_uuid,
                            source_question_id=question.id,
                            candidate_question_id=uuid.UUID(candidate.candidate_question_id),
                            similarity_score=candidate.similarity_score,
                            resolution="Pending",
                        )
                    )
            session.commit()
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

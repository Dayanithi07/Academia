"""Chapter/topic prediction for uploaded questions, wrapping ai_engine's syllabus classifier.

The classifier loads once (thread-safe) and is only a helper: any failure returns the
teacher's own form values, so classification can never fail an upload.
"""

import logging
import threading
from dataclasses import dataclass

from app.core.metrics import record_confidence

log = logging.getLogger(__name__)

_classifier = None
_lock = threading.Lock()


@dataclass(frozen=True)
class Placement:
    chapter: str
    topic: str
    confidence: float  # min(extraction, classifier) when a prediction exists
    predicted: bool  # True when the model's chapter/topic replaced the form values


def get_classifier():
    global _classifier
    with _lock:
        if _classifier is None:
            from ai_engine.classification.classifier import SyllabusClassifier

            _classifier = SyllabusClassifier()
        return _classifier


def place_question(
    stem: str,
    *,
    board: str,
    class_level: int,
    subject: str,
    form_chapter: str,
    form_topic: str,
    extracted_chapter: str | None,
    extraction_confidence: float,
    syllabus=None,
) -> Placement:
    """Prefer a confident, syllabus-valid prediction; otherwise keep the teacher's values."""
    fallback = Placement(extracted_chapter or form_chapter, form_topic, extraction_confidence, False)
    try:
        result = get_classifier().classify(
            stem,
            board_hint=board,
            subject_hint=subject,
            chapter_hint=form_chapter,
            topic_hint=form_topic,
            class_hint=class_level,
            syllabus=syllabus,
        )
    except Exception as exc:
        log.warning("Classification skipped (%s)", type(exc).__name__)
        return fallback
    if result.method == "hint":
        return fallback
    confidence = min(extraction_confidence, result.confidence)
    record_confidence(confidence)
    if result.accepted:
        return Placement(result.chapter, result.topic, confidence, True)
    return Placement(fallback.chapter, fallback.topic, confidence, False)

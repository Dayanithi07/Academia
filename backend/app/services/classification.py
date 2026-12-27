"""Chapter/topic prediction for uploaded questions, wrapping ai_engine's syllabus classifier.

The classifier loads once (thread-safe) and is only a helper: any failure returns the
teacher's own form values, so classification can never fail an upload.
"""

import logging
import threading
from dataclasses import dataclass, replace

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
    method: str = "form"  # model | keyword | gemini | hint (nothing could place it) | error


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
        return replace(fallback, method="error")
    if result.method == "hint":
        return replace(fallback, method="hint")
    confidence = min(extraction_confidence, result.confidence)
    record_confidence(confidence)
    if result.accepted:
        return Placement(result.chapter, result.topic, confidence, True, result.method)
    return Placement(fallback.chapter, fallback.topic, confidence, False, result.method)


def place_questions(
    items: list[dict],
    *,
    board: str,
    class_level: int,
    subject: str,
    form_chapter: str,
    form_topic: str,
    syllabus=None,
) -> list[Placement]:
    """Place every extracted question; those the local classifier did not place confidently go to Gemini in batches."""
    placements = [
        place_question(
            item["stem"],
            board=board,
            class_level=class_level,
            subject=subject,
            form_chapter=form_chapter,
            form_topic=form_topic,
            extracted_chapter=item.get("chapter"),
            extraction_confidence=item["confidence"],
            syllabus=syllabus,
        )
        for item in items
    ]
    # Low-confidence predictions are included: otherwise they silently keep the form's chapter (e.g. "Sample").
    unplaced = [(i, items[i]["stem"]) for i, p in enumerate(placements) if not p.predicted]
    if not unplaced:
        return placements
    from app.services.gemini_classification import classify_batch_with_gemini

    try:
        found = classify_batch_with_gemini(
            unplaced, board=board, class_level=class_level, subject=subject,
            syllabus=syllabus or get_classifier().syllabus,
        )
    except Exception as exc:
        log.warning("Gemini classification fallback skipped (%s)", type(exc).__name__)
        return placements
    for i, (chapter, topic, conf) in found.items():
        confidence = min(items[i]["confidence"], conf)
        record_confidence(confidence)
        placements[i] = Placement(chapter, topic, confidence, True, "gemini")
    return placements

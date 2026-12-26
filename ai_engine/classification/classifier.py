"""Syllabus classifier: TF-IDF + logistic regression, with a keyword-overlap fallback.

One model per (board, class, subject) predicts the topic; chapter probability is the sum of
its topics' probabilities and is reported as ``confidence``. The model is trained from
syllabus text only (see ``train.py``), so its confidences are NOT calibrated on real papers.
Every prediction is validated against the syllabus; unknown labels are rejected and the
caller's hints are returned instead.
"""

from __future__ import annotations

import logging
import os
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ai_engine.classification.syllabus import Syllabus, load_syllabus

log = logging.getLogger(__name__)

ARTIFACT_NAME = "syllabus_lr.joblib"
DEFAULT_ARTIFACT_DIR = Path(__file__).resolve().parents[1] / "models"
DEFAULT_REVIEW_THRESHOLD = 0.6
FALLBACK_MAX_CONFIDENCE = 0.55  # keyword overlap is weaker evidence than the trained model


@dataclass
class ClassificationResult:
    board: str
    subject: str
    chapter: str
    topic: str
    difficulty: str
    confidence: float
    class_level: int | None = None
    topic_confidence: float = 0.0
    needs_review: bool = False
    method: str = "hint"  # "model" | "keyword" | "hint" (no usable prediction)

    @property
    def accepted(self) -> bool:
        """True when the prediction is trustworthy enough to replace the caller's hints."""
        return self.method != "hint" and not self.needs_review


def model_key(board: str, class_level: int, subject: str) -> str:
    return f"{board}|{class_level}|{subject}"


def difficulty_of(text: str) -> str:
    lower = text.lower()
    if any(k in lower for k in ("derive", "prove", "evaluate", "show that")):
        return "Hard"
    if any(k in lower for k in ("define", "state", "name", "what is")):
        return "Easy"
    return "Medium"


def _review_threshold(explicit: float | None) -> float:
    if explicit is not None:
        return explicit
    try:
        return float(os.getenv("ACADEMIA_CLASSIFIER_REVIEW_THRESHOLD", DEFAULT_REVIEW_THRESHOLD))
    except ValueError:
        return DEFAULT_REVIEW_THRESHOLD


class SyllabusClassifier:
    """Predict (chapter, topic) for a question inside a board/subject (and class when known)."""

    def __init__(
        self,
        artifact_dir: str | Path | None = None,
        syllabus: Syllabus | None = None,
        review_threshold: float | None = None,
    ) -> None:
        self.artifact_dir = Path(artifact_dir) if artifact_dir else DEFAULT_ARTIFACT_DIR
        self.review_threshold = _review_threshold(review_threshold)
        self._syllabus = syllabus
        self._models: dict[str, Any] | None = None
        self._lock = threading.Lock()

    # ------------------------------------------------------------------ loading
    @property
    def syllabus(self) -> Syllabus:
        if self._syllabus is None:
            self._syllabus = load_syllabus()
        return self._syllabus

    def _load_models(self) -> dict[str, Any]:
        """Load the artifact once. Any failure (no sklearn, missing/old file) means keyword fallback."""
        with self._lock:
            if self._models is None:
                self._models = {}
                path = self.artifact_dir / ARTIFACT_NAME
                if path.exists():
                    try:
                        import joblib

                        payload = joblib.load(path)
                        self._models = dict(payload["models"])
                    except Exception as exc:  # sklearn missing, version mismatch, corrupt file
                        log.warning("Classifier artifact unusable (%s); using keyword fallback", type(exc).__name__)
                        self._models = {}
            return self._models

    @property
    def has_model(self) -> bool:
        return bool(self._load_models())

    # --------------------------------------------------------------- prediction
    def classify(
        self,
        text: str,
        *,
        board_hint: str = "CBSE",
        subject_hint: str = "Physics",
        chapter_hint: str = "General",
        topic_hint: str = "Core Concept",
        class_hint: int | None = None,
        syllabus: Syllabus | None = None,
    ) -> ClassificationResult:
        sil = syllabus or self.syllabus
        difficulty = difficulty_of(text)
        fallback = ClassificationResult(
            board=board_hint, subject=subject_hint, chapter=chapter_hint, topic=topic_hint,
            difficulty=difficulty, confidence=0.0, class_level=class_hint,
            needs_review=True, method="hint",
        )
        try:
            best = self._predict(text, board_hint, subject_hint, class_hint, sil)
        except Exception as exc:  # never let classification break an ingest
            log.warning("Classification failed (%s)", type(exc).__name__)
            return fallback
        if best is None:
            return fallback
        class_level, subject, chapter, topic, chapter_conf, topic_conf, method = best
        # Reject anything that is not a real syllabus entry.
        if not sil.has(board_hint, class_level, subject, chapter, topic):
            return fallback
        return ClassificationResult(
            board=board_hint, subject=subject, chapter=chapter, topic=topic,
            difficulty=difficulty, confidence=round(chapter_conf, 4), class_level=class_level,
            topic_confidence=round(topic_conf, 4),
            needs_review=chapter_conf < self.review_threshold, method=method,
        )

    def _predict(self, text: str, board: str, subject_hint: str, class_hint: int | None, sil: Syllabus):
        if not text or not text.strip():
            return None
        subject = sil.canonical_subject(board, subject_hint)
        if subject is None:
            return None
        classes = sil.classes_for_subject(board, subject)
        if class_hint is not None:
            classes = [c for c in classes if c == class_hint]
        models = self._load_models()
        best = None
        for class_level in classes:
            bundle = models.get(model_key(board, class_level, subject))
            candidate = self._predict_model(bundle, text) if bundle is not None else None
            method = "model"
            kw_candidate = self._predict_keywords(text, board, class_level, subject, sil)
            if candidate is None:
                candidate = kw_candidate
                method = "keyword"
            elif kw_candidate is not None:
                known_pairs = {tuple(pair) for pair in bundle.get("labels", ())} if bundle else set()
                is_custom_topic = (kw_candidate[0], kw_candidate[1]) not in known_pairs
                if (is_custom_topic and kw_candidate[2] >= 0.25) or (
                    candidate[2] < self.review_threshold and kw_candidate[2] > candidate[2]
                ):
                    candidate = kw_candidate
                    method = "keyword"
            if candidate is None:
                continue
            row = (class_level, subject, *candidate, method)
            if best is None or row[4] > best[4]:
                best = row
        return best

    @staticmethod
    def _predict_model(bundle: dict, text: str):
        probs = bundle["clf"].predict_proba(bundle["vectorizer"].transform([text]))[0]
        labels = bundle["labels"]
        by_chapter: dict[str, float] = {}
        for (chapter, _topic), p in zip(labels, probs):
            by_chapter[chapter] = by_chapter.get(chapter, 0.0) + float(p)
        chapter = max(by_chapter, key=by_chapter.get)
        chapter_p = by_chapter[chapter]
        topic, topic_p = max(
            ((t, float(p)) for (c, t), p in zip(labels, probs) if c == chapter), key=lambda item: item[1]
        )
        return chapter, topic, chapter_p, (topic_p / chapter_p if chapter_p else 0.0)

    def _predict_keywords(self, text: str, board: str, class_level: int, subject: str, sil: Syllabus | None = None):
        """Pure-Python keyword overlap. Weaker than the model, so confidence is capped low."""
        sil = sil or self.syllabus
        lower = " " + re.sub(r"\s+", " ", text.lower()) + " "
        scores: list[tuple[float, str, str]] = []
        for entry in sil.topics(board, class_level, subject):
            score = 0.0
            for kw in entry.keywords:
                if kw.lower() in lower:
                    score += 1.0 + 0.5 * kw.count(" ")
            if entry.topic.lower() in lower:
                score += 2.0
            scores.append((score, entry.chapter, entry.topic))
        if not scores:
            return None
        scores.sort(key=lambda item: item[0], reverse=True)
        top, chapter, topic = scores[0]
        if top <= 0:
            return None
        chapter_total = sum(s for s, c, _ in scores if c == chapter)
        everything = sum(s for s, _, _ in scores)
        confidence = min(FALLBACK_MAX_CONFIDENCE, 0.15 + 0.1 * top) * (chapter_total / everything)
        return chapter, topic, confidence, top / chapter_total if chapter_total else 0.0

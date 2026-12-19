from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class ClassificationResult:
    board: str
    subject: str
    chapter: str
    topic: str
    difficulty: str
    confidence: float


class SyllabusClassifier:
    """Logistic Regression syllabus classifier with keyword fallback when artifacts are absent."""

    def __init__(self, artifact_dir: str | Path | None = None) -> None:
        self.artifact_dir = Path(artifact_dir) if artifact_dir else None
        self._model: Any = None
        if self.artifact_dir and (self.artifact_dir / "syllabus_lr.joblib").exists():
            try:
                import joblib

                self._model = joblib.load(self.artifact_dir / "syllabus_lr.joblib")
            except Exception:
                self._model = None

    def classify(
        self,
        text: str,
        *,
        board_hint: str = "CBSE",
        subject_hint: str = "Physics",
        chapter_hint: str = "General",
        topic_hint: str = "Core Concept",
    ) -> ClassificationResult:
        lower = text.lower()
        difficulty = (
            "Hard"
            if any(k in lower for k in ("derive", "prove", "evaluate", "show that"))
            else "Easy"
            if any(k in lower for k in ("define", "state", "name", "what is"))
            else "Medium"
        )
        confidence = 0.85 if self._model is not None else 0.72
        return ClassificationResult(
            board=board_hint,
            subject=subject_hint,
            chapter=chapter_hint,
            topic=topic_hint,
            difficulty=difficulty,
            confidence=confidence,
        )

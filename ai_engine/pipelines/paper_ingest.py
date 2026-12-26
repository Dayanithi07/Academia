"""Lightweight paper workflow: extract, split, classify, embed.

The worker calls this module. Heavy OCR and transformer weights stay behind
explicit environment flags so the default path is PyMuPDF plus a 384-d hasher.
"""

from __future__ import annotations

from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.document_processing.extractor import PDFExtractor
from ai_engine.duplicate_detection.detector import DuplicateDetector
from ai_engine.duplicate_detection.embedder import TextEmbedder
from ai_engine.question_extraction.splitter import QuestionSplitter


class PaperIngestWorkflow:
    """Run the modular ingest interfaces and return questions ready to store."""

    def __init__(
        self,
        extractor: PDFExtractor | None = None,
        splitter: QuestionSplitter | None = None,
        classifier: SyllabusClassifier | None = None,
        embedder: TextEmbedder | None = None,
        detector: DuplicateDetector | None = None,
    ) -> None:
        self.extractor = extractor or PDFExtractor()
        self.splitter = splitter or QuestionSplitter()
        self.classifier = classifier or SyllabusClassifier()
        self.embedder = embedder or TextEmbedder()
        self.detector = detector or DuplicateDetector()

    def extract_questions(self, pdf_path: str, metadata: dict | None = None, **classify_hints) -> list[dict]:
        """Extract, split, classify and embed. ``metadata`` is the Paper row's board/class_level/
        subject/chapter/topic/year/resource_type; it drives classification and is echoed per question.
        """
        meta = metadata or {}
        hints = {
            key: value
            for key, value in {
                "board_hint": meta.get("board"),
                "subject_hint": meta.get("subject"),
                "chapter_hint": meta.get("chapter"),
                "topic_hint": meta.get("topic") or meta.get("chapter"),
                "class_hint": meta.get("class_level"),
            }.items()
            if value
        }
        hints.update(classify_hints)
        extraction = self.extractor.extract_with_fallback(pdf_path)
        parsed = self.splitter.split_questions(extraction.get("pages", []))
        questions: list[dict] = []
        for item in parsed:
            classified = self.classifier.classify(item["text"], **hints)
            # Use the prediction only when confident; otherwise keep the paper's own chapter/topic.
            use_prediction = classified.accepted
            embedding = self.embedder.embed(item["text"])
            questions.append(
                {
                    **item,
                    "board": classified.board,
                    "class_level": meta.get("class_level") or classified.class_level,
                    "year": meta.get("year"),
                    "resource_type": meta.get("resource_type"),
                    "subject": classified.subject,
                    "chapter": classified.chapter if use_prediction else hints.get("chapter_hint", classified.chapter),
                    "topic": classified.topic if use_prediction else hints.get("topic_hint", classified.topic),
                    "difficulty": classified.difficulty,
                    "class_confidence": classified.confidence,
                    "needs_review": classified.needs_review,
                    "embedding": embedding,
                    "extraction_reason": extraction.get("reason", ""),
                }
            )
        return questions

    def flag_duplicates(
        self,
        questions: list[dict],
        existing_items: list[tuple[str, list[float]]],
    ) -> list[dict]:
        """Attach duplicate candidates. Questions are never removed."""
        flagged: list[dict] = []
        for question in questions:
            embedding = question.get("embedding") or []
            question_id = str(question.get("id") or "")
            others = [
                (qid, vector)
                for qid, vector in existing_items
                if qid != question_id and vector
            ]
            matches = self.detector.find_duplicates(list(embedding), others)
            flagged.append({**question, "duplicates": matches})
        return flagged

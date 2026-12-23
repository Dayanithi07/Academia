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

    def extract_questions(self, pdf_path: str, **classify_hints: str) -> list[dict]:
        extraction = self.extractor.extract_with_fallback(pdf_path)
        parsed = self.splitter.split_questions(extraction.get("pages", []))
        questions: list[dict] = []
        for item in parsed:
            classified = self.classifier.classify(item["text"], **classify_hints)
            embedding = self.embedder.embed(item["text"])
            questions.append(
                {
                    **item,
                    "board": classified.board,
                    "subject": classified.subject,
                    "chapter": classified.chapter,
                    "topic": classified.topic,
                    "difficulty": classified.difficulty,
                    "class_confidence": classified.confidence,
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

"""CBSE question separation using regex, with a lazy Gemini fallback."""

from __future__ import annotations

import json
import re
from typing import List, Optional

from ai_engine.llm.gemini_client import GEMINI_MODEL, generate_text

_QUESTION_START = re.compile(
    r"^(?:Q(?:uestion)?\s*)?(\d+)\s*[\.\)\]]\s*(.*)$",
    re.IGNORECASE,
)
_MARKS = re.compile(
    r"(?:\[|\()\s*(\d{1,2})\s*(?:marks?)?\s*(?:\]|\))|\b(\d{1,2})\s*marks?\b",
    re.IGNORECASE,
)
_SOURCE = re.compile(
    r"(?:CH|Chapter)\s+\d+[A-Za-z]?|Unit\s+\d+|Year\s+\d{4}",
    re.IGNORECASE,
)


class QuestionSplitter:
    """Split structured CBSE questions from extracted page text.

    Each parsed element includes number, text, marks, source_ref, and a
    confidence score from 0.0 to 1.0. Gemini is called only when regex
    confidence is below 0.7 and an API key is configured.
    """

    def __init__(
        self,
        use_llm_fallback: bool = True,
        model_name: str = GEMINI_MODEL,
    ) -> None:
        self.use_llm_fallback = use_llm_fallback
        self.model_name = model_name
        self._client: Optional[object] = None

    @property
    def client(self) -> object:
        if self._client is None:
            from google import genai

            self._client = genai.Client()
        return self._client

    def parse_question(self, raw_line: str) -> dict:
        """Parse one question block into number, text, marks, source_ref, confidence."""
        base = self._regex_parse(raw_line)
        if base["confidence"] < 0.7 and self.use_llm_fallback:
            base = self._llm_fallback(raw_line, base)
        return base

    def _regex_parse(self, line: str) -> dict:
        """Parse a CBSE question without treating every digit as a mark."""
        raw = " ".join(line.split())
        number = ""
        marks = ""
        source_ref = ""
        text = raw
        if not raw:
            return _result(number, text, marks, source_ref, 0.0)

        start = _QUESTION_START.match(raw)
        if start:
            number = start.group(1)
            text = start.group(2).strip()

        marks_match = _MARKS.search(text)
        if marks_match:
            marks = marks_match.group(1) or marks_match.group(2) or ""
            text = (text[: marks_match.start()] + text[marks_match.end() :]).strip(" -;,")

        source_match = _SOURCE.search(text)
        if source_match:
            source_ref = source_match.group(0)
            text = (text[: source_match.start()] + text[source_match.end() :]).strip(" -;,")

        if number and text and marks:
            confidence = 0.92
        elif number and text:
            confidence = 0.74
        elif text:
            confidence = 0.45
        else:
            confidence = 0.2
        return _result(number, text, marks, source_ref, confidence)

    def _llm_fallback(self, raw_line: str, regex_result: dict) -> dict:
        """Ask Gemini to repair a low-confidence parse. Regex wins if the call fails."""
        prompt = (
            "Parse this CBSE exam question into a JSON object with keys "
            "number (string), text (string), marks (string or empty), "
            "source_ref (string or empty), confidence (number from 0 to 1). "
            f"Question: {raw_line}"
        )
        raw = generate_text(prompt, model=self.model_name)
        if not raw:
            return regex_result
        try:
            parsed = json.loads(_json_object(raw))
        except (json.JSONDecodeError, TypeError):
            return regex_result
        confidence = parsed.get("confidence", regex_result["confidence"])
        try:
            confidence = float(confidence)
        except (TypeError, ValueError):
            confidence = regex_result["confidence"]
        confidence = min(max(confidence, 0.0), 1.0)
        return _result(
            str(parsed.get("number") or regex_result["number"]),
            str(parsed.get("text") or regex_result["text"]),
            str(parsed.get("marks") or regex_result["marks"]),
            str(parsed.get("source_ref") or regex_result["source_ref"]),
            max(regex_result["confidence"], confidence),
        )

    def split_questions(self, text_pages: List[str]) -> List[dict]:
        """Group numbered question blocks from extracted PDF pages."""
        blocks: list[tuple[str, int]] = []  # (text, 1-based page where the block starts)
        buffer: list[str] = []
        buffer_page = 1

        def flush() -> None:
            if buffer:
                blocks.append((" ".join(buffer), buffer_page))
                buffer.clear()

        for page_number, page_text in enumerate(text_pages, start=1):
            for line in page_text.splitlines():
                stripped = line.strip()
                if not stripped:
                    continue
                if _QUESTION_START.match(stripped) and buffer:
                    flush()
                if not buffer:
                    buffer_page = page_number
                buffer.append(stripped)
        flush()

        questions: List[dict] = []
        for block, page_number in blocks:
            if not (
                _QUESTION_START.match(block)
                or _MARKS.search(block)
                or "?" in block
            ):
                continue
            parsed = self.parse_question(block)
            if parsed["text"]:
                # In-memory only: there is no database column for the source page yet.
                parsed["source_page"] = page_number
                questions.append(parsed)
        return questions


def _result(number: str, text: str, marks: str, source_ref: str, confidence: float) -> dict:
    return {
        "number": number,
        "text": text.strip(),
        "marks": str(marks).strip(),
        "source_ref": source_ref.strip(),
        "confidence": confidence,
    }


def _json_object(raw: str) -> str:
    start = raw.find("{")
    end = raw.rfind("}")
    if start >= 0 and end > start:
        return raw[start : end + 1]
    return raw

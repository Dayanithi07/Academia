"""CBSE question separation using Regex with google-genai LLM fallback and confidence score."""

from __future__ import annotations

from typing import List, Optional, Tuple

import re

import google.genai as genai


class QuestionSplitter:
    """Split and parse structured CBSE exam questions from text.

    Supports separation of:
    - question number
    - question text
    - marks allocation
    - source reference (chapter, topic, year)

    Uses regex-based initial parsing, with a google-genai LLM fallback
    for ambiguous or malformed questions. Each parsed element includes
    a confidence score (0.0 - 1.0).
    """

    def __init__(self, use_llm_fallback: bool = True, model_name: str = "gemini-1.5-flash") -> None:
        self.use_llm_fallback = use_llm_fallback
        self.model_name = model_name
        self._client: Optional[genai.Client] = None

    @property
    def client(self) -> genai.Client:
        if self._client is None:
            self._client = genai.Client()
        return self._client

    def parse_question(self, raw_line: str) -> dict:
        """Parse a single CBSE question line into structured components.

        Args:
            raw_line: A raw question line from extracted PDF text.

        Returns:
            Dict with keys: number, text, marks, source_ref, confidence.
            All string fields may be empty if not detected.
            confidence is float in [0.0, 1.0].
        """
        base = self._regex_parse(raw_line)
        if base["confidence"] < 0.7 and self.use_llm_fallback:
            base = self._llm_fallback(raw_line, base)
        return base

    def _regex_parse(self, line: str) -> dict:
        """Initial regex-based parsing of a CBSE question line."""
        number: str = ""
        text: str = ""
        marks: str = ""
        source_ref: str = ""
        confidence: float = 0.0

        line = line.strip()
        if not line:
            return {"number": number, "text": text, "marks": marks,
                    "source_ref": source_ref, "confidence": confidence}

        # Extract question number (e.g., "1.", "2)", "1a", "1(i)")
        num_pattern = r"^(\s*\d+[\.)\s][\s]*)?"
        match = re.match(num_pattern, line)
        if match:
            num_str = match.group(1) or ""
            number = re.sub(r"[\.\s]\s*", "", num_str)
            line = line[match.end():]

        # Extract marks (e.g., "5", "10", "5/10")
        marks_pattern = r"(\d{1,3})(\/|\%| out of)?\s*(\d+)?"
        marks_match = re.search(marks_pattern, line)
        if marks_match:
            marks = marks_match.group(1) or ""
            line = line[:marks_match.start()] + line[marks_match.end():]

        # Extract source reference (chapter/topic markers)
        src_pattern = r"(CH|ch|Chapter)\s+\d+[A-Za-z]?|Unit\s+\d|Year\s+\d{4}"
        src_match = re.search(src_pattern, line, re.IGNORECASE)
        if src_match:
            source_ref = src_match.group(0)
            line = line[:src_match.start()] + line[src_match.end():]

        # Remaining line is the question text
        text = line.strip()

        # Compute confidence based on how many components were found
        found = sum(1 for x in [number, text, marks, source_ref] if x.strip())
        confidence = min(0.8 + (found * 0.05), 1.0) if found > 0 else 0.3

        return {"number": number, "text": text, "marks": marks,
                "source_ref": source_ref, "confidence": confidence}

    def _llm_fallback(self, raw_line: str, regex_result: dict) -> dict:
        """Use google-genai LLM to improve parsing of ambiguous questions."""
        try:
            prompt = (
                f"Parse this CBSE exam question line into JSON with fields: "
                f"number (str), text (str), marks (int or null), source_ref (str or null). "
                f"Give a confidence score 0.0-1.0. Question: '{raw_line}'\n"
                f"Regex result: {regex_result}"
            )
            response = self.client.models.generate_content(
                model=self.model_name,
                contents=prompt,
            )
            # Parse the response - assume JSON-like output
            import json
            parsed = json.loads(response.text)
            return {
                "number": parsed.get("number", regex_result["number"]),
                "text": parsed.get("text", regex_result["text"]),
                "marks": parsed.get("marks", regex_result["marks"]),
                "source_ref": parsed.get("source_ref", regex_result["source_ref"]),
                "confidence": max(regex_result["confidence"],
                                  parsed.get("confidence", regex_result["confidence"])),
            }
        except Exception:
            return regex_result

    def split_questions(self, text_pages: List[str]) -> List[dict]:
        """Split multiple question lines from extracted PDF text pages.

        Args:
            text_pages: List of page text strings from extract_text().

        Returns:
            List of parsed question dicts, each with number, text, marks,
            source_ref, and confidence.
        """
        questions: List[dict] = []
        for page_text in text_pages:
            lines = page_text.split("\n")
            for line in lines:
                line = line.strip()
                if not line:
                    continue
                q = self.parse_question(line)
                if q["text"]:
                    questions.append(q)
        return questions
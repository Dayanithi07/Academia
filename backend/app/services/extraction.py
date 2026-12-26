"""Turn an exam-paper PDF into draft questions: Gemini when available, else rules."""

import json
import logging
import re

from app.core.config import settings
from app.core.metrics import record_failure

log = logging.getLogger(__name__)

# Tried in turn when the configured model is missing, busy or out of quota.
FALLBACK_MODELS = ("gemini-3.5-flash", "gemini-2.5-flash-lite")

OPTION = re.compile(r"(?:^|\s)\(?([A-Da-d])[\).]\s+")
START = re.compile(r"^\s*(?:Q\.?\s*)?(\d{1,3})\s*[\).:]\s+(.*)")
ANSWER = re.compile(r"^\s*(?:Ans(?:wer)?|Correct(?: option)?)\s*[:\-]\s*\(?([A-Da-d])\b", re.I)
MARKS = re.compile(r"[\[\(]\s*(\d{1,2})\s*(?:marks?|m)?\s*[\]\)]\s*$|\b(\d{1,2})\s*marks?\s*$", re.I)


class ExtractionError(ValueError):
    """The file could not be read at all; the message is safe to show to the user."""


_FILETYPES = {"application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg"}


def read_pages(content: bytes, mime: str = "application/pdf") -> list[str]:
    """Page texts with per-page OCR for pages that have no text layer (see ai_engine extractor)."""
    from ai_engine.document_processing.extractor import PDFExtractor

    key = settings.GEMINI_API_KEY if len(settings.GEMINI_API_KEY) > 30 else None
    result = PDFExtractor(gemini_api_key=key).extract_document(content, _FILETYPES.get(mime, "pdf"))
    if result["empty_pages"] and len(result["empty_pages"]) == len(result["pages"]):
        record_failure("extraction_failure", "All pages empty or unreadable")
        raise ExtractionError(
            "No text could be read from this file. It looks scanned or image-only and no OCR "
            "engine is available; upload a digital PDF or ask your administrator to enable OCR."
        )
    return result["pages"]


def parse_with_rules(pages: list[str]) -> list[dict]:
    """Numbered questions, optional (a)-(d) options, "[2]"/"2 marks" and "Answer: b" lines."""
    blocks: list[list[str]] = []
    block_pages: list[int] = []
    for page_number, page in enumerate(pages, start=1):
        for line in page.splitlines():
            match = START.match(line)
            if match:
                blocks.append([match.group(2)])
                block_pages.append(page_number)
            elif blocks and line.strip():
                blocks[-1].append(line.strip())

    questions = []
    for lines, source_page in zip(blocks, block_pages):
        answer, body = None, []
        for line in lines:
            found = ANSWER.match(line)
            if found:
                answer = "abcd".index(found.group(1).lower())
            elif not re.match(r"^\s*section\b", line, re.I):
                body.append(line.strip())
        text = " ".join(body)
        marks = 1
        first_option = OPTION.search(text)
        head = text[: first_option.start()] if first_option else text
        found = MARKS.search(head)
        if found:
            marks = int(found.group(1) or found.group(2))
            text = text[: found.start()] + text[len(head):]
        parts = OPTION.split(text)
        stem, options = parts[0].strip(), []
        letters = [p.lower() for p in parts[1::2]]
        if letters[:2] == ["a", "b"]:
            options = [p.strip() for p in parts[2::2]][:4]
            tail = MARKS.search(options[-1])
            if tail:
                marks = int(tail.group(1) or tail.group(2))
                options[-1] = options[-1][: tail.start()].strip()
        else:
            stem = text.strip()
        if len(stem) >= 5:
            questions.append({
                "stem": stem, "options": options or None,
                "correct_option": answer if options else None, "marks": min(max(marks, 1), 20),
                "source_page": source_page,  # in-memory only: no column to persist it yet
            })
    return questions


def parse_with_gemini(content: bytes, mime: str = "application/pdf") -> list[dict]:
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=settings.GEMINI_API_KEY,
        http_options=types.HttpOptions(timeout=60_000),  # milliseconds
    )
    prompt = (
        "Extract every question from this exam paper. Return a JSON array of objects with: "
        "stem (string, without the question number or marks), options (array of option texts "
        "without letters, or null if not multiple choice), correct_option (0-based index only if "
        "the paper states the answer, else null), marks (integer 1-20), chapter (string), "
        "difficulty (Easy, Medium or Hard), page (1-based page number the question is on). Do not invent questions or answers."
    )
    models = list(dict.fromkeys([settings.GEMINI_MODEL, *FALLBACK_MODELS]))
    for model in models:
        try:
            response = client.models.generate_content(
                model=model,
                contents=[types.Part.from_bytes(data=content, mime_type=mime), prompt],
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            break
        except Exception as exc:
            if model == models[-1]:
                raise
            log.warning("Gemini model %s failed (%s); trying the next one", model, type(exc).__name__)
    questions = []
    for item in json.loads(response.text):
        stem = str(item.get("stem") or "").strip()
        if len(stem) < 5:
            continue
        options = [str(o) for o in item.get("options") or []][:4] or None
        answer = item.get("correct_option")
        questions.append({
            "stem": stem, "options": options,
            "correct_option": answer if options and isinstance(answer, int) and 0 <= answer < len(options) else None,
            "marks": min(max(int(item.get("marks") or 1), 1), 20),
            "chapter": str(item.get("chapter") or "")[:100] or None,
            "difficulty": item.get("difficulty") if item.get("difficulty") in ("Easy", "Medium", "Hard") else None,
            "source_page": item["page"] if isinstance(item.get("page"), int) and item["page"] > 0 else None,
        })
    return questions


def extract_questions(content: bytes, mime: str = "application/pdf") -> list[dict]:
    """Questions from a PDF or image. Raises ExtractionError when nothing can be read."""
    if len(settings.GEMINI_API_KEY) > 30:
        try:
            found = parse_with_gemini(content, mime)
            if found:
                return [{**q, "confidence": 0.9} for q in found]
        except Exception as exc:  # quota, network, bad key: fall back to rules
            log.warning("Gemini extraction failed (%s); using rule-based parser", type(exc).__name__)
            record_failure("extraction_failure", f"Gemini extraction failed ({type(exc).__name__})")
    questions = parse_with_rules(read_pages(content, mime))
    if not questions:
        record_failure("extraction_failure", "Rule parser returned no questions")
    return [{**q, "confidence": 0.7} for q in questions]

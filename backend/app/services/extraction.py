"""Turn an exam-paper PDF into draft questions: Gemini when available, else rules."""

import json
import logging
import re

from app.core.config import settings

log = logging.getLogger(__name__)

# Tried in turn when the configured model is missing, busy or out of quota.
FALLBACK_MODELS = ("gemini-3.5-flash", "gemini-2.5-flash-lite")

OPTION = re.compile(r"(?:^|\s)\(?([A-Da-d])[\).]\s+")
START = re.compile(r"^\s*(?:Q\.?\s*)?(\d{1,3})\s*[\).:]\s+(.*)")
ANSWER = re.compile(r"^\s*(?:Ans(?:wer)?|Correct(?: option)?)\s*[:\-]\s*\(?([A-Da-d])\b", re.I)
MARKS = re.compile(r"[\[\(]\s*(\d{1,2})\s*(?:marks?|m)?\s*[\]\)]\s*$|\b(\d{1,2})\s*marks?\s*$", re.I)


def pdf_pages(content: bytes) -> list[str]:
    import pymupdf

    with pymupdf.open(stream=content, filetype="pdf") as doc:
        return [page.get_text("text") for page in doc]


def parse_with_rules(pages: list[str]) -> list[dict]:
    """Numbered questions, optional (a)-(d) options, "[2]"/"2 marks" and "Answer: b" lines."""
    blocks: list[list[str]] = []
    for line in "\n".join(pages).splitlines():
        match = START.match(line)
        if match:
            blocks.append([match.group(2)])
        elif blocks and line.strip():
            blocks[-1].append(line.strip())

    questions = []
    for lines in blocks:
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
            })
    return questions


def parse_with_gemini(content: bytes) -> list[dict]:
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
        "difficulty (Easy, Medium or Hard). Do not invent questions or answers."
    )
    models = list(dict.fromkeys([settings.GEMINI_MODEL, *FALLBACK_MODELS]))
    for model in models:
        try:
            response = client.models.generate_content(
                model=model,
                contents=[types.Part.from_bytes(data=content, mime_type="application/pdf"), prompt],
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
        })
    return questions


def extract_questions(content: bytes) -> list[dict]:
    if len(settings.GEMINI_API_KEY) > 30:
        try:
            found = parse_with_gemini(content)
            if found:
                return [{**q, "confidence": 0.9} for q in found]
        except Exception as exc:  # quota, network, bad key: fall back to rules
            log.warning("Gemini extraction failed (%s); using rule-based parser", type(exc).__name__)
    return [{**q, "confidence": 0.7} for q in parse_with_rules(pdf_pages(content))]

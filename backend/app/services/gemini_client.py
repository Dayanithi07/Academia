"""One place for Gemini calls: tries each configured API key, and on each key each model in turn."""

import logging

from app.core.config import settings

log = logging.getLogger(__name__)

FALLBACK_MODELS = ("gemini-3.5-flash", "gemini-2.5-flash-lite")


def gemini_keys() -> list[str]:
    """Primary key first, then the optional backup key; blanks and placeholders are skipped."""
    keys = [settings.GEMINI_API_KEY, settings.GEMINI_API_KEY_FALLBACK]
    return list(dict.fromkeys(k for k in keys if len(k or "") > 30))


def gemini_available() -> bool:
    return bool(gemini_keys())


def generate_with_fallback(contents: list, *, timeout_ms: int = 60_000) -> str:
    """Return the JSON text of the first successful call across keys x models; raise the last error."""
    from google import genai
    from google.genai import types

    models = list(dict.fromkeys([settings.GEMINI_MODEL, *FALLBACK_MODELS]))
    last: Exception | None = None
    for key_no, key in enumerate(gemini_keys(), start=1):
        client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=timeout_ms))
        for model in models:
            try:
                return client.models.generate_content(
                    model=model,
                    contents=contents,
                    config=types.GenerateContentConfig(response_mime_type="application/json"),
                ).text
            except Exception as exc:
                last = exc
                log.warning("Gemini key #%d model %s failed (%s)", key_no, model, type(exc).__name__)
    raise last or RuntimeError("Gemini is not configured")

"""Lazy Gemini client. Imports and network calls happen only when a key is set."""

from __future__ import annotations

import os

GEMINI_MODEL = "gemini-2.5-flash"


def gemini_api_key() -> str:
    return os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""


def gemini_available() -> bool:
    return bool(gemini_api_key())


def generate_text(prompt: str, model: str = GEMINI_MODEL) -> str | None:
    """Return model text, or None when the SDK, key, or request is unavailable."""
    key = gemini_api_key()
    if not key:
        return None
    try:
        from google import genai

        client = genai.Client(api_key=key)
        response = client.models.generate_content(model=model, contents=prompt)
        text = getattr(response, "text", None)
        return text.strip() if isinstance(text, str) and text.strip() else None
    except Exception:
        return None

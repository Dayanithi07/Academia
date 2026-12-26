"""Import the backend's rule-based extractor without installing the backend as a package."""

from __future__ import annotations

import sys
from pathlib import Path

_BACKEND = str(Path(__file__).resolve().parents[2] / "backend")


def _ensure_path() -> None:
    if _BACKEND not in sys.path:
        sys.path.insert(0, _BACKEND)


def parse_with_rules(pages: list[str]) -> list[dict]:
    _ensure_path()
    from app.services.extraction import parse_with_rules as fn

    return fn(pages)


def pdf_pages(content: bytes) -> list[str]:
    _ensure_path()
    from app.services.extraction import pdf_pages as fn

    return fn(content)

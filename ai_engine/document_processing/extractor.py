"""PDF/image text extraction using PyMuPDF with per-page OCR fallback.

Every page is judged on its own: a page whose digital text is shorter than
``_MIN_PAGE_CHARS`` is OCR'd alone, digital pages are kept as they are. OCR engines, in order:
PaddleOCR (only when ``ACADEMIA_ENABLE_PADDLEOCR=1``), pytesseract (when the package and the
tesseract binary exist), then Gemini transcription (when a key is configured). If nothing can
read a page it stays empty and is recorded in ``empty_pages``. All engines are imported lazily
and failures never raise.
"""

from __future__ import annotations

import io
import os
import time
from typing import List

_MIN_PAGE_CHARS = 40
_OCR_DPI = 150
_GEMINI_DPI = 100


class PDFExtractor:
    """Extract text and page metadata from PDFs (and single images) with per-page OCR."""

    def __init__(self, enable_ocr_fallback: bool = True, gemini_api_key: str | None = None) -> None:
        self.enable_ocr_fallback = enable_ocr_fallback
        # The API passes its own settings key; the worker falls back to the environment.
        self.gemini_api_key = gemini_api_key

    def extract_text(self, pdf_path: str) -> List[str]:
        """Raw digital text of each page."""
        import pymupdf

        doc = pymupdf.open(pdf_path)
        try:
            return [(page.get_text("text") or "") for page in doc]
        finally:
            doc.close()

    def extract_metadata(self, pdf_path: str) -> List[dict]:
        import pymupdf

        doc = pymupdf.open(pdf_path)
        try:
            return _metadata(doc)
        finally:
            doc.close()

    def extract_with_fallback(self, pdf_path: str) -> dict:
        """Extract a file; see ``extract_document`` for the result shape."""
        import pymupdf

        doc = pymupdf.open(pdf_path)
        try:
            return self._extract(doc)
        finally:
            doc.close()

    def extract_document(self, content: bytes, filetype: str = "pdf") -> dict:
        """Extract in-memory bytes (``filetype`` is a PyMuPDF type: pdf, png, jpg).

        Returns pages (List[str]), metadata, methods (per page: digital/ocr/gemini/empty),
        empty_pages (indices nothing could read), has_ocr_fallback and reason.
        """
        import pymupdf

        doc = pymupdf.open(stream=content, filetype=filetype)
        try:
            return self._extract(doc)
        finally:
            doc.close()

    def _extract(self, doc) -> dict:
        pages: List[str] = []
        methods: List[str] = []
        for page in doc:
            text = page.get_text("text") or ""
            method = "digital"
            if self.enable_ocr_fallback and len(text.strip()) < _MIN_PAGE_CHARS:
                text, method = self._ocr_page(page, text)
            pages.append(text)
            methods.append(method)
            # Release the Python GIL briefly between pages so concurrent API requests stay responsive.
            time.sleep(0.005)
        empty = [i for i, p in enumerate(pages) if not p.strip()]
        used = sorted({m for m in methods if m in ("ocr", "gemini")})
        reason = "digital extraction" if not used else "per-page fallback: " + ", ".join(used)
        if empty and len(empty) == len(pages):
            reason = "no digital text found - OCR fallback needed"
        return {
            "pages": pages,
            "metadata": _metadata(doc),
            "methods": methods,
            "empty_pages": empty,
            "has_ocr_fallback": bool(used) or bool(empty),
            "reason": reason,
        }

    def _ocr_page(self, page, digital_text: str) -> tuple[str, str]:
        """OCR one page. Returns (text, method); keeps the sparse digital text if nothing reads."""
        png = _render(page, _OCR_DPI)
        if png:
            text = _local_ocr(png)
            if text and text.strip():
                return text, "ocr"
        gemini_png = _render(page, _GEMINI_DPI)
        if gemini_png:
            text = _gemini_ocr(gemini_png, self.gemini_api_key)
            if text and text.strip():
                return text, "gemini"
        return digital_text, "empty" if not digital_text.strip() else "digital"


def _metadata(doc) -> List[dict]:
    return [
        {"page_index": i, "width": page.rect.width, "height": page.rect.height, "rotation": page.rotation}
        for i, page in enumerate(doc)
    ]


def _render(page: object, dpi: int) -> bytes | None:
    try:
        return page.get_pixmap(dpi=dpi).tobytes("png")  # type: ignore[attr-defined]
    except Exception:
        return None


def _local_ocr(png: bytes) -> str | None:
    """Run one local engine on a page image. Never imports torch up front."""
    if os.getenv("ACADEMIA_ENABLE_PADDLEOCR") == "1":
        text = _paddle_ocr(png)
        if text:
            return text
    return _tesseract_ocr(png)


def _tesseract_ocr(png: bytes) -> str | None:
    try:
        import pytesseract
        from PIL import Image

        pytesseract.get_tesseract_version()  # raises when the binary is missing
        return pytesseract.image_to_string(Image.open(io.BytesIO(png)))
    except Exception:
        return None


def _gemini_ocr(png: bytes, api_key: str | None = None) -> str | None:
    try:
        from google import genai

        from ai_engine.llm.gemini_client import GEMINI_MODEL, gemini_api_key

        key = api_key or gemini_api_key()
        if not key:
            return None
        client = genai.Client(api_key=key)
        prompt = (
            "Transcribe this exam page into plain text. Keep question numbers and marks. "
            "Do not add commentary."
        )
        part = genai.types.Part.from_bytes(data=png, mime_type="image/png")
        for model in dict.fromkeys((GEMINI_MODEL, "gemini-2.5-flash-lite")):
            try:
                response = client.models.generate_content(model=model, contents=[prompt, part])
                text = getattr(response, "text", None)
                if isinstance(text, str) and text.strip():
                    return text
            except Exception:
                continue
        return None
    except Exception:
        return None


def _paddle_ocr(png: bytes) -> str | None:
    try:
        import tempfile

        from paddleocr import PaddleOCR
    except Exception:
        return None
    try:
        engine = PaddleOCR(use_angle_cls=False, lang="en", show_log=False)
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as handle:
            handle.write(png)
            image_path = handle.name
        try:
            result = engine.ocr(image_path, cls=False)
        finally:
            try:
                os.unlink(image_path)
            except OSError:
                pass
        lines: list[str] = []
        for block in result or []:
            for item in block or []:
                if len(item) >= 2 and item[1]:
                    lines.append(str(item[1][0]))
        return "\n".join(lines)
    except Exception:
        return None

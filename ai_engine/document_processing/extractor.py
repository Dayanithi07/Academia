"""PDF text extraction using PyMuPDF, with optional OCR and Gemini fallback.

Lightweight mode stays inside a 512 MB budget: PaddleOCR and Tesseract are
imported only when explicitly enabled or already installed, one page at a time.
"""

from __future__ import annotations

import os
from typing import List

_MIN_PAGE_CHARS = 40


class PDFExtractor:
    """Extract text and page metadata from digital PDFs using PyMuPDF.

    Provides a clean interface for:
    - Extracting raw text per page
    - Extracting structured page metadata (size, rotation, etc.)
    - Falling back to OCR-scanned PDF handling via a pluggable interface

    The OCR fallback is pluggable. PaddleOCR loads only when
    ``ACADEMIA_ENABLE_PADDLEOCR=1``. Otherwise a missing digital text layer
    is transcribed with ``gemini-2.5-flash`` when an API key is configured.
    """

    def __init__(self, enable_ocr_fallback: bool = True) -> None:
        self.enable_ocr_fallback = enable_ocr_fallback

    def extract_text(self, pdf_path: str) -> List[str]:
        """Extract raw text from each page of a digital PDF."""
        import pymupdf

        doc = pymupdf.open(pdf_path)
        try:
            pages_text: List[str] = []
            for page_num in range(doc.page_count):
                text = doc[page_num].get_text("text")
                pages_text.append(text if text else "")
            return pages_text
        finally:
            doc.close()

    def extract_metadata(self, pdf_path: str) -> List[dict]:
        """Extract per-page metadata (size, rotation, index) from a digital PDF."""
        import pymupdf

        doc = pymupdf.open(pdf_path)
        try:
            metadata: List[dict] = []
            for page_num in range(doc.page_count):
                page = doc[page_num]
                metadata.append(
                    {
                        "page_index": page_num,
                        "width": page.rect.width,
                        "height": page.rect.height,
                        "rotation": page.rotation,
                    }
                )
            return metadata
        finally:
            doc.close()

    def extract_with_fallback(self, pdf_path: str) -> dict:
        """Extract text, filling sparse pages via optional OCR then Gemini.

        Returns:
            Dict with keys: pages (List[str]), metadata (List[dict]),
            has_ocr_fallback (bool), reason (str).
        """
        pages = self.extract_text(pdf_path)
        metadata = self.extract_metadata(pdf_path)
        if not self.enable_ocr_fallback or _has_enough_text(pages):
            return {
                "pages": pages,
                "metadata": metadata,
                "has_ocr_fallback": False,
                "reason": "digital extraction",
            }

        ocr_pages = self._optional_local_ocr(pdf_path, pages)
        if _has_enough_text(ocr_pages):
            return {
                "pages": ocr_pages,
                "metadata": metadata,
                "has_ocr_fallback": True,
                "reason": "local ocr",
            }

        gemini_pages = self._gemini_transcribe(pdf_path, pages)
        if _has_enough_text(gemini_pages):
            return {
                "pages": gemini_pages,
                "metadata": metadata,
                "has_ocr_fallback": True,
                "reason": "gemini-2.5-flash",
            }

        return {
            "pages": pages,
            "metadata": metadata,
            "has_ocr_fallback": True,
            "reason": "no digital text found - OCR fallback needed",
        }

    def _optional_local_ocr(self, pdf_path: str, pages: List[str]) -> List[str]:
        """OCR sparse pages with PaddleOCR or Tesseract when those packages exist."""
        filled = list(pages)
        try:
            import pymupdf
        except Exception:
            return filled

        doc = pymupdf.open(pdf_path)
        try:
            for index, page in enumerate(doc):
                if len(filled[index].strip()) >= _MIN_PAGE_CHARS:
                    continue
                text = _ocr_pixmap(page)
                if text and text.strip():
                    filled[index] = text
        finally:
            doc.close()
        return filled

    def _gemini_transcribe(self, pdf_path: str, pages: List[str]) -> List[str]:
        from ai_engine.llm.gemini_client import GEMINI_MODEL, gemini_available

        if not gemini_available():
            return pages
        try:
            import pymupdf
            from google import genai

            from ai_engine.llm.gemini_client import gemini_api_key
        except Exception:
            return pages

        client = genai.Client(api_key=gemini_api_key())
        filled = list(pages)
        doc = pymupdf.open(pdf_path)
        try:
            for index, page in enumerate(doc):
                if len(filled[index].strip()) >= _MIN_PAGE_CHARS:
                    continue
                png = page.get_pixmap(dpi=72).tobytes("png")
                try:
                    response = client.models.generate_content(
                        model=GEMINI_MODEL,
                        contents=[
                            "Transcribe this exam page into plain text. "
                            "Keep question numbers and marks. Do not add commentary.",
                            genai.types.Part.from_bytes(data=png, mime_type="image/png"),
                        ],
                    )
                except Exception:
                    continue
                text = getattr(response, "text", None)
                if isinstance(text, str) and text.strip():
                    filled[index] = text
        finally:
            doc.close()
        return filled


def _has_enough_text(pages: List[str]) -> bool:
    return any(len(page.strip()) >= _MIN_PAGE_CHARS for page in pages)


def _ocr_pixmap(page: object) -> str | None:
    """Run one local OCR engine on a single page. Never imports torch up front."""
    try:
        png = page.get_pixmap(dpi=72).tobytes("png")  # type: ignore[attr-defined]
    except Exception:
        return None

    if os.getenv("ACADEMIA_ENABLE_PADDLEOCR") == "1":
        text = _paddle_ocr(png)
        if text:
            return text
    return _tesseract_ocr(png)


def _tesseract_ocr(png: bytes) -> str | None:
    try:
        import io

        import pytesseract
        from PIL import Image
    except Exception:
        return None
    try:
        return pytesseract.image_to_string(Image.open(io.BytesIO(png)))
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
        result = engine.ocr(image_path, cls=False)
        lines: list[str] = []
        for block in result or []:
            for item in block or []:
                if len(item) >= 2 and item[1]:
                    lines.append(str(item[1][0]))
        return "\n".join(lines)
    except Exception:
        return None

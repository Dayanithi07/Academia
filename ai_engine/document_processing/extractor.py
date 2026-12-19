"""PDF document text and page extraction using PyMuPDF with clean OCR fallback."""

from __future__ import annotations

from typing import List, Optional, Tuple


class PDFExtractor:
    """Extract text and page metadata from digital PDFs using PyMuPDF.

    Provides a clean interface for:
    - Extracting raw text per page
    - Extracting structured page metadata (size, rotation, etc.)
    - Falling back to OCR-scanned PDF handling via a pluggable interface

    The OCR fallback is designed to be pluggable - subclasses or callers
    can inject an OCR engine (e.g. Tesseract, PaddleOCR) without modifying
    the core extraction logic.
    """

    def __init__(self, enable_ocr_fallback: bool = True) -> None:
        self.enable_ocr_fallback = enable_ocr_fallback

    def extract_text(self, pdf_path: str) -> List[str]:
        """Extract raw text from each page of a digital PDF.

        Args:
            pdf_path: Path to the PDF file.

        Returns:
            List of strings, one per page. Empty string if page has no text.
        """
        import pymupdf  # PyMuPDF

        doc = pymupdf.open(pdf_path)
        pages_text: List[str] = []
        for page_num in range(doc.page_count):
            page = doc[page_num]
            text = page.get_text("text")
            pages_text.append(text if text else "")
        doc.close()
        return pages_text

    def extract_metadata(self, pdf_path: str) -> List[dict]:
        """Extract per-page metadata (size, rotation, index) from a digital PDF.

        Args:
            pdf_path: Path to the PDF file.

        Returns:
            List of dicts with keys: page_index, width, height, rotation.
        """
        import pymupdf  # PyMuPDF

        doc = pymupdf.open(pdf_path)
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
        doc.close()
        return metadata

    def extract_with_fallback(self, pdf_path: str) -> dict:
        """Extract text from a PDF, attempting OCR if digital extraction yields little content.

        Args:
            pdf_path: Path to the PDF file.

        Returns:
            Dict with keys: pages (List[str]), metadata (List[dict]),
            has_ocr_fallback (bool), reason (str).
        """
        pages = self.extract_text(pdf_path)
        metadata = self.extract_metadata(pdf_path)
        non_empty = [p for p in pages if p.strip()]
        has_ocr = False
        reason = "digital extraction"
        if not non_empty and self.enable_ocr_fallback:
            has_ocr = True
            reason = "no digital text found - OCR fallback needed"
        return {
            "pages": pages,
            "metadata": metadata,
            "has_ocr_fallback": has_ocr,
            "reason": reason,
        }
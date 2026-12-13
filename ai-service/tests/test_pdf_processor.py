"""Tests for PDF validation, text extraction, and page-level OCR fallback."""

import io
import fitz
from PIL import Image, ImageDraw
import pytest

from app.services.chunker import chunk_pages
from app.services.pdf_processor import (
    OCROptions,
    OCRUnavailableError,
    PDFValidationError,
    ScannedPDFError,
    clean_extracted_text,
    extract_pdf_pages,
)
from tests.conftest import make_pdf_bytes


def make_image_only_pdf(page_count: int = 1) -> bytes:
    """Create a real image-only PDF with zero embedded text streams."""
    doc = fitz.open()
    for idx in range(page_count):
        img = Image.new("L", (400, 120), color=255)
        draw = ImageDraw.Draw(img)
        draw.text((20, 40), f"Handout Page {idx + 1}: Research Methods Notes", fill=0)
        buf = io.BytesIO()
        img.save(buf, format="PNG")

        page = doc.new_page(width=400, height=120)
        page.insert_image(page.rect, stream=buf.getvalue())
    try:
        return doc.tobytes()
    finally:
        doc.close()


def test_extracts_multipage_pdf_with_page_numbers():
    pdf_bytes = make_pdf_bytes(
        [
            "Page one financial summary and metrics.",
            "Page two engineering architecture overview.",
        ]
    )
    ocr_calls = 0

    def fail_if_called(_png: bytes) -> str:
        nonlocal ocr_calls
        ocr_calls += 1
        return "should not be called"

    result = extract_pdf_pages(pdf_bytes, ocr_func=fail_if_called)
    assert result.page_count == 2
    assert result.text_page_count == 2
    assert result.ocr_page_count == 0
    assert ocr_calls == 0
    assert len(result.pages) == 2
    assert result.pages[0].page_number == 1
    assert "financial summary" in result.pages[0].text
    assert result.pages[1].page_number == 2
    assert "engineering architecture" in result.pages[1].text


def test_extracts_20_page_image_only_pdf_with_ocr_and_preserves_page_numbers():
    pdf_bytes = make_image_only_pdf(page_count=20)
    page_counter = 0

    def fake_ocr(png_bytes: bytes) -> str:
        nonlocal page_counter
        page_counter += 1
        assert png_bytes.startswith(b"\x89PNG")
        return f"Scanned Handout Page {page_counter}: Qualitative vs quantitative research design."

    result = extract_pdf_pages(
        pdf_bytes,
        ocr_options=OCROptions(enabled=True, dpi=150, max_pages=30),
        ocr_func=fake_ocr,
    )

    assert result.page_count == 20
    assert result.text_page_count == 0
    assert result.ocr_page_count == 20
    assert [p.page_number for p in result.pages] == list(range(1, 21))
    assert all(p.used_ocr for p in result.pages)

    chunks = chunk_pages(result.pages, chunk_size=120, chunk_overlap=20)
    assert len(chunks) == 20
    assert [c.page_number for c in chunks] == list(range(1, 21))


def test_mixed_text_and_scanned_pdf_runs_ocr_only_on_scanned_pages():
    doc = fitz.open()
    text_page = doc.new_page()
    text_page.insert_text((72, 72), "Page one already has plenty of extractable text.")

    img = Image.new("L", (300, 100), color=255)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    img_page = doc.new_page(width=300, height=100)
    img_page.insert_image(img_page.rect, stream=buf.getvalue())

    pdf_bytes = doc.tobytes()
    doc.close()

    ocr_calls = 0

    def fake_ocr(_png: bytes) -> str:
        nonlocal ocr_calls
        ocr_calls += 1
        return "OCR extracted text from scanned diagram on page two."

    result = extract_pdf_pages(pdf_bytes, ocr_func=fake_ocr)
    assert ocr_calls == 1
    assert result.text_page_count == 1
    assert result.ocr_page_count == 1
    assert result.pages[0].used_ocr is False
    assert result.pages[1].used_ocr is True
    assert result.pages[1].page_number == 2


def test_handles_partial_ocr_page_error_gracefully():
    pdf_bytes = make_image_only_pdf(page_count=3)
    calls = 0

    def flaky_ocr(_png: bytes) -> str:
        nonlocal calls
        calls += 1
        if calls == 2:
            raise RuntimeError("Transient OCR page timeout")
        return f"Valid OCR content for call {calls}."

    result = extract_pdf_pages(pdf_bytes, ocr_func=flaky_ocr)
    assert result.page_count == 3
    assert result.ocr_page_count == 2
    assert [p.page_number for p in result.pages] == [1, 3]


def test_raises_ocr_unavailable_when_tesseract_missing(monkeypatch):
    monkeypatch.setattr("app.services.pdf_processor.resolve_tesseract_cmd", lambda _cfg="": None)
    blank_pages_pdf = make_pdf_bytes(["", "   "])
    with pytest.raises(OCRUnavailableError, match="Tesseract OCR is not installed"):
        extract_pdf_pages(blank_pages_pdf)


def test_mixed_pdf_succeeds_without_tesseract_when_text_pages_exist(monkeypatch):
    monkeypatch.setattr("app.services.pdf_processor.resolve_tesseract_cmd", lambda _cfg="": None)
    mixed_pdf = make_pdf_bytes(["", "Page two has sufficient embedded text for extraction."])
    result = extract_pdf_pages(mixed_pdf)
    assert result.page_count == 2
    assert result.text_page_count == 1
    assert result.ocr_page_count == 0
    assert result.pages[0].page_number == 2


def test_rejects_blank_pdf_even_after_ocr():
    blank_pages_pdf = make_pdf_bytes(["", "   "])
    with pytest.raises(ScannedPDFError, match="even after OCR"):
        extract_pdf_pages(blank_pages_pdf, ocr_func=lambda _png: "   ")


def test_rejects_empty_file():
    with pytest.raises(PDFValidationError, match="empty"):
        extract_pdf_pages(b"")


def test_rejects_non_pdf_signature():
    with pytest.raises(PDFValidationError, match="signature"):
        extract_pdf_pages(b"Not a real PDF file content")


def test_rejects_corrupt_pdf_with_pdf_header():
    with pytest.raises(PDFValidationError, match="valid or readable"):
        extract_pdf_pages(b"%PDF-1.7\ncorrupted-binary-body")


def test_rejects_password_protected_pdf():
    encrypted_bytes = make_pdf_bytes(["Secret report text"], password="secret123")
    with pytest.raises(PDFValidationError, match="password-protected"):
        extract_pdf_pages(encrypted_bytes)


def test_clean_extracted_text_normalizes_whitespace():
    raw = "Hello   world\r\n\r\n\r\nSecond   paragraph\tline  "
    assert clean_extracted_text(raw) == "Hello world\n\nSecond paragraph line"

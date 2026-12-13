
"""PDF validation, text extraction, and optimized Tesseract OCR fallback."""

from dataclasses import dataclass
import io
import logging
import os
from pathlib import Path
import re
import shutil
from typing import Callable

import fitz
from PIL import Image
import pytesseract

logger = logging.getLogger(__name__)

MIN_EXTRACTABLE_CHARS = 20


class PDFValidationError(Exception):
    """Raised when a PDF is invalid or protected."""


class ScannedPDFError(PDFValidationError):
    """Raised when OCR cannot extract readable text."""


class OCRUnavailableError(PDFValidationError):
    """Raised when Tesseract is unavailable."""


@dataclass(frozen=True)
class OCROptions:
    enabled: bool = True
    dpi: int = 120
    language: str = "eng"
    page_timeout_seconds: int = 60
    max_pages: int = 60
    tesseract_cmd: str = ""


@dataclass(frozen=True)
class ExtractedPage:
    page_number: int
    text: str
    used_ocr: bool = False


@dataclass(frozen=True)
class ExtractedPDF:
    page_count: int
    pages: list[ExtractedPage]
    text_page_count: int = 0
    ocr_page_count: int = 0


def clean_extracted_text(raw_text: str) -> str:
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [
        re.sub(r"[ \t]+", " ", line).strip()
        for line in text.split("\n")
    ]
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def resolve_tesseract_cmd(configured_path: str = "") -> str | None:
    candidates = [
        configured_path.strip(),
        os.environ.get("TESSERACT_CMD", "").strip(),
        shutil.which("tesseract") or "",
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        str(
            Path(os.environ.get("LOCALAPPDATA", ""))
            / "Programs"
            / "Tesseract-OCR"
            / "tesseract.exe"
        ),
    ]

    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate

    return None


def _run_tesseract_ocr(
    png_bytes: bytes,
    tesseract_cmd: str,
    language: str,
    timeout_seconds: int,
) -> str:
    pytesseract.pytesseract.tesseract_cmd = tesseract_cmd

    # Limit CPU threads on small Render instances.
    os.environ["OMP_THREAD_LIMIT"] = "1"

    with Image.open(io.BytesIO(png_bytes)) as img:
        img = img.convert("L")

        return pytesseract.image_to_string(
            img,
            lang=language,
            config="--oem 1 --psm 6",
            timeout=timeout_seconds,
        )


def _count_non_whitespace(text: str) -> int:
    return sum(1 for ch in text if not ch.isspace())


def extract_pdf_pages(
    pdf_bytes: bytes,
    ocr_options: OCROptions | None = None,
    ocr_func: Callable[[bytes], str] | None = None,
) -> ExtractedPDF:

    if not pdf_bytes:
        raise PDFValidationError("The uploaded file is empty.")

    if not pdf_bytes.lstrip()[:5].startswith(b"%PDF-"):
        raise PDFValidationError("The uploaded file does not have a valid PDF signature.")

    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise PDFValidationError(
            "The uploaded file is not a valid or readable PDF."
        ) from exc

    options = ocr_options or OCROptions()
    resolved_tesseract = None

    try:
        if doc.needs_pass or doc.is_encrypted:
            raise PDFValidationError(
                "This PDF is password-protected. Please remove the password before uploading."
            )

        page_count = doc.page_count

        if page_count == 0:
            raise PDFValidationError("This PDF contains no pages.")

        pages = []
        total_chars = 0
        text_pages = 0
        ocr_pages = 0
        ocr_attempts = 0
        ocr_needed_but_unavailable = False

        for idx in range(page_count):
            page = doc.load_page(idx)

            raw_text = page.get_text("text") or ""
            cleaned = clean_extracted_text(raw_text)
            non_ws = _count_non_whitespace(cleaned)

            if non_ws >= MIN_EXTRACTABLE_CHARS:
                total_chars += non_ws
                text_pages += 1

                pages.append(
                    ExtractedPage(
                        page_number=idx + 1,
                        text=cleaned,
                        used_ocr=False,
                    )
                )
                continue

            if not options.enabled:
                if cleaned:
                    total_chars += non_ws
                    pages.append(
                        ExtractedPage(idx + 1, cleaned, False)
                    )
                continue

            if ocr_func is None and resolved_tesseract is None:
                resolved_tesseract = resolve_tesseract_cmd(
                    options.tesseract_cmd
                )

                if not resolved_tesseract:
                    ocr_needed_but_unavailable = True

                    if cleaned:
                        total_chars += non_ws
                        text_pages += 1
                        pages.append(
                            ExtractedPage(idx + 1, cleaned, False)
                        )
                    continue

            if ocr_attempts >= options.max_pages:
                logger.warning(
                    "Reached OCR_MAX_PAGES (%d).",
                    options.max_pages,
                )
                break

            ocr_attempts += 1

            try:
                # Lower DPI reduces CPU and memory usage.
                pix = page.get_pixmap(
                    dpi=options.dpi,
                    colorspace=fitz.csGRAY,
                    alpha=False,
                )

                png_bytes = pix.tobytes("png")
                del pix

                if ocr_func is not None:
                    ocr_raw = ocr_func(png_bytes)
                else:
                    ocr_raw = _run_tesseract_ocr(
                        png_bytes=png_bytes,
                        tesseract_cmd=resolved_tesseract,
                        language=options.language,
                        timeout_seconds=options.page_timeout_seconds,
                    )

                ocr_cleaned = clean_extracted_text(
                    ocr_raw or ""
                )

            except Exception as exc:
                logger.warning(
                    "OCR failed on page %d: %s",
                    idx + 1,
                    exc,
                )
                ocr_cleaned = ""

            ocr_non_ws = _count_non_whitespace(
                ocr_cleaned
            )

            if ocr_non_ws > non_ws and ocr_cleaned:
                total_chars += ocr_non_ws
                ocr_pages += 1

                pages.append(
                    ExtractedPage(
                        page_number=idx + 1,
                        text=ocr_cleaned,
                        used_ocr=True,
                    )
                )

            elif cleaned:
                total_chars += non_ws
                text_pages += 1

                pages.append(
                    ExtractedPage(
                        page_number=idx + 1,
                        text=cleaned,
                        used_ocr=False,
                    )
                )

        if total_chars < MIN_EXTRACTABLE_CHARS:
            if ocr_needed_but_unavailable:
                raise OCRUnavailableError(
                    "Tesseract OCR is not installed on the server."
                )

            raise ScannedPDFError(
                "No readable text was found in this PDF, even after OCR."
            )

        return ExtractedPDF(
            page_count=page_count,
            pages=pages,
            text_page_count=text_pages,
            ocr_page_count=ocr_pages,
        )

    finally:
        doc.close()

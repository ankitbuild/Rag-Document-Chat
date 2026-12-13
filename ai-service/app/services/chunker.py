"""Word-boundary aware overlapping text chunker preserving page metadata."""

from dataclasses import dataclass
from app.services.pdf_processor import ExtractedPage


@dataclass(frozen=True)
class TextChunk:
    page_number: int
    chunk_index: int
    text: str


def _find_split_index(text: str, start: int, max_end: int) -> int:
    """Choose a clean boundary at or before max_end without splitting words."""
    if max_end >= len(text):
        return len(text)

    window = text[start:max_end]
    min_acceptable = max(len(window) // 2, 1)

    for separator in ("\n\n", "\n", ". ", "? ", "! ", "; ", ", ", " "):
        pos = window.rfind(separator)
        if pos >= min_acceptable:
            # Keep punctuation attached to the ending chunk; step past whitespace.
            if separator.strip():
                return start + pos + len(separator.rstrip())
            return start + pos

    # If a single unbroken token spans the window, extend to the next whitespace if short,
    # otherwise split at max_end as a last resort to guarantee forward progress.
    if not text[max_end].isspace():
        prev_space = window.rfind(" ")
        if prev_space > 0:
            return start + prev_space
    return max_end


def _advance_overlap_start(text: str, end: int, overlap: int, prev_start: int) -> int:
    """Compute the next chunk start aligned to a word boundary."""
    if overlap <= 0:
        return end

    target = max(end - overlap, prev_start + 1)
    if target >= end:
        return end

    # Move forward to the beginning of the next word so we do not start mid-word.
    while target < end and target > 0 and not text[target - 1].isspace():
        target += 1

    while target < end and text[target].isspace():
        target += 1

    return target if target < end else end


def chunk_pages(
    pages: list[ExtractedPage],
    chunk_size: int = 1000,
    chunk_overlap: int = 200,
) -> list[TextChunk]:
    """Split extracted pages into overlapping chunks while preserving page numbers."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be greater than 0.")
    if chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be >= 0 and less than chunk_size.")

    chunks: list[TextChunk] = []
    chunk_index = 0

    for page in pages:
        text = page.text.strip()
        if not text:
            continue

        start = 0
        text_len = len(text)

        while start < text_len:
            max_end = min(start + chunk_size, text_len)
            end = _find_split_index(text, start, max_end)

            chunk_text = text[start:end].strip()
            if chunk_text:
                chunks.append(
                    TextChunk(
                        page_number=page.page_number,
                        chunk_index=chunk_index,
                        text=chunk_text,
                    )
                )
                chunk_index += 1

            if end >= text_len:
                break

            next_start = _advance_overlap_start(text, end, chunk_overlap, start)
            if next_start <= start:
                next_start = end
            start = next_start

    return chunks

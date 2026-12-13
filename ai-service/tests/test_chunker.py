"""Tests for word-boundary overlapping text chunking."""

import pytest
from app.services.chunker import chunk_pages
from app.services.pdf_processor import ExtractedPage


def test_chunker_preserves_page_numbers_and_word_boundaries():
    words = [f"word{i}" for i in range(60)]
    long_text = " ".join(words)
    pages = [
        ExtractedPage(page_number=1, text=long_text),
        ExtractedPage(page_number=3, text="Short third page content."),
    ]

    chunks = chunk_pages(pages, chunk_size=100, chunk_overlap=25)
    assert len(chunks) > 2

    # Sequential indices
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))

    # Page numbers preserved
    assert chunks[-1].page_number == 3
    assert all(c.page_number in (1, 3) for c in chunks)

    # No word is cut in half at chunk boundaries
    valid_words = set(words) | {"Short", "third", "page", "content."}
    for chunk in chunks:
        for token in chunk.text.split():
            assert token in valid_words


def test_chunker_rejects_invalid_overlap():
    with pytest.raises(ValueError):
        chunk_pages([], chunk_size=100, chunk_overlap=100)

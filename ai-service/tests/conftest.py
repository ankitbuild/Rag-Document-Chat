"""Shared test helpers and isolated test doubles for the AI service."""

import sys
from pathlib import Path
from collections.abc import AsyncIterator
import fitz

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.core.config import Settings
from app.models.schemas import ChatHistoryTurn, RetrievedChunk
from app.services.chunker import TextChunk
from app.services.llm_provider import AIProvider


def make_pdf_bytes(pages: list[str], password: str | None = None) -> bytes:
    """Create a real in-memory PDF using PyMuPDF for tests."""
    doc = fitz.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)

    if password:
        perm = int(fitz.PDF_PERM_PRINT)
        return doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw=password, user_pw=password, permissions=perm)
    return doc.tobytes()


class FakeAIProvider(AIProvider):
    """Deterministic AIProvider test double for isolated unit/API tests."""

    def __init__(self, stream_tokens: list[str] | None = None, dim: int = 8) -> None:
        self.stream_tokens = stream_tokens or ["Based on ", "the document [1], ", "revenue grew 15%."]
        self.dim = dim
        self.last_system_prompt = ""
        self.last_user_prompt = ""

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        return [[0.1 * (idx + 1)] * self.dim for idx, _ in enumerate(texts)]

    async def embed_query(self, query: str) -> list[float]:
        return [0.25] * self.dim

    async def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        history: list[ChatHistoryTurn] | None = None,
    ) -> AsyncIterator[str]:
        self.last_system_prompt = system_prompt
        self.last_user_prompt = user_prompt
        for token in self.stream_tokens:
            yield token


class InMemoryVectorStore:
    """Isolated vector store double verifying user/document filters and idempotency."""

    def __init__(self) -> None:
        self.records: list[dict] = []

    async def replace_document_chunks(
        self,
        user_id: str,
        document_id: str,
        filename: str,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> int:
        self.records = [
            r
            for r in self.records
            if not (r["userId"] == user_id and r["documentId"] == document_id)
        ]
        for chunk, emb in zip(chunks, embeddings, strict=True):
            self.records.append(
                {
                    "_id": f"{document_id}:{chunk.chunk_index}",
                    "userId": user_id,
                    "documentId": document_id,
                    "filename": filename,
                    "pageNumber": chunk.page_number,
                    "chunkIndex": chunk.chunk_index,
                    "text": chunk.text,
                    "embedding": emb,
                }
            )
        return len(chunks)

    async def delete_document_chunks(self, user_id: str, document_id: str) -> int:
        before = len(self.records)
        self.records = [
            r
            for r in self.records
            if not (r["userId"] == user_id and r["documentId"] == document_id)
        ]
        return before - len(self.records)

    async def search_chunks(
        self,
        user_id: str,
        document_ids: list[str],
        query_embedding: list[float],
        top_k: int | None = None,
    ) -> list[RetrievedChunk]:
        allowed = set(document_ids)
        matched = [
            r for r in self.records if r["userId"] == user_id and r["documentId"] in allowed
        ]
        limit = top_k or 5
        return [
            RetrievedChunk(
                chunk_id=r["_id"],
                document_id=r["documentId"],
                document_name=r["filename"],
                page_number=r["pageNumber"],
                chunk_index=r["chunkIndex"],
                text=r["text"],
                score=0.92,
            )
            for r in matched[:limit]
        ]


def make_test_settings() -> Settings:
    return Settings(
        internal_service_token="test-internal-secret",
        mongodb_uri="",
        gemini_api_key="test-key",
        embedding_dimensions=8,
        chunk_size=120,
        chunk_overlap=20,
        top_k_results=5,
        min_similarity_score=0.3,
    )

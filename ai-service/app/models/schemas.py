"""Pydantic request and response models for the AI service."""

from typing import Literal
from pydantic import BaseModel, Field


class ProcessDocumentResponse(BaseModel):
    document_id: str
    user_id: str
    filename: str
    page_count: int
    chunk_count: int
    ocr_pages: int = 0
    status: Literal["ready"] = "ready"


class SearchRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    document_ids: list[str] = Field(default_factory=list)
    query: str = Field(..., min_length=1, max_length=4000)
    top_k: int | None = Field(default=None, ge=1, le=20)


class RetrievedChunk(BaseModel):
    chunk_id: str
    document_id: str
    document_name: str
    page_number: int
    chunk_index: int
    text: str
    score: float


class SearchResponse(BaseModel):
    chunks: list[RetrievedChunk]


class ChatHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=8000)


class ChatStreamRequest(BaseModel):
    user_id: str = Field(..., min_length=1)
    document_ids: list[str] = Field(default_factory=list)
    question: str = Field(..., min_length=1, max_length=4000)
    history: list[ChatHistoryTurn] = Field(default_factory=list)
    top_k: int | None = Field(default=None, ge=1, le=20)


class CitationItem(BaseModel):
    citationNumber: int
    documentId: str
    documentName: str
    pageNumber: int
    chunkId: str
    excerpt: str
    score: float


class DeleteDocumentResponse(BaseModel):
    document_id: str
    deleted_chunks: int


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "rag-ai-service"
    ai_provider: str
    database_configured: bool
    gemini_configured: bool

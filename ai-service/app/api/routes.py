"""Internal AI service endpoints for document processing, retrieval, and streaming RAG."""

import asyncio
import logging
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse

from app.core.config import Settings, get_settings
from app.core.security import verify_internal_token
from app.models.schemas import (
    ChatStreamRequest,
    DeleteDocumentResponse,
    HealthResponse,
    ProcessDocumentResponse,
    SearchRequest,
    SearchResponse,
)
from app.services.chunker import chunk_pages
from app.services.llm_provider import AIProvider, AIProviderConfigError, AIProviderError, create_ai_provider
from app.services.pdf_processor import (
    OCROptions,
    OCRUnavailableError,
    PDFValidationError,
    ScannedPDFError,
    extract_pdf_pages,
)
from app.services.rag_service import RAGService, format_sse_event
from app.services.vector_store import VectorStore, VectorStoreError

logger = logging.getLogger(__name__)
router = APIRouter()

_vector_store_instance: VectorStore | None = None


def get_vector_store(settings: Settings = Depends(get_settings)) -> VectorStore:
    global _vector_store_instance
    if _vector_store_instance is None:
        _vector_store_instance = VectorStore(settings)
    return _vector_store_instance


def get_ai_provider(settings: Settings = Depends(get_settings)) -> AIProvider:
    try:
        return create_ai_provider(settings)
    except AIProviderConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/health", response_model=HealthResponse)
async def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    db_ok = bool(settings.mongodb_uri and "<username>" not in settings.mongodb_uri)
    gemini_ok = bool(settings.gemini_api_key and not settings.gemini_api_key.startswith("replace-with"))
    return HealthResponse(
        ai_provider=settings.ai_provider,
        database_configured=db_ok,
        gemini_configured=gemini_ok,
    )


@router.post(
    "/internal/process-document",
    response_model=ProcessDocumentResponse,
    dependencies=[Depends(verify_internal_token)],
)
async def process_document(
    file: UploadFile = File(...),
    user_id: str = Form(..., min_length=1),
    document_id: str = Form(..., min_length=1),
    filename: str = Form(..., min_length=1),
    settings: Settings = Depends(get_settings),
    ai_provider: AIProvider = Depends(get_ai_provider),
    vector_store: VectorStore = Depends(get_vector_store),
) -> ProcessDocumentResponse:
    pdf_bytes = await file.read()

    ocr_options = OCROptions(
        enabled=settings.ocr_enabled,
        dpi=settings.ocr_dpi,
        language=settings.ocr_language,
        page_timeout_seconds=settings.ocr_page_timeout_seconds,
        max_pages=settings.ocr_max_pages,
        tesseract_cmd=settings.tesseract_cmd,
    )

    try:
        extracted = await asyncio.to_thread(extract_pdf_pages, pdf_bytes, ocr_options)
    except OCRUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except ScannedPDFError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    except PDFValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    logger.info(
        "Extracted %s (%d total pages: %d text, %d OCR)",
        filename,
        extracted.page_count,
        extracted.text_page_count,
        extracted.ocr_page_count,
    )

    chunks = chunk_pages(
        pages=extracted.pages,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
    )
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No text chunks could be created from this PDF.",
        )

    try:
        embeddings = await ai_provider.embed_texts([chunk.text for chunk in chunks])
        stored_count = await vector_store.replace_document_chunks(
            user_id=user_id,
            document_id=document_id,
            filename=filename,
            chunks=chunks,
            embeddings=embeddings,
        )
    except AIProviderError as exc:
        logger.exception("Embedding generation failed for document %s", document_id)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except VectorStoreError as exc:
        logger.exception("Vector store write failed for document %s", document_id)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    return ProcessDocumentResponse(
        document_id=document_id,
        user_id=user_id,
        filename=filename,
        page_count=extracted.page_count,
        chunk_count=stored_count,
        ocr_pages=extracted.ocr_page_count,
    )


@router.post(
    "/internal/search",
    response_model=SearchResponse,
    dependencies=[Depends(verify_internal_token)],
)
async def search_documents(
    payload: SearchRequest,
    settings: Settings = Depends(get_settings),
    ai_provider: AIProvider = Depends(get_ai_provider),
    vector_store: VectorStore = Depends(get_vector_store),
) -> SearchResponse:
    rag_service = RAGService(settings=settings, ai_provider=ai_provider, vector_store=vector_store)
    try:
        chunks = await rag_service.retrieve_evidence(
            user_id=payload.user_id,
            document_ids=payload.document_ids,
            question=payload.query,
            top_k=payload.top_k,
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    except VectorStoreError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    return SearchResponse(chunks=chunks)


@router.post(
    "/internal/chat/stream",
    dependencies=[Depends(verify_internal_token)],
)
async def chat_stream(
    payload: ChatStreamRequest,
    settings: Settings = Depends(get_settings),
    ai_provider: AIProvider = Depends(get_ai_provider),
    vector_store: VectorStore = Depends(get_vector_store),
) -> StreamingResponse:
    rag_service = RAGService(settings=settings, ai_provider=ai_provider, vector_store=vector_store)

    async def event_generator():
        try:
            async for frame in rag_service.stream_rag_answer(
                user_id=payload.user_id,
                document_ids=payload.document_ids,
                question=payload.question,
                history=payload.history,
                top_k=payload.top_k,
            ):
                yield frame
        except (AIProviderError, VectorStoreError) as exc:
            logger.error("RAG streaming error: %s", exc)
            yield format_sse_event("error", {"message": str(exc)})
        except Exception as exc:
            logger.exception("Unexpected error during RAG streaming: %s", exc)
            yield format_sse_event("error", {"message": "An unexpected AI service error occurred."})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.delete(
    "/internal/documents/{document_id}",
    response_model=DeleteDocumentResponse,
    dependencies=[Depends(verify_internal_token)],
)
async def delete_document_vectors(
    document_id: str,
    user_id: str = Query(..., min_length=1),
    vector_store: VectorStore = Depends(get_vector_store),
) -> DeleteDocumentResponse:
    try:
        deleted = await vector_store.delete_document_chunks(user_id=user_id, document_id=document_id)
    except VectorStoreError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    return DeleteDocumentResponse(document_id=document_id, deleted_chunks=deleted)

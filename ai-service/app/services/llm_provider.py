"""AI provider abstraction and Google Gemini implementation."""

from abc import ABC, abstractmethod
import asyncio
from collections.abc import AsyncIterator, Callable, Coroutine
import logging
from typing import Any, TypeVar

from google import genai
from google.genai import types

from app.core.config import Settings
from app.models.schemas import ChatHistoryTurn

logger = logging.getLogger(__name__)
T = TypeVar("T")

EMBEDDING_BATCH_SIZE = 50


class AIProviderError(Exception):
    """Raised when an AI provider call fails or is misconfigured."""


class AIProviderConfigError(AIProviderError):
    """Raised when required provider credentials or configuration are missing."""


class AIProvider(ABC):
    """Provider-agnostic interface for embeddings and streamed chat generation."""

    @abstractmethod
    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Generate embedding vectors for document passages."""

    @abstractmethod
    async def embed_query(self, query: str) -> list[float]:
        """Generate an embedding vector for a search query."""

    @abstractmethod
    async def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        history: list[ChatHistoryTurn] | None = None,
    ) -> AsyncIterator[str]:
        """Stream answer text tokens from the language model."""


def _is_retryable_error(exc: Exception) -> bool:
    status_code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if isinstance(status_code, int) and status_code in {429, 500, 502, 503, 504}:
        return True
    message = str(exc).lower()
    return any(
        token in message
        for token in ("rate limit", "429", "503", "unavailable", "timed out", "timeout", "temporarily")
    )


class GeminiProvider(AIProvider):
    """Google Gemini implementation using the official google-genai SDK."""

    def __init__(
        self,
        api_key: str,
        chat_model: str,
        embedding_model: str,
        embedding_dimensions: int,
        timeout_seconds: float = 45.0,
        max_retries: int = 3,
    ) -> None:
        if not api_key or api_key.startswith("replace-with"):
            raise AIProviderConfigError(
                "GEMINI_API_KEY is not configured. Set a valid Gemini API key in ai-service/.env."
            )
        self.client = genai.Client(api_key=api_key)
        self.chat_model = chat_model
        self.embedding_model = embedding_model
        self.embedding_dimensions = embedding_dimensions
        self.timeout_seconds = timeout_seconds
        self.max_retries = max(1, max_retries)

    async def _with_retry(self, operation: Callable[[], Coroutine[Any, Any, T]]) -> T:
        last_error: Exception | None = None
        for attempt in range(self.max_retries):
            try:
                return await asyncio.wait_for(operation(), timeout=self.timeout_seconds)
            except asyncio.TimeoutError as exc:
                last_error = AIProviderError(
                    f"AI provider request timed out after {self.timeout_seconds}s."
                )
                logger.warning("Gemini timeout on attempt %d/%d", attempt + 1, self.max_retries)
                if attempt + 1 >= self.max_retries:
                    raise last_error from exc
            except Exception as exc:
                last_error = exc
                if not _is_retryable_error(exc) or attempt + 1 >= self.max_retries:
                    msg = str(exc)
                    if "429" in msg or "resource_exhausted" in msg.lower() or "rate limit" in msg.lower():
                        raise AIProviderError(
                            "Gemini rate limit or quota exceeded. Please wait briefly and try again."
                        ) from exc
                    raise AIProviderError(f"Gemini API request failed: {exc}") from exc
                logger.warning(
                    "Retryable Gemini error on attempt %d/%d: %s",
                    attempt + 1,
                    self.max_retries,
                    exc,
                )
            await asyncio.sleep(min(2**attempt, 8))

        raise AIProviderError(f"Gemini API request failed: {last_error}")

    def _validate_vector_dimension(self, values: list[float]) -> list[float]:
        if len(values) != self.embedding_dimensions:
            raise AIProviderError(
                f"Embedding dimension mismatch: expected {self.embedding_dimensions}, "
                f"got {len(values)} from model '{self.embedding_model}'."
            )
        return list(values)

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []

        vectors: list[list[float]] = []
        for start in range(0, len(texts), EMBEDDING_BATCH_SIZE):
            batch = texts[start : start + EMBEDDING_BATCH_SIZE]

            async def _call(chunk_batch: list[str] = batch) -> Any:
                return await self.client.aio.models.embed_content(
                    model=self.embedding_model,
                    contents=chunk_batch,
                    config=types.EmbedContentConfig(
                        output_dimensionality=self.embedding_dimensions,
                        task_type="RETRIEVAL_DOCUMENT",
                    ),
                )

            response = await self._with_retry(_call)
            embeddings = getattr(response, "embeddings", None) or []
            if len(embeddings) != len(batch):
                raise AIProviderError(
                    f"Expected {len(batch)} embeddings, received {len(embeddings)}."
                )
            for item in embeddings:
                vectors.append(self._validate_vector_dimension(item.values))

        return vectors

    async def embed_query(self, query: str) -> list[float]:
        async def _call() -> Any:
            return await self.client.aio.models.embed_content(
                model=self.embedding_model,
                contents=query,
                config=types.EmbedContentConfig(
                    output_dimensionality=self.embedding_dimensions,
                    task_type="RETRIEVAL_QUERY",
                ),
            )

        response = await self._with_retry(_call)
        embeddings = getattr(response, "embeddings", None) or []
        if not embeddings:
            raise AIProviderError("No embedding vector returned for query.")
        return self._validate_vector_dimension(embeddings[0].values)

    async def stream_answer(
        self,
        system_prompt: str,
        user_prompt: str,
        history: list[ChatHistoryTurn] | None = None,
    ) -> AsyncIterator[str]:
        contents: list[types.Content] = []
        for turn in history or []:
            role = "user" if turn.role == "user" else "model"
            contents.append(
                types.Content(
                    role=role,
                    parts=[types.Part.from_text(text=turn.content)],
                )
            )
        contents.append(
            types.Content(
                role="user",
                parts=[types.Part.from_text(text=user_prompt)],
            )
        )

        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=0.2,
        )

        async def _open_stream() -> Any:
            return await self.client.aio.models.generate_content_stream(
                model=self.chat_model,
                contents=contents,
                config=config,
            )

        stream = await self._with_retry(_open_stream)
        try:
            async for chunk in stream:
                text = getattr(chunk, "text", None)
                if text:
                    yield text
        except Exception as exc:
            raise AIProviderError(f"Gemini streaming failed: {exc}") from exc


def create_ai_provider(settings: Settings) -> AIProvider:
    """Instantiate the configured AI provider."""
    provider_name = settings.ai_provider.strip().lower()
    if provider_name == "gemini":
        return GeminiProvider(
            api_key=settings.gemini_api_key,
            chat_model=settings.gemini_chat_model,
            embedding_model=settings.gemini_embedding_model,
            embedding_dimensions=settings.embedding_dimensions,
            timeout_seconds=settings.llm_timeout_seconds,
            max_retries=settings.max_retries,
        )
    raise AIProviderConfigError(f"Unsupported AI_PROVIDER '{settings.ai_provider}'.")

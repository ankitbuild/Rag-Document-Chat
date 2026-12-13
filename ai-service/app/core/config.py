"""Configuration settings for the AI service."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_service_host: str = "127.0.0.1"
    ai_service_port: int = 8000
    internal_service_token: str = ""

    mongodb_uri: str = ""
    mongodb_db_name: str = "rag_document_chat"
    atlas_vector_index_name: str = "vector_index"

    ai_provider: str = "gemini"
    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = 768

    chunk_size: int = 1000
    chunk_overlap: int = 200
    top_k_results: int = 5
    min_similarity_score: float = 0.35
    llm_timeout_seconds: float = 45.0
    max_retries: int = 3

    ocr_enabled: bool = True
    ocr_dpi: int = 200
    ocr_language: str = "eng"
    ocr_page_timeout_seconds: int = 25
    ocr_max_pages: int = 60
    tesseract_cmd: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()

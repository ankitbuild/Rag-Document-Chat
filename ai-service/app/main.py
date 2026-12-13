"""FastAPI application entry point for the RAG AI service."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from app.api.routes import get_vector_store, router
from app.core.config import get_settings

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    store = get_vector_store(settings)
    try:
        store.ensure_indexes()
    except Exception as exc:
        logger.warning("Skipping startup index verification: %s", exc)
    yield
    store.close()


app = FastAPI(
    title="RAG Document Chat - AI Service",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)

app.include_router(router)

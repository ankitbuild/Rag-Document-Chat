"""MongoDB Atlas Vector Store for document chunks."""

import asyncio
from datetime import datetime, timezone
from typing import Any
import certifi
from pymongo import ASCENDING, MongoClient
from pymongo.collection import Collection
from pymongo.errors import OperationFailure, PyMongoError

from app.core.config import Settings
from app.models.schemas import RetrievedChunk
from app.services.chunker import TextChunk


def balance_chunks_by_document(
    chunks: list[RetrievedChunk],
    limit: int,
) -> list[RetrievedChunk]:
    """Ensure multi-document queries include top evidence from each matched document."""
    if len(chunks) <= limit:
        return chunks

    selected: list[RetrievedChunk] = []
    seen_ids: set[str] = set()
    represented_docs: set[str] = set()

    # First pass: highest-scoring chunk per matched document.
    for chunk in chunks:
        if chunk.document_id not in represented_docs:
            represented_docs.add(chunk.document_id)
            selected.append(chunk)
            seen_ids.add(chunk.chunk_id)
            if len(selected) >= limit:
                return selected

    # Second pass: fill remaining slots by descending similarity score.
    for chunk in chunks:
        if chunk.chunk_id not in seen_ids:
            selected.append(chunk)
            seen_ids.add(chunk.chunk_id)
            if len(selected) >= limit:
                break

    return selected


class VectorStoreError(Exception):
    """Raised when MongoDB Atlas or Vector Search operations fail."""


class VectorStore:
    """Handles persistence and Atlas Vector Search retrieval for document chunks."""

    def __init__(self, settings: Settings, client: MongoClient | None = None) -> None:
        self.settings = settings
        self._client = client

    def _get_collection(self) -> Collection[dict[str, Any]]:
        if self._client is None:
            uri = self.settings.mongodb_uri
            if not uri or "<username>" in uri:
                raise VectorStoreError(
                    "MONGODB_URI is not configured. Set a valid MongoDB Atlas connection string."
                )
            self._client = MongoClient(
                uri,
                serverSelectionTimeoutMS=10000,
                tlsCAFile=certifi.where(),
            )

        db = self._client[self.settings.mongodb_db_name]
        return db["document_chunks"]

    def ensure_indexes(self) -> None:
        """Create standard operational indexes on document_chunks if DB is configured."""
        if not self.settings.mongodb_uri or "<username>" in self.settings.mongodb_uri:
            return
        collection = self._get_collection()
        collection.create_index([("userId", ASCENDING), ("documentId", ASCENDING)])
        collection.create_index([("documentId", ASCENDING), ("chunkIndex", ASCENDING)], unique=True)

    def close(self) -> None:
        if self._client is not None:
            self._client.close()
            self._client = None

    def _replace_chunks_sync(
        self,
        user_id: str,
        document_id: str,
        filename: str,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> int:
        if len(chunks) != len(embeddings):
            raise VectorStoreError("Chunk count does not match embedding count.")

        collection = self._get_collection()
        # Delete first so retries are idempotent and never create duplicate chunks.
        collection.delete_many({"userId": user_id, "documentId": document_id})

        if not chunks:
            return 0

        now = datetime.now(timezone.utc)
        records = [
            {
                "userId": user_id,
                "documentId": document_id,
                "filename": filename,
                "pageNumber": chunk.page_number,
                "chunkIndex": chunk.chunk_index,
                "text": chunk.text,
                "embedding": embedding,
                "createdAt": now,
            }
            for chunk, embedding in zip(chunks, embeddings, strict=True)
        ]

        try:
            result = collection.insert_many(records, ordered=True)
            return len(result.inserted_ids)
        except PyMongoError as exc:
            # Clean up partial records if insert_many fails partway.
            collection.delete_many({"userId": user_id, "documentId": document_id})
            raise VectorStoreError(f"Failed to store document chunks: {exc}") from exc

    async def replace_document_chunks(
        self,
        user_id: str,
        document_id: str,
        filename: str,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> int:
        return await asyncio.to_thread(
            self._replace_chunks_sync,
            user_id,
            document_id,
            filename,
            chunks,
            embeddings,
        )

    def _delete_chunks_sync(self, user_id: str, document_id: str) -> int:
        collection = self._get_collection()
        try:
            result = collection.delete_many({"userId": user_id, "documentId": document_id})
            return int(result.deleted_count)
        except PyMongoError as exc:
            raise VectorStoreError(f"Failed to delete document chunks: {exc}") from exc

    async def delete_document_chunks(self, user_id: str, document_id: str) -> int:
        return await asyncio.to_thread(self._delete_chunks_sync, user_id, document_id)

    def build_vector_search_pipeline(
        self,
        user_id: str,
        document_ids: list[str],
        query_embedding: list[float],
        top_k: int,
    ) -> list[dict[str, Any]]:
        """Build the $vectorSearch aggregation pipeline with mandatory user & document filters."""
        return [
            {
                "$vectorSearch": {
                    "index": self.settings.atlas_vector_index_name,
                    "path": "embedding",
                    "queryVector": query_embedding,
                    "numCandidates": max(top_k * 10, 50),
                    "limit": top_k,
                    "filter": {
                        "userId": user_id,
                        "documentId": {"$in": document_ids},
                    },
                }
            },
            {
                "$project": {
                    "_id": 1,
                    "userId": 1,
                    "documentId": 1,
                    "filename": 1,
                    "pageNumber": 1,
                    "chunkIndex": 1,
                    "text": 1,
                    "score": {"$meta": "vectorSearchScore"},
                }
            },
        ]

    def _search_sync(
        self,
        user_id: str,
        document_ids: list[str],
        query_embedding: list[float],
        top_k: int,
    ) -> list[RetrievedChunk]:
        if not document_ids:
            return []

        candidate_limit = (
            min(max(top_k * len(document_ids), top_k), 15)
            if len(document_ids) > 1
            else top_k
        )
        collection = self._get_collection()
        pipeline = self.build_vector_search_pipeline(
            user_id=user_id,
            document_ids=document_ids,
            query_embedding=query_embedding,
            top_k=candidate_limit,
        )

        try:
            docs = list(collection.aggregate(pipeline))
        except OperationFailure as exc:
            raise VectorStoreError(
                f"MongoDB Atlas Vector Search failed on index '{self.settings.atlas_vector_index_name}'. "
                "Verify the Atlas Vector Search index exists, matches EMBEDDING_DIMENSIONS, and is READY. "
                f"Details: {exc}"
            ) from exc
        except PyMongoError as exc:
            raise VectorStoreError(f"MongoDB retrieval error: {exc}") from exc

        allowed_docs = set(document_ids)
        results: list[RetrievedChunk] = []

        for doc in docs:
            # Defense in depth: verify ownership and selected document IDs in application code too.
            if doc.get("userId") != user_id or doc.get("documentId") not in allowed_docs:
                continue
            score = float(doc.get("score", 0.0))
            if score < self.settings.min_similarity_score:
                continue

            results.append(
                RetrievedChunk(
                    chunk_id=str(doc["_id"]),
                    document_id=str(doc["documentId"]),
                    document_name=str(doc["filename"]),
                    page_number=int(doc["pageNumber"]),
                    chunk_index=int(doc["chunkIndex"]),
                    text=str(doc["text"]),
                    score=round(score, 4),
                )
            )

        return balance_chunks_by_document(results, top_k)

    async def search_chunks(
        self,
        user_id: str,
        document_ids: list[str],
        query_embedding: list[float],
        top_k: int | None = None,
    ) -> list[RetrievedChunk]:
        limit = top_k or self.settings.top_k_results
        return await asyncio.to_thread(
            self._search_sync,
            user_id,
            document_ids,
            query_embedding,
            limit,
        )

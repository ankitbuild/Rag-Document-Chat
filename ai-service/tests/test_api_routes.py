"""API integration tests for FastAPI routes using dependency overrides."""

import json
from fastapi.testclient import TestClient

from app.api.routes import get_ai_provider, get_vector_store
from app.core.config import get_settings
from app.main import app
from tests.conftest import FakeAIProvider, InMemoryVectorStore, make_pdf_bytes, make_test_settings


def _setup_client():
    settings = make_test_settings()
    fake_ai = FakeAIProvider()
    fake_store = InMemoryVectorStore()

    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_ai_provider] = lambda: fake_ai
    app.dependency_overrides[get_vector_store] = lambda: fake_store
    return TestClient(app), fake_store


def teardown_function():
    app.dependency_overrides.clear()


def test_health_endpoint():
    client, _ = _setup_client()
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_internal_endpoints_require_valid_token():
    client, _ = _setup_client()
    res = client.post(
        "/internal/search",
        json={"user_id": "u1", "document_ids": ["d1"], "query": "test"},
    )
    assert res.status_code == 401

    res_bad = client.post(
        "/internal/search",
        headers={"X-Internal-Token": "wrong-token"},
        json={"user_id": "u1", "document_ids": ["d1"], "query": "test"},
    )
    assert res_bad.status_code == 401


def test_process_search_stream_and_delete_workflow():
    client, store = _setup_client()
    headers = {"X-Internal-Token": "test-internal-secret"}
    pdf_bytes = make_pdf_bytes(["Annual revenue grew 15% in Q4 due to enterprise expansion."])

    # Process document twice to verify idempotency (no duplicate chunks)
    for _ in range(2):
        res = client.post(
            "/internal/process-document",
            headers=headers,
            files={"file": ("report.pdf", pdf_bytes, "application/pdf")},
            data={"user_id": "user-a", "document_id": "doc-1", "filename": "report.pdf"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["page_count"] == 1
        assert body["chunk_count"] >= 1

    assert len(store.records) == body["chunk_count"]

    # Cross-user isolation: user-b cannot search user-a's document
    search_other = client.post(
        "/internal/search",
        headers=headers,
        json={"user_id": "user-b", "document_ids": ["doc-1"], "query": "revenue"},
    )
    assert search_other.status_code == 200
    assert search_other.json()["chunks"] == []

    # Streaming RAG answer for user-a
    with client.stream(
        "POST",
        "/internal/chat/stream",
        headers=headers,
        json={"user_id": "user-a", "document_ids": ["doc-1"], "question": "How did revenue grow?"},
    ) as stream_res:
        assert stream_res.status_code == 200
        raw_sse = "".join(stream_res.iter_text())

    assert "event: token" in raw_sse
    assert "event: done" in raw_sse
    done_line = [line for line in raw_sse.splitlines() if line.startswith("data: ")][-1]
    done_data = json.loads(done_line.replace("data: ", "", 1))
    assert done_data["insufficientEvidence"] is False
    assert len(done_data["citations"]) == 1
    assert done_data["citations"][0]["documentName"] == "report.pdf"
    assert done_data["citations"][0]["pageNumber"] == 1

    # Delete cleanup
    del_res = client.delete("/internal/documents/doc-1?user_id=user-a", headers=headers)
    assert del_res.status_code == 200
    assert del_res.json()["deleted_chunks"] == body["chunk_count"]
    assert store.records == []

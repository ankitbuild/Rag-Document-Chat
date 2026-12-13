"""Setup script for MongoDB indexes and Atlas Vector Search index on `document_chunks`.

Usage:
    python scripts/setup_atlas_index.py

Reads MONGODB_URI, MONGODB_DB_NAME, ATLAS_VECTOR_INDEX_NAME, and EMBEDDING_DIMENSIONS
from environment variables (or ai-service/.env if present).
"""

import json
import os
import sys
from pathlib import Path
import certifi
from pymongo import MongoClient, ASCENDING
from pymongo.errors import OperationFailure


def load_env_file(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    load_env_file(repo_root / ".env")
    load_env_file(repo_root / "ai-service" / ".env")

    mongo_uri = os.getenv("MONGODB_URI")
    if not mongo_uri or "<username>" in mongo_uri:
        print("Error: Set a valid MONGODB_URI environment variable first.", file=sys.stderr)
        return 1

    db_name = os.getenv("MONGODB_DB_NAME", "rag_document_chat")
    index_name = os.getenv("ATLAS_VECTOR_INDEX_NAME", "vector_index")
    dimensions = int(os.getenv("EMBEDDING_DIMENSIONS", "768"))

    client = MongoClient(mongo_uri, serverSelectionTimeoutMS=10000, tlsCAFile=certifi.where())
    db = client[db_name]

    # Ensure collections and standard operational indexes exist
    chunks = db["document_chunks"]
    chunks.create_index([("userId", ASCENDING), ("documentId", ASCENDING)])
    chunks.create_index([("documentId", ASCENDING), ("chunkIndex", ASCENDING)], unique=True)
    print(f"Ensured standard indexes on {db_name}.document_chunks.")

    index_definition = {
        "fields": [
            {
                "type": "vector",
                "path": "embedding",
                "numDimensions": dimensions,
                "similarity": "cosine",
            },
            {"type": "filter", "path": "userId"},
            {"type": "filter", "path": "documentId"},
        ]
    }

    try:
        existing = list(chunks.list_search_indexes(name=index_name))
        if existing:
            status = existing[0].get("status", "UNKNOWN")
            print(f"Atlas Search index '{index_name}' already exists (status: {status}).")
            print(json.dumps(existing[0], indent=2, default=str))
            return 0

        result = chunks.create_search_index(
            {
                "name": index_name,
                "type": "vectorSearch",
                "definition": index_definition,
            }
        )
        print(f"Created Atlas Vector Search index '{result}'.")
        print("Wait until its status becomes READY in MongoDB Atlas before querying.")
        return 0
    except OperationFailure as exc:
        print(
            "Could not create Atlas Search index via driver (this requires MongoDB Atlas M0/M10+ "
            "or Atlas Local with search enabled). You can create it in the Atlas UI using "
            "scripts/atlas-vector-index.json.\n"
            f"Details: {exc}",
            file=sys.stderr,
        )
        return 1
    finally:
        client.close()


if __name__ == "__main__":
    raise SystemExit(main())

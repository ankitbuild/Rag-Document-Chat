# DocuMind RAG — Evidence-Grounded PDF Chat

![React](https://img.shields.io/badge/React-18-20232A?style=flat&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express-339933?style=flat&logo=nodedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-AI_Service-009688?style=flat&logo=fastapi&logoColor=white)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB_Atlas-Vector_Search-47A248?style=flat&logo=mongodb&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Google-Gemini_API-4285F4?style=flat&logo=google&logoColor=white)

A full-stack Retrieval-Augmented Generation (RAG) web application that lets authenticated users upload PDF documents, ask natural-language questions, and receive streamed, evidence-grounded AI answers with clickable page-level source citations.

---

## Problem Statement

General-purpose AI chat interfaces frequently hallucinate details or omit verifiable references when answering questions about private documents. Organizations and researchers need a workflow where:

1. Private PDFs remain isolated per authenticated user.
2. Answers are generated strictly from retrieved document passages.
3. Every claim links back to its exact source document, page number, and supporting excerpt.
4. Scanned, encrypted, or invalid PDFs are rejected clearly instead of silently failing.

---

## Features

- **Cookie-Based Authentication & Isolation**: Registration, login, logout, bcrypt password hashing, HttpOnly `SameSite=Lax` JWT cookies, double-submit CSRF protection, and strict per-user data scoping across MongoDB collections and file storage.
- **PDF Document Management**: Multi-file drag-and-drop upload with real upload progress, magic-byte `%PDF-` signature validation, configurable size limit (10 MB default), SHA-256 duplicate detection, processing status tracking, document selection toggles, protected inline PDF streaming, and full vector/file cleanup on delete.
- **Page-Aware Ingestion Pipeline**: PyMuPDF page-by-page extraction, whitespace normalization, per-page Tesseract OCR fallback for scanned/image-only pages, word-boundary overlapping chunking, and idempotent MongoDB chunk replacement.
- **MongoDB Atlas Vector Search**: `$vectorSearch` retrieval pre-filtered by `userId` and selected `documentId` values inside the Atlas Vector Search index.
- **Grounded RAG & Streaming**: Google Gemini embeddings and streaming generation (`google-genai` SDK) with prompt-injection defenses (`<document_excerpt>` untrusted data framing), Server-Sent Events (SSE) streamed through Express to React, stream cancellation via `AbortController`, and citation validation against retrieved chunks.
- **Clickable Citations & PDF Viewer**: Inline `[1]`, `[2]` badges and expandable source cards open an integrated PDF modal navigated directly to the cited page.
- **Conversation History**: Create, view, rename, continue, and delete persisted conversations with saved citations.

---

## System Architecture

```mermaid
flowchart LR
    User[Browser - React + Vite + Tailwind]
    Express[Express.js API Gateway :5000]
    FastAPI[FastAPI AI Service :8000]
    Storage[(Private Local PDF Storage)]
    Atlas[(MongoDB Atlas + Vector Search)]
    Gemini[Google Gemini API]

    User -- "HTTPS / Cookies + CSRF + SSE" --> Express
    Express -- "Protected PDF Stream" --> Storage
    Express -- "Users / Docs / Conversations / Messages" --> Atlas
    Express -- "Internal HTTP + X-Internal-Token" --> FastAPI
    FastAPI -- "Embeddings + Streaming LLM" --> Gemini
    FastAPI -- "document_chunks + $vectorSearch" --> Atlas
```

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite, Tailwind CSS, React Router, Native Fetch API (SSE), Lucide React, React Markdown, Highlight.js |
| **Backend Gateway** | Node.js, Express.js, Mongoose, JWT (`jsonwebtoken`), `bcryptjs`, Multer, Zod, Helmet, CORS, Express Rate Limit |
| **AI Service** | Python 3.11+, FastAPI, Uvicorn, PyMuPDF (`fitz`), PyMongo, Pydantic Settings, Google GenAI SDK (`google-genai`) |
| **Database & Search** | MongoDB Atlas (`users`, `documents`, `document_chunks`, `conversations`, `messages`) + Atlas Vector Search |
| **Testing** | Pytest, Vitest, Supertest, React Testing Library |

---

## RAG Workflow Explanation

1. **Upload & Validation**: Express verifies the HttpOnly JWT session, CSRF token, file size, `%PDF-` file signature, and per-user SHA-256 duplicate check before saving outside public directories.
2. **Extraction & Chunking**: FastAPI validates the PDF with PyMuPDF, rejects encrypted or image-only (scanned) PDFs cleanly, extracts text per 1-based page, and splits pages along word boundaries with configurable overlap.
3. **Embedding & Indexing**: `GeminiProvider` calls `gemini-embedding-001` (`output_dimensionality=768` by default) with bounded exponential backoff retries and idempotently writes `document_chunks` to MongoDB Atlas.
4. **Vector Retrieval**: When a question arrives, FastAPI embeds the query and executes `$vectorSearch` on `document_chunks` with `filter: { userId, documentId: { $in: selectedDocumentIds } }`.
5. **Grounded Streaming & Citation Validation**: Retrieved chunks are wrapped in `<document_excerpt>` tags as untrusted data. Gemini streams the response via SSE through Express to React. Application code validates `[1]`, `[2]` citations against retrieved chunks and persists completed messages. If evidence is missing, the system returns:
   > *"I couldn't find enough information in the uploaded documents to answer that question."*

---

## Project Structure

```text
rag-document-chat/
├── frontend/                  # React + Vite + Tailwind web client
│   ├── src/
│   │   ├── components/        # Sidebar, CitationModal, MarkdownMessage, DocumentUploadZone
│   │   ├── context/           # AuthContext (HttpOnly cookie session state)
│   │   ├── hooks/             # useDocuments, useConversations
│   │   ├── pages/             # Landing, Login, Register, DashboardLayout, Chat, Documents, Settings
│   │   ├── services/          # Fetch API wrapper, XHR upload progress, SSE reader
│   │   ├── styles/            # Tailwind + Markdown styling
│   │   └── tests/             # Vitest + React Testing Library specs
│   └── package.json
├── backend/                   # Express.js API gateway
│   ├── src/
│   │   ├── config/            # Environment loading & Mongoose connection
│   │   ├── controllers/       # Auth, Documents, Conversations, Chat SSE proxy
│   │   ├── middleware/        # JWT + CSRF, Zod validation, rate limiters, error handler
│   │   ├── models/            # User, Document, Conversation, Message schemas
│   │   ├── routes/            # REST route definitions
│   │   └── services/          # FastAPI internal client & private PDF storage helpers
│   ├── tests/                 # Supertest + Vitest backend test suite
│   └── package.json
├── ai-service/                # Python FastAPI RAG service
│   ├── app/
│   │   ├── api/               # /health and /internal/* routes
│   │   ├── core/              # Settings & X-Internal-Token verification
│   │   ├── models/            # Pydantic request/response schemas
│   │   └── services/          # PDF processor, chunker, AIProvider/Gemini, VectorStore, RAGService
│   ├── tests/                 # Pytest unit and API tests
│   └── requirements.txt
├── scripts/
│   ├── atlas-vector-index.json
│   └── setup_atlas_index.py
├── docs/
│   └── API.md
├── assets/                    # Directory reserved for genuine application screenshots
├── .env.example
└── README.md
```

---

## Local Installation

### Prerequisites

- **Node.js** (v20 LTS or newer) and **npm**
- **Python** (3.11+)
- **MongoDB Atlas** cluster (M0 free tier or higher supports Atlas Vector Search)
- **Google Gemini API key**

### 1. Clone and Configure Environment Variables

Copy each example file to `.env` in its service directory:

```bash
cp backend/.env.example backend/.env
cp ai-service/.env.example ai-service/.env
cp frontend/.env.example frontend/.env
```

Fill in your real `MONGODB_URI`, `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN` (must match between `backend/.env` and `ai-service/.env`), and `GEMINI_API_KEY`.

### 2. Install Dependencies

```bash
# Backend
cd backend && npm install

# Frontend
cd ../frontend && npm install

# AI Service
cd ../ai-service
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

---

### 3. Install Tesseract OCR on Windows (for Scanned / Image-Only PDFs)

Text-based PDFs work without Tesseract. To enable local OCR fallback for scanned PDFs:

```powershell
winget install --id tesseract-ocr.tesseract --accept-package-agreements --accept-source-agreements
```

Or download the official Windows installer from [UB-Mannheim Tesseract](https://github.com/UB-Mannheim/tesseract/releases) and install to `C:\Program Files\Tesseract-OCR` (or set `TESSERACT_CMD` in `ai-service/.env` if installed elsewhere). Verify installation with:

```powershell
"C:\Program Files\Tesseract-OCR\tesseract.exe" --version
```

---

## Environment Variables

| Variable | Service | Description |
| --- | --- | --- |
| `MONGODB_URI` | Backend, AI Service | MongoDB Atlas connection string |
| `MONGODB_DB_NAME` | Backend, AI Service | Database name (default `rag_document_chat`) |
| `ATLAS_VECTOR_INDEX_NAME` | AI Service | Atlas Vector Search index name (default `vector_index`) |
| `JWT_SECRET` | Backend | Secret used to sign HttpOnly JWT cookies |
| `JWT_EXPIRES_IN` | Backend | JWT lifetime (default `7d`) |
| `INTERNAL_SERVICE_TOKEN` | Backend, AI Service | Shared secret sent in `X-Internal-Token` header |
| `AI_SERVICE_URL` | Backend | FastAPI base URL (default `http://127.0.0.1:8000`) |
| `FRONTEND_URL` | Backend | Allowed CORS origin (default `http://localhost:5173`) |
| `PORT` | Backend | Express server port (default `5000`) |
| `MAX_UPLOAD_SIZE_MB` | Backend | Max PDF upload size in MB (default `10`) |
| `UPLOAD_STORAGE_DIR` | Backend | Private disk directory for uploaded PDFs |
| `GEMINI_API_KEY` | AI Service | Google Gemini API key |
| `GEMINI_CHAT_MODEL` | AI Service | Chat generation model (e.g. `gemini-2.5-flash`) |
| `GEMINI_EMBEDDING_MODEL` | AI Service | Embedding model (e.g. `gemini-embedding-001`) |
| `EMBEDDING_DIMENSIONS` | AI Service | Embedding vector length matching Atlas index (`768`) |
| `CHUNK_SIZE` | AI Service | Max characters per chunk (default `1000`) |
| `CHUNK_OVERLAP` | AI Service | Word-aligned overlap in characters (default `200`) |
| `TOP_K_RESULTS` | AI Service | Max passages retrieved per query (default `5`) |
| `MIN_SIMILARITY_SCORE` | AI Service | Minimum vector similarity threshold (default `0.35`) |
| `OCR_ENABLED` | AI Service | Enable Tesseract OCR fallback for scanned pages (default `true`) |
| `OCR_DPI` | AI Service | Grayscale render DPI for OCR pages (default `200`) |
| `OCR_LANGUAGE` | AI Service | Tesseract language code (default `eng`) |
| `OCR_PAGE_TIMEOUT_SECONDS` | AI Service | Per-page OCR timeout in seconds (default `25`) |
| `OCR_MAX_PAGES` | AI Service | Max scanned pages OCR'd per PDF (default `60`) |
| `TESSERACT_CMD` | AI Service | Optional explicit path to `tesseract.exe` |
| `VITE_API_BASE_URL` | Frontend | Backend URL for Vite dev proxy / production build |

---

## MongoDB Atlas & Vector Search Setup

1. Create a cluster in [MongoDB Atlas](https://www.mongodb.com/atlas) and configure a database user + IP access list.
2. Create the database `rag_document_chat` (or your configured `MONGODB_DB_NAME`) and the `document_chunks` collection.
3. Create the Vector Search index named `vector_index` on `document_chunks`:
   - **Option A (Automated script)**:
     ```bash
     ai-service\.venv\Scripts\python.exe scripts\setup_atlas_index.py
     ```
   - **Option B (Atlas UI)**: Navigate to **Atlas Search → Create Search Index → JSON Editor**, select `rag_document_chat.document_chunks`, name it `vector_index`, and paste `scripts/atlas-vector-index.json`:
     ```json
     {
       "fields": [
         {
           "type": "vector",
           "path": "embedding",
           "numDimensions": 768,
           "similarity": "cosine"
         },
         { "type": "filter", "path": "userId" },
         { "type": "filter", "path": "documentId" }
       ]
     }
     ```
4. Wait until the index status in Atlas changes from **Building** to **Active / Ready**. Ensure `numDimensions` matches `EMBEDDING_DIMENSIONS`.

---

## AI Provider Configuration

The AI layer is abstracted behind `AIProvider` in `ai-service/app/services/llm_provider.py`, with `GeminiProvider` (`google-genai`) enabled by default (`AI_PROVIDER=gemini`). Model names (`GEMINI_CHAT_MODEL`, `GEMINI_EMBEDDING_MODEL`) and output dimensions (`EMBEDDING_DIMENSIONS`) are read from environment variables so providers or models can be swapped cleanly without changing the RAG pipeline.

---

## Running All Three Services

### Quick Start (Windows PowerShell)

```powershell
.\start-dev.ps1
```

Open `http://localhost:5173`. Stop all tracked dev services cleanly with:

```powershell
.\stop-dev.ps1
```

### Manual Startup (Three Terminals)

Open three terminals from `rag-document-chat/`:

1. **FastAPI AI Service** (`http://127.0.0.1:8000`):
   ```bash
   cd ai-service
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. **Express Backend Gateway** (`http://localhost:5000`):
   ```bash
   cd backend
   npm run dev
   ```
3. **React Vite Frontend** (`http://localhost:5173`):
   ```bash
   cd frontend
   npm run dev
   ```

---

## Testing Instructions

All automated unit and route tests use isolated test doubles (in-memory models, fake AI provider, in-memory vector store) so they run without external MongoDB Atlas or Gemini API credentials:

```bash
# AI Service (Pytest)
cd ai-service
.\.venv\Scripts\python.exe -m pytest -v

# Backend API (Vitest + Supertest)
cd backend
npm test

# Frontend (Vitest + React Testing Library)
cd frontend
npm test
```

---

## API Documentation

See [docs/API.md](docs/API.md) for the complete Express REST + SSE endpoint reference and internal FastAPI contract.

---

## Screenshots

Add genuine screenshots to `assets/` before publishing:

- `assets/chat-citations.png` — *Streamed RAG answer with clickable `[1]` page citations and PDF modal (placeholder)*
- `assets/documents-ocr.png` — *PDF upload queue showing text and scanned/OCR document processing (placeholder)*

---

## Security Considerations

- **HttpOnly JWT Cookies + CSRF**: Access tokens are stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production) and never placed in `localStorage`. Mutating endpoints verify a double-submit `X-CSRF-Token` header with constant-time comparison.
- **Internal Service Protection**: FastAPI `/internal/*` endpoints reject requests without a matching `X-Internal-Token` using `hmac.compare_digest`.
- **Upload Hardening**: Files are validated by `%PDF-` header magic bytes, non-empty checks, size limits, and SHA-256 deduplication, and stored outside public directories.
- **Prompt Injection Mitigation**: Retrieved PDF passages are enclosed in `<document_excerpt>` tags and explicitly marked as untrusted source data in system instructions.
- **Pre-Retrieval Authorization**: Vector search filters by `userId` and owned `documentId` inside `$vectorSearch` and double-checks ownership in application code.

---

## Known Limitations

- **Scanned PDFs Require Local Tesseract Binary**: Page-level OCR fallback uses PyMuPDF grayscale rendering + Tesseract (`OCR_DPI=200`, `OCR_MAX_PAGES=60`). Very low-resolution scans or handwriting may reduce accuracy, and `tesseract.exe` must be installed on the host.
- **Atlas Vector Search Requirement**: Vector retrieval requires a MongoDB Atlas cluster (or Atlas Local) with an active Vector Search index; standard standalone `mongod` does not execute `$vectorSearch`.
- **Local Disk Storage**: Uploaded PDFs are stored on the Express server's private local filesystem (`UPLOAD_STORAGE_DIR`), so multi-instance horizontal scaling would require migrating file storage to S3 or GCS.

---

## Future Improvements

- Optional OCR pipeline fallback for scanned PDFs.
- Object storage adapter (S3 / Google Cloud Storage) for uploaded PDFs.
- Hybrid keyword + vector search ranking and citation snippet highlighting inside the PDF viewer.
- Additional `AIProvider` implementations (e.g., OpenAI, Anthropic, or Vertex AI).

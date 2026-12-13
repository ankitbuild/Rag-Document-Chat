# API Reference

All browser-facing endpoints are served by the Express API gateway (`/api/*`). Authentication uses `HttpOnly` JWT cookies (`access_token`) paired with a `csrf_token` cookie and `X-CSRF-Token` header on mutating requests.

---

## Authentication

### `POST /api/auth/register`
Create a new user account and establish an authenticated session.

- **Body**: `{ "name": "Alex Rivera", "email": "alex@example.com", "password": "Password123!" }`
- **Response `201`**: `{ "user": { "id", "name", "email", "createdAt" }, "csrfToken": "..." }`

### `POST /api/auth/login`
Authenticate an existing user.

- **Body**: `{ "email": "alex@example.com", "password": "Password123!" }`
- **Response `200`**: `{ "user": { ... }, "csrfToken": "..." }`

### `POST /api/auth/logout`
Clear authentication and CSRF cookies. Requires authentication + CSRF header.

### `GET /api/auth/me`
Return the currently authenticated user profile. Requires authentication.

### `GET /api/auth/csrf`
Ensure a `csrf_token` cookie is set and return `{ "csrfToken": "..." }`.

---

## Documents

All document routes require authentication and scope resources strictly to `req.user.id`.

### `POST /api/documents/upload`
Upload one or more PDF files (`multipart/form-data`, field name `files`, max 10 files, default 10 MB per file).

- Validates `%PDF-` signature, non-empty size, and per-user SHA-256 duplicates.
- **Response `202`** (or `201` with `?sync=true`): `{ "documents": [...], "rejected": [...] }`

### `GET /api/documents`
List all PDFs owned by the authenticated user.

### `GET /api/documents/:id`
Fetch metadata and processing status for a single document.

### `PATCH /api/documents/:id`
Toggle whether a document is selected for RAG queries.
- **Body**: `{ "selected": true }`

### `GET /api/documents/:id/file`
Stream the authorized PDF inline (`Content-Type: application/pdf`, `Content-Disposition: inline`) for viewing or navigating to `#page=N`.

### `DELETE /api/documents/:id`
Delete the document record, local PDF file, and all associated `document_chunks` vectors in the AI service.

---

## Conversations

All conversation routes require authentication and scope resources strictly to `req.user.id`.

- `POST /api/conversations` — Create a conversation (`{ "title"?: string, "documentIds"?: string[] }`)
- `GET /api/conversations` — List user conversations ordered by `updatedAt` descending
- `GET /api/conversations/:id` — Get conversation metadata and ordered `messages`
- `PATCH /api/conversations/:id` — Rename conversation (`{ "title": string }`)
- `DELETE /api/conversations/:id` — Delete conversation and all its messages

---

## Chat Streaming

### `POST /api/chat/stream`
Ask a question grounded in the user's selected ready PDFs and stream the response over Server-Sent Events (`text/event-stream`).

- **Body**: `{ "conversationId"?: string, "question": string, "documentIds"?: string[] }`
- **SSE Events**:
  - `event: meta` → `{ "conversationId", "conversationTitle", "userMessageId" }`
  - `event: token` → `{ "text": "..." }`
  - `event: done` → `{ "conversationId", "messageId", "answer", "citations": [...], "insufficientEvidence": boolean }`
  - `event: error` → `{ "message": "..." }`

---

## System

### `GET /api/health`
Returns Express, MongoDB connection state, and FastAPI AI service reachability.

---

## FastAPI Internal Endpoints

Authenticated via `X-Internal-Token` matching `INTERNAL_SERVICE_TOKEN`:

- `GET /health` — Public liveness status
- `POST /internal/process-document` — Extract, chunk, embed, and idempotently store PDF chunks
- `POST /internal/search` — Embed query and execute Atlas `$vectorSearch` filtered by `userId` and `documentIds`
- `POST /internal/chat/stream` — Stream grounded RAG answer + validated citations via SSE
- `DELETE /internal/documents/{document_id}?user_id=...` — Remove all vector chunks for a user's document

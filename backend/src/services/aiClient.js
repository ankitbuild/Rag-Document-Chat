import fs from "fs/promises";
import { config } from "../config/env.js";

function authHeaders(extra = {}) {
  return {
    "X-Internal-Token": config.internalServiceToken,
    ...extra,
  };
}

export function createAiClient(baseUrl = config.aiServiceUrl) {
  return {
    async checkHealth() {
      const response = await fetch(`${baseUrl}/health`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) {
        throw new Error(`AI service health check failed (${response.status})`);
      }
      return response.json();
    },

    async processDocument({ filePath, userId, documentId, filename }) {
      const fileBuffer = await fs.readFile(filePath);
      const form = new FormData();
      form.append("file", new Blob([fileBuffer], { type: "application/pdf" }), filename);
      form.append("user_id", String(userId));
      form.append("document_id", String(documentId));
      form.append("filename", filename);

      const response = await fetch(`${baseUrl}/internal/process-document`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
        signal: AbortSignal.timeout(300000),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = payload?.detail || `AI processing failed with status ${response.status}.`;
        const err = new Error(detail);
        err.statusCode = response.status;
        throw err;
      }

      return payload;
    },

    async deleteDocumentVectors({ userId, documentId }) {
      const url = `${baseUrl}/internal/documents/${encodeURIComponent(
        documentId
      )}?user_id=${encodeURIComponent(userId)}`;

      const response = await fetch(url, {
        method: "DELETE",
        headers: authHeaders(),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.detail || `Failed to delete vectors (${response.status}).`);
      }
      return response.json();
    },

    async openChatStream({ userId, documentIds, question, history, signal }) {
      const response = await fetch(`${baseUrl}/internal/chat/stream`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          user_id: String(userId),
          document_ids: documentIds.map(String),
          question,
          history,
        }),
        signal,
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        const err = new Error(payload?.detail || `AI streaming failed (${response.status}).`);
        err.statusCode = response.status;
        throw err;
      }

      return response;
    },
  };
}

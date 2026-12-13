import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { extractCookieValue, setupInMemoryModels } from "./inMemoryModels.js";

const SAMPLE_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF");

async function registerUser(app, email, name) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/register").send({
    name,
    email,
    password: "Password123!",
  });
  const csrf = extractCookieValue(res.headers["set-cookie"], "csrf_token");
  return { agent, csrf, user: res.body.user };
}

describe("PDF upload validation, ownership isolation, and deletion", () => {
  let stores;
  let tempDir;
  let aiClient;
  let app;

  beforeEach(async () => {
    stores = setupInMemoryModels();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "rag-doc-test-"));
    aiClient = {
      checkHealth: vi.fn(async () => ({ status: "ok" })),
      processDocument: vi.fn(async () => ({ page_count: 2, chunk_count: 5 })),
      deleteDocumentVectors: vi.fn(async () => ({ deleted_chunks: 5 })),
      openChatStream: vi.fn(),
    };
    app = createApp({ aiClient, storageDir: tempDir });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    stores.resetAll();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("rejects non-PDF files even with .pdf extension and rejects empty files", async () => {
    const { agent, csrf } = await registerUser(app, "u1@example.com", "User One");

    const fakePdf = await agent
      .post("/api/documents/upload")
      .set("X-CSRF-Token", csrf)
      .attach("files", Buffer.from("<html>not a pdf</html>"), "malicious.pdf");
    expect(fakePdf.status).toBe(400);
    expect(fakePdf.body.error).toMatch(/Invalid file format/i);

    const emptyPdf = await agent
      .post("/api/documents/upload")
      .set("X-CSRF-Token", csrf)
      .attach("files", Buffer.alloc(0), "empty.pdf");
    expect(emptyPdf.status).toBe(400);
    expect(emptyPdf.body.error).toMatch(/empty/i);
  });

  it("rejects duplicate PDFs for the same user and stores valid PDFs", async () => {
    const { agent, csrf } = await registerUser(app, "u2@example.com", "User Two");

    const first = await agent
      .post("/api/documents/upload?sync=true")
      .set("X-CSRF-Token", csrf)
      .attach("files", SAMPLE_PDF, "report.pdf");
    expect(first.status).toBe(201);
    expect(first.body.documents).toHaveLength(1);
    expect(first.body.documents[0].status).toBe("ready");
    expect(first.body.documents[0].pageCount).toBe(2);

    const duplicate = await agent
      .post("/api/documents/upload")
      .set("X-CSRF-Token", csrf)
      .attach("files", SAMPLE_PDF, "report-copy.pdf");
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatch(/Duplicate upload/i);
  });

  it("enforces strict per-user document isolation and cleans up vectors on delete", async () => {
    const userA = await registerUser(app, "a@example.com", "User A");
    const userB = await registerUser(app, "b@example.com", "User B");

    const upload = await userA.agent
      .post("/api/documents/upload?sync=true")
      .set("X-CSRF-Token", userA.csrf)
      .attach("files", SAMPLE_PDF, "private.pdf");

    const docId = upload.body.documents[0].id;

    // User B cannot view, download, or delete User A's document
    const getB = await userB.agent.get(`/api/documents/${docId}`);
    expect(getB.status).toBe(404);

    const fileB = await userB.agent.get(`/api/documents/${docId}/file`);
    expect(fileB.status).toBe(404);

    const delB = await userB.agent
      .delete(`/api/documents/${docId}`)
      .set("X-CSRF-Token", userB.csrf);
    expect(delB.status).toBe(404);

    // User A can toggle selection and stream the PDF inline
    const toggleA = await userA.agent
      .patch(`/api/documents/${docId}`)
      .set("X-CSRF-Token", userA.csrf)
      .send({ selected: false });
    expect(toggleA.status).toBe(200);
    expect(toggleA.body.document.selected).toBe(false);

    const fileA = await userA.agent.get(`/api/documents/${docId}/file`);
    expect(fileA.status).toBe(200);
    expect(fileA.headers["content-type"]).toContain("application/pdf");

    // User A can delete and triggers vector cleanup
    const delA = await userA.agent
      .delete(`/api/documents/${docId}`)
      .set("X-CSRF-Token", userA.csrf);
    expect(delA.status).toBe(200);
    expect(aiClient.deleteDocumentVectors).toHaveBeenCalledWith({
      userId: userA.user.id,
      documentId: docId,
    });
  });
});

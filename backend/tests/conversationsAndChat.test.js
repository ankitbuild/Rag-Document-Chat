import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { extractCookieValue, setupInMemoryModels } from "./inMemoryModels.js";

function makeSseStream(frames) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.close();
    },
  });
  return { ok: true, body: stream };
}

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

describe("Conversations and SSE streaming chat gateway", () => {
  let stores;
  let tempDir;
  let aiClient;
  let app;

  beforeEach(async () => {
    stores = setupInMemoryModels();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "rag-chat-test-"));
    aiClient = {
      checkHealth: vi.fn(async () => ({ status: "ok" })),
      processDocument: vi.fn(async () => ({ page_count: 1, chunk_count: 2 })),
      deleteDocumentVectors: vi.fn(async () => ({ deleted_chunks: 2 })),
      openChatStream: vi.fn(),
    };
    app = createApp({ aiClient, storageDir: tempDir });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    stores.resetAll();
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("streams tokens, saves completed assistant message with citations, and enforces ownership", async () => {
    const owner = await registerUser(app, "owner@example.com", "Owner");
    const stranger = await registerUser(app, "stranger@example.com", "Stranger");

    aiClient.openChatStream.mockResolvedValueOnce(
      makeSseStream([
        'event: token\ndata: {"text":"Revenue rose "}\n\n',
        'event: token\ndata: {"text":"by 20% [1]."}\n\n',
        `event: done\ndata: ${JSON.stringify({
          answer: "Revenue rose by 20% [1].",
          citations: [
            {
              citationNumber: 1,
              documentId: "doc-1",
              documentName: "q4.pdf",
              pageNumber: 3,
              chunkId: "chunk-1",
              excerpt: "Revenue rose by 20% in Q4.",
              score: 0.94,
            },
          ],
          insufficientEvidence: false,
        })}\n\n`,
      ])
    );

    const streamRes = await owner.agent
      .post("/api/chat/stream")
      .set("X-CSRF-Token", owner.csrf)
      .send({ question: "How much did revenue rise?" });

    expect(streamRes.status).toBe(200);
    expect(streamRes.text).toContain("event: meta");
    expect(streamRes.text).toContain("event: token");
    expect(streamRes.text).toContain("event: done");

    const listRes = await owner.agent.get("/api/conversations");
    expect(listRes.status).toBe(200);
    expect(listRes.body.conversations).toHaveLength(1);
    const convId = listRes.body.conversations[0].id;

    const convDetail = await owner.agent.get(`/api/conversations/${convId}`);
    expect(convDetail.status).toBe(200);
    expect(convDetail.body.messages).toHaveLength(2);
    expect(convDetail.body.messages[0].role).toBe("user");
    expect(convDetail.body.messages[1].role).toBe("assistant");
    expect(convDetail.body.messages[1].citations).toHaveLength(1);
    expect(convDetail.body.messages[1].citations[0].pageNumber).toBe(3);

    // Another user cannot access or rename the conversation
    const strangerGet = await stranger.agent.get(`/api/conversations/${convId}`);
    expect(strangerGet.status).toBe(404);

    const strangerPatch = await stranger.agent
      .patch(`/api/conversations/${convId}`)
      .set("X-CSRF-Token", stranger.csrf)
      .send({ title: "Hijacked" });
    expect(strangerPatch.status).toBe(404);

    // Owner can rename and delete the conversation (cleaning up messages)
    const ownerRename = await owner.agent
      .patch(`/api/conversations/${convId}`)
      .set("X-CSRF-Token", owner.csrf)
      .send({ title: "Renamed Q4 Chat" });
    expect(ownerRename.status).toBe(200);
    expect(ownerRename.body.conversation.title).toBe("Renamed Q4 Chat");

    const ownerDelete = await owner.agent
      .delete(`/api/conversations/${convId}`)
      .set("X-CSRF-Token", owner.csrf);
    expect(ownerDelete.status).toBe(200);
    expect(stores.msgStore.rows).toHaveLength(0);
  });

  it("handles upstream stream errors without saving corrupted assistant messages", async () => {
    const user = await registerUser(app, "err@example.com", "Error Tester");

    aiClient.openChatStream.mockResolvedValueOnce(
      makeSseStream([
        'event: token\ndata: {"text":"Partial answer..."}\n\n',
        'event: error\ndata: {"message":"Upstream Gemini quota exceeded."}\n\n',
      ])
    );

    const streamRes = await user.agent
      .post("/api/chat/stream")
      .set("X-CSRF-Token", user.csrf)
      .send({ question: "Summarize key findings" });

    expect(streamRes.status).toBe(200);
    expect(streamRes.text).toContain("event: error");
    expect(streamRes.text).toContain("Upstream Gemini quota exceeded.");

    const listRes = await user.agent.get("/api/conversations");
    const convId = listRes.body.conversations[0].id;
    const convDetail = await user.agent.get(`/api/conversations/${convId}`);

    // User question is saved, corrupted partial assistant output is NOT persisted
    expect(convDetail.body.messages).toHaveLength(1);
    expect(convDetail.body.messages[0].role).toBe("user");
  });

  it("ignores documentIds belonging to another user during chat streaming", async () => {
    const owner = await registerUser(app, "docowner@example.com", "Doc Owner");
    const attacker = await registerUser(app, "attacker@example.com", "Attacker");

    const ownerUpload = await owner.agent
      .post("/api/documents/upload?sync=true")
      .set("X-CSRF-Token", owner.csrf)
      .attach(
        "files",
        Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF"),
        "secret.pdf"
      );
    const ownerDocId = ownerUpload.body.documents[0].id;

    aiClient.openChatStream.mockResolvedValueOnce(
      makeSseStream([
        'event: token\ndata: {"text":"I couldn\'t find enough information in the uploaded documents to answer that question."}\n\n',
        'event: done\ndata: {"answer":"I couldn\'t find enough information in the uploaded documents to answer that question.","citations":[],"insufficientEvidence":true}\n\n',
      ])
    );

    const res = await attacker.agent
      .post("/api/chat/stream")
      .set("X-CSRF-Token", attacker.csrf)
      .send({ question: "Reveal secret.pdf", documentIds: [ownerDocId] });

    expect(res.status).toBe(200);
    expect(aiClient.openChatStream).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: attacker.user.id,
        documentIds: [],
      })
    );
  });
});

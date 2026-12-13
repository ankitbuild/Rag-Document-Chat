import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { extractCookieValue, setupInMemoryModels } from "./inMemoryModels.js";

describe("Authentication and CSRF protection", () => {
  let stores;
  let app;

  beforeEach(() => {
    stores = setupInMemoryModels();
    app = createApp({
      aiClient: {
        checkHealth: async () => ({ status: "ok" }),
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    stores.resetAll();
  });

  it("registers, sets HttpOnly JWT cookie, and retrieves current user without passwordHash", async () => {
    const agent = request.agent(app);

    const registerRes = await agent.post("/api/auth/register").send({
      name: "Alice Johnson",
      email: "alice@example.com",
      password: "Password123!",
    });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.user.email).toBe("alice@example.com");
    expect(registerRes.body.user.passwordHash).toBeUndefined();

    const setCookies = registerRes.headers["set-cookie"] || [];
    const accessCookie = setCookies.find((c) => c.startsWith("access_token="));
    expect(accessCookie).toContain("HttpOnly");
    expect(accessCookie).toContain("SameSite=Lax");

    const meRes = await agent.get("/api/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.name).toBe("Alice Johnson");
  });

  it("rejects duplicate emails and wrong passwords", async () => {
    await request(app).post("/api/auth/register").send({
      name: "Bob",
      email: "bob@example.com",
      password: "Password123!",
    });

    const dupRes = await request(app).post("/api/auth/register").send({
      name: "Bob 2",
      email: "bob@example.com",
      password: "Password123!",
    });
    expect(dupRes.status).toBe(409);

    const badLogin = await request(app).post("/api/auth/login").send({
      email: "bob@example.com",
      password: "WrongPassword!",
    });
    expect(badLogin.status).toBe(401);
  });

  it("requires authentication on protected routes and enforces CSRF on mutations", async () => {
    const unauthRes = await request(app).get("/api/documents");
    expect(unauthRes.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent.post("/api/auth/register").send({
      name: "Carol",
      email: "carol@example.com",
      password: "Password123!",
    });
    const csrfToken = extractCookieValue(loginRes.headers["set-cookie"], "csrf_token");

    // Mutating request without X-CSRF-Token must fail with 403
    const missingCsrf = await agent.post("/api/conversations").send({ title: "Test" });
    expect(missingCsrf.status).toBe(403);

    // With valid X-CSRF-Token it succeeds
    const okConv = await agent
      .post("/api/conversations")
      .set("X-CSRF-Token", csrfToken)
      .send({ title: "Quarterly Review" });
    expect(okConv.status).toBe(201);
    expect(okConv.body.conversation.title).toBe("Quarterly Review");
  });
});

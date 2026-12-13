import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import { config } from "./config/env.js";
import { verifyCsrf } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createChatRouter } from "./routes/chatRoutes.js";
import { createConversationRouter } from "./routes/conversationRoutes.js";
import { createDocumentRouter } from "./routes/documentRoutes.js";
import { createAiClient } from "./services/aiClient.js";

export function createApp({
  aiClient = createAiClient(),
  storageDir = config.uploadStorageDir,
} = {}) {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use(
    cors({
      origin: config.frontendUrl,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));

  // Minimal request logger without sensitive headers, cookies, or request bodies.
  if (!config.isTest) {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on("finish", () => {
        const ms = Date.now() - start;
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
      });
      next();
    });
  }

  app.get("/api/health", async (_req, res) => {
    let aiServiceStatus = "unreachable";
    try {
      const aiHealth = await aiClient.checkHealth();
      aiServiceStatus = aiHealth?.status === "ok" ? "ok" : "degraded";
    } catch {
      aiServiceStatus = "unreachable";
    }

    const dbReady = mongoose.connection.readyState === 1;
    res.status(200).json({
      status: "ok",
      service: "rag-backend-api",
      database: dbReady ? "connected" : "disconnected",
      aiService: aiServiceStatus,
      maxUploadSizeMb: config.maxUploadSizeMb,
    });
  });

  app.use(verifyCsrf);

  app.use("/api/auth", createAuthRouter());
  app.use("/api/documents", createDocumentRouter({ aiClient, storageDir }));
  app.use("/api/conversations", createConversationRouter());
  app.use("/api/chat", createChatRouter({ aiClient }));

  app.use((_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  app.use(errorHandler);

  return app;
}

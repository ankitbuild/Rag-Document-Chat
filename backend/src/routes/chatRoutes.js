import { Router } from "express";
import { z } from "zod";
import { createChatController } from "../controllers/chatController.js";
import { requireAuth } from "../middleware/auth.js";
import { aiRateLimiter } from "../middleware/rateLimiters.js";
import { validateBody } from "../middleware/validate.js";

const chatStreamSchema = z.object({
  conversationId: z.string().min(1).optional(),
  question: z
    .string()
    .trim()
    .min(1, "Please enter a question.")
    .max(4000, "Question must be 4000 characters or fewer."),
  documentIds: z.array(z.string().min(1)).optional(),
});

export function createChatRouter({ aiClient }) {
  const router = Router();
  const controller = createChatController({ aiClient });

  router.post(
    "/stream",
    requireAuth,
    aiRateLimiter,
    validateBody(chatStreamSchema),
    controller.streamChat
  );

  return router;
}

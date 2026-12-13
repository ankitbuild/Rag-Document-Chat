import { Router } from "express";
import { z } from "zod";
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  renameConversation,
} from "../controllers/conversationController.js";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";

const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(140).optional(),
  documentIds: z.array(z.string().min(1)).optional(),
});

const renameConversationSchema = z.object({
  title: z.string().trim().min(1, "Title cannot be empty.").max(140),
});

export function createConversationRouter() {
  const router = Router();
  router.use(requireAuth);

  router.post("/", validateBody(createConversationSchema), createConversation);
  router.get("/", listConversations);
  router.get("/:id", getConversation);
  router.patch("/:id", validateBody(renameConversationSchema), renameConversation);
  router.delete("/:id", deleteConversation);

  return router;
}

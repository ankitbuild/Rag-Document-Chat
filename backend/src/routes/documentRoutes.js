import crypto from "crypto";
import path from "path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { config } from "../config/env.js";
import { createDocumentController } from "../controllers/documentController.js";
import { requireAuth } from "../middleware/auth.js";
import { aiRateLimiter } from "../middleware/rateLimiters.js";
import { validateBody } from "../middleware/validate.js";
import { ensureDirExists, getUserUploadDir } from "../services/storage.js";

const selectionSchema = z.object({
  selected: z.boolean(),
});

export function createDocumentRouter({ aiClient, storageDir = config.uploadStorageDir }) {
  const router = Router();
  const controller = createDocumentController({ aiClient, storageDir });

  const storage = multer.diskStorage({
    destination(req, _file, cb) {
      const dir = getUserUploadDir(req.user.id, storageDir);
      ensureDirExists(dir)
        .then(() => cb(null, dir))
        .catch((err) => cb(err));
    },
    filename(_req, file, cb) {
      const ext = path.extname(file.originalname).toLowerCase() === ".pdf" ? ".pdf" : ".pdf";
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: config.maxUploadBytes,
      files: 10,
    },
  });

  router.use(requireAuth);

  router.post(
    "/upload",
    aiRateLimiter,
    upload.array("files", 10),
    controller.uploadDocuments
  );
  router.get("/", controller.listDocuments);
  router.get("/:id", controller.getDocument);
  router.patch("/:id", validateBody(selectionSchema), controller.updateDocumentSelection);
  router.get("/:id/file", controller.streamDocumentFile);
  router.delete("/:id", controller.deleteDocument);

  return router;
}

import multer from "multer";
import { config } from "../config/env.js";

export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        error: `File exceeds the maximum allowed size of ${config.maxUploadSizeMb} MB.`,
      });
    }
    if (err.code === "LIMIT_FILE_COUNT") {
      return res.status(400).json({ error: "Too many files uploaded in a single request." });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }

  if (err?.name === "CastError") {
    return res.status(400).json({ error: "Invalid resource identifier format." });
  }

  if (err?.code === 11000) {
    return res.status(409).json({ error: "Resource already exists." });
  }

  const statusCode = err?.statusCode || 500;
  const message =
    statusCode >= 500 && config.isProduction
      ? "Internal server error."
      : err?.message || "Internal server error.";

  if (statusCode >= 500 && !config.isTest) {
    console.error("Unhandled backend error:", err);
  }

  return res.status(statusCode).json({ error: message });
}

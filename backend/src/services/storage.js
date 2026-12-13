import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { config } from "../config/env.js";

const PDF_MAGIC_PREFIX = Buffer.from("%PDF-");

export function sanitizeFilename(filename) {
  const base = path.basename(filename || "document.pdf");
  return base.replace(/[^\w.\- ()]/g, "_").slice(0, 180) || "document.pdf";
}

export function getUserUploadDir(userId, baseDir = config.uploadStorageDir) {
  const safeUserId = String(userId).replace(/[^a-zA-Z0-9_-]/g, "");
  return path.join(baseDir, safeUserId);
}

export function resolveStoredFilePath(userId, storedFilename, baseDir = config.uploadStorageDir) {
  const userDir = getUserUploadDir(userId, baseDir);
  const fullPath = path.resolve(userDir, path.basename(storedFilename));
  if (!fullPath.startsWith(path.resolve(userDir))) {
    throw new Error("Invalid storage path.");
  }
  return fullPath;
}

export async function ensureDirExists(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

export function hasPdfSignature(buffer) {
  if (!buffer || buffer.length < PDF_MAGIC_PREFIX.length) {
    return false;
  }
  const trimmed = buffer.subarray(0, 64).toString("latin1").trimStart();
  return trimmed.startsWith("%PDF-");
}

export async function inspectUploadedPdf(filePath) {
  const handle = await fs.open(filePath, "r");
  try {
    const stat = await handle.stat();
    if (stat.size === 0) {
      return { valid: false, reason: "The uploaded PDF file is empty." };
    }
    const headerBuf = Buffer.alloc(64);
    const { bytesRead } = await handle.read(headerBuf, 0, 64, 0);
    if (!hasPdfSignature(headerBuf.subarray(0, bytesRead))) {
      return {
        valid: false,
        reason: "Invalid file format. Only valid PDF files are accepted.",
      };
    }
  } finally {
    await handle.close();
  }

  const fileBytes = await fs.readFile(filePath);
  const fileHash = crypto.createHash("sha256").update(fileBytes).digest("hex");
  return { valid: true, fileHash, fileSize: fileBytes.length };
}

export async function removeFileSafe(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if (err.code !== "ENOENT") {
      console.warn("Could not remove file:", filePath, err.message);
    }
  }
}

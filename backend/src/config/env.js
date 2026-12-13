import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, "../..");

dotenv.config({ path: path.join(backendRoot, ".env") });

const nodeEnv = process.env.NODE_ENV || "development";
const maxUploadSizeMb = Number(process.env.MAX_UPLOAD_SIZE_MB || 10);

export const config = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  isTest: nodeEnv === "test",
  port: Number(process.env.PORT || 5000),
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5173",
  mongodbUri: process.env.MONGODB_URI || "",
  mongodbDbName: process.env.MONGODB_DB_NAME || "rag_document_chat",
  jwtSecret:
    process.env.JWT_SECRET ||
    (nodeEnv === "test" ? "test-jwt-secret-must-be-long-enough-1234" : ""),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  maxUploadSizeMb: Number.isFinite(maxUploadSizeMb) && maxUploadSizeMb > 0 ? maxUploadSizeMb : 10,
  maxUploadBytes:
    (Number.isFinite(maxUploadSizeMb) && maxUploadSizeMb > 0 ? maxUploadSizeMb : 10) * 1024 * 1024,
  uploadStorageDir: path.resolve(
    backendRoot,
    process.env.UPLOAD_STORAGE_DIR || "./storage/uploads"
  ),
  aiServiceUrl: (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, ""),
  internalServiceToken:
    process.env.INTERNAL_SERVICE_TOKEN ||
    (nodeEnv === "test" ? "test-internal-secret" : ""),
};

function isPlaceholderSecret(value) {
  if (!value) return true;
  const lower = value.toLowerCase();
  return (
    lower.startsWith("replace-with") ||
    lower.startsWith("your_") ||
    lower.startsWith("your-") ||
    lower.includes("your_generated_secret") ||
    lower.includes("changeme") ||
    lower.includes("<")
  );
}

export function validateRuntimeConfig() {
  if (isPlaceholderSecret(config.jwtSecret) || config.jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be configured with a strong secret (32+ chars) in backend/.env");
  }
  if (isPlaceholderSecret(config.internalServiceToken) || config.internalServiceToken.length < 24) {
    throw new Error("INTERNAL_SERVICE_TOKEN must be configured in backend/.env");
  }
  if (!config.mongodbUri || isPlaceholderSecret(config.mongodbUri)) {
    throw new Error("MONGODB_URI must be configured with a valid MongoDB Atlas URI in backend/.env");
  }
}

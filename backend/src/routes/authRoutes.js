import { Router } from "express";
import { z } from "zod";
import {
  getCsrfToken,
  getCurrentUser,
  login,
  logout,
  register,
} from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import { authRateLimiter } from "../middleware/rateLimiters.js";
import { validateBody } from "../middleware/validate.js";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80),
  email: z.string().trim().email("Please enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be at most 128 characters."),
});

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export function createAuthRouter() {
  const router = Router();

  router.get("/csrf", getCsrfToken);
  router.post("/register", authRateLimiter, validateBody(registerSchema), register);
  router.post("/login", authRateLimiter, validateBody(loginSchema), login);
  router.post("/logout", requireAuth, logout);
  router.get("/me", requireAuth, getCurrentUser);

  return router;
}

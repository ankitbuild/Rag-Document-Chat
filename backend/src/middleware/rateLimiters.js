import rateLimit from "express-rate-limit";
import { config } from "../config/env.js";

const skipInTests = () => config.isTest;

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  message: { error: "Too many authentication attempts. Please try again later." },
});

export const aiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: skipInTests,
  message: { error: "Rate limit exceeded for AI requests. Please slow down." },
});


import crypto from "crypto";
import jwt from "jsonwebtoken";
import { config } from "../config/env.js";

const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function getCookieOptions(httpOnly) {
  return {
    httpOnly,
    sameSite: config.isProduction ? "none" : "lax",
    secure: config.isProduction,
    path: "/",
    maxAge: COOKIE_MAX_AGE_MS,
  };
}

export function issueCsrfCookie(res, token = generateCsrfToken()) {
  res.cookie("csrf_token", token, getCookieOptions(false));
  return token;
}

export function issueAuthCookies(res, user) {
  const token = jwt.sign(
    {
      sub: String(user.id || user._id),
      email: user.email,
      name: user.name,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  res.cookie("access_token", token, getCookieOptions(true));
  return issueCsrfCookie(res);
}

export function clearAuthCookies(res) {
  const options = {
    path: "/",
    sameSite: config.isProduction ? "none" : "lax",
    secure: config.isProduction,
  };

  res.clearCookie("access_token", options);
  res.clearCookie("csrf_token", options);
}

export function requireAuth(req, res, next) {
  const token = req.cookies?.access_token;

  if (!token) {
    return res.status(401).json({
      error: "Authentication required.",
    });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);

    req.user = {
      id: String(payload.sub),
      email: payload.email,
      name: payload.name,
    };

    return next();
  } catch {
    return res.status(401).json({
      error: "Invalid or expired authentication session.",
    });
  }
}

export function verifyCsrf(req, res, next) {
  const method = req.method.toUpperCase();

  if (
    method === "GET" ||
    method === "HEAD" ||
    method === "OPTIONS"
  ) {
    return next();
  }

  // Login and registration establish a new session.
  // Enforce the configured frontend origin when present.
  if (
    req.path === "/api/auth/login" ||
    req.path === "/api/auth/register"
  ) {
    const origin = req.headers.origin;

    if (origin && origin !== config.frontendUrl) {
      return res.status(403).json({
        error: "Cross-origin request rejected.",
      });
    }

    return next();
  }

  const cookieToken = req.cookies?.csrf_token;
  const headerToken = req.headers["x-csrf-token"];

  if (!cookieToken || typeof headerToken !== "string") {
    return res.status(403).json({
      error: "Missing CSRF protection token.",
    });
  }

  const cookieBuf = Buffer.from(cookieToken);
  const headerBuf = Buffer.from(headerToken);

  if (
    cookieBuf.length !== headerBuf.length ||
    !crypto.timingSafeEqual(cookieBuf, headerBuf)
  ) {
    return res.status(403).json({
      error: "Invalid CSRF protection token.",
    });
  }

  return next();
}

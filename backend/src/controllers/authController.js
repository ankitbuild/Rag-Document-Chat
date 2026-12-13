import bcrypt from "bcryptjs";
import { User } from "../models/User.js";
import {
  clearAuthCookies,
  issueAuthCookies,
  issueCsrfCookie,
} from "../middleware/auth.js";

const BCRYPT_ROUNDS = 12;

export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });

    const csrfToken = issueAuthCookies(res, user);
    return res.status(201).json({
      user: user.toJSON(),
      csrfToken,
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const csrfToken = issueAuthCookies(res, user);
    return res.status(200).json({
      user: user.toJSON(),
      csrfToken,
    });
  } catch (err) {
    return next(err);
  }
}

export async function logout(_req, res) {
  clearAuthCookies(res);
  return res.status(200).json({ message: "Logged out successfully." });
}

export async function getCurrentUser(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      clearAuthCookies(res);
      return res.status(401).json({ error: "User account no longer exists." });
    }

    const csrfToken = req.cookies?.csrf_token || issueCsrfCookie(res);
    return res.status(200).json({
      user: user.toJSON(),
      csrfToken,
    });
  } catch (err) {
    return next(err);
  }
}

export function getCsrfToken(req, res) {
  const csrfToken = req.cookies?.csrf_token || issueCsrfCookie(res);
  return res.status(200).json({ csrfToken });
}

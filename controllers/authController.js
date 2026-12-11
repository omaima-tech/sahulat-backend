import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Wallet from "../models/Wallet.js";
import Session from "../models/Session.js";
import {
  clearSessionCookie,
  createUserSession,
  extractToken,
  getJwtSecret,
  setSessionCookie,
} from "../middleware/auth.js";

function formatPublicUser(user) {
  return {
    _id: user._id,
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone || "",
    area: user.area || "",
    createdAt: user.createdAt,
  };
}

function safeEqualText(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a)).digest();
  const hashB = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export async function register(req, res, next) {
  try {
    const { name, email, password, role, phone, area } = req.body || {};

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Full name is required." });
    }
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ message: "Valid email address is required." });
    }
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const assignedRole = role === "provider" ? "provider" : "customer";
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: assignedRole,
      phone: typeof phone === "string" ? phone.trim() : "",
      area: typeof area === "string" ? area.trim() : "",
    });

    if (assignedRole === "customer") {
      await Wallet.create({ user: user._id, balance: 0 });
    }

    const { token } = await createUserSession(req, user);
    setSessionCookie(req, res, token);

    return res.status(201).json({
      token,
      user: formatPublicUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function registerAdmin(req, res, next) {
  try {
    const { name, email, password, inviteCode, adminInviteCode } = req.body || {};
    const expectedInvite = process.env.ADMIN_INVITE_CODE?.trim();

    if (!expectedInvite) {
      return res.status(503).json({
        message: "ADMIN_INVITE_CODE is not configured on the backend server.",
      });
    }

    const providedCode =
      typeof inviteCode === "string" && inviteCode.trim()
        ? inviteCode.trim()
        : typeof adminInviteCode === "string"
          ? adminInviteCode.trim()
          : "";

    if (!providedCode || !safeEqualText(providedCode, expectedInvite)) {
      return res.status(403).json({ message: "Invalid admin invite code." });
    }

    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ message: "Full name is required." });
    }
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ message: "Valid email address is required." });
    }
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "admin",
    });

    const { token } = await createUserSession(req, user);
    setSessionCookie(req, res, token);

    return res.status(201).json({
      token,
      user: formatPublicUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("+password");

    if (!user) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const { token } = await createUserSession(req, user);
    setSessionCookie(req, res, token);

    return res.json({
      token,
      user: formatPublicUser(user),
    });
  } catch (err) {
    next(err);
  }
}

export async function me(req, res, next) {
  try {
    return res.json({
      token: req.authToken,
      user: formatPublicUser(req.user),
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const { token } = extractToken(req);
    if (token) {
      try {
        const decoded = jwt.verify(token, getJwtSecret());
        if (decoded?.sid) {
          await Session.deleteOne({ _id: decoded.sid });
        }
      } catch {
        // Token already expired or invalid; still clear cookie cleanly
      }
    }
    clearSessionCookie(req, res);
    return res.json({ message: "Signed out successfully." });
  } catch (err) {
    next(err);
  }
}

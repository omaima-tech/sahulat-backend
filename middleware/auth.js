import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Session from "../models/Session.js";

export const SESSION_COOKIE_NAME = "sahulat_sid";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString("hex");

export function getJwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length > 0 ? configured : EPHEMERAL_JWT_SECRET;
}

export function parseCookies(req) {
  const raw = req.headers?.cookie;
  if (!raw || typeof raw !== "string") return {};
  const cookies = {};
  for (const part of raw.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function extractToken(req) {
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, source: "bearer" };
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], source: "cookie" };
  }
  return { token: null, source: null };
}

function isHttpsRequest(req) {
  if (req.secure) return true;
  const proto = String(req.headers?.["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return proto === "https";
}

export function setSessionCookie(req, res, token) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    "HttpOnly",
  ];
  if (secure) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req, res) {
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
    "HttpOnly",
  ];
  if (secure) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function signToken(user, sessionId) {
  const payload = {
    id: String(user._id),
    role: user.role,
  };
  if (sessionId) {
    payload.sid = String(sessionId);
  }
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "7d" });
}

export async function createUserSession(req, user) {
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  const session = await Session.create({
    user: user._id,
    role: user.role,
    userAgent: String(req.headers?.["user-agent"] || "").slice(0, 300),
    expiresAt,
  });
  const token = signToken(user, session._id);
  return { token, session };
}

export async function resolveAuthFromRequest(req) {
  const { token, source } = extractToken(req);
  if (!token) {
    return { error: "Authorization token is required.", status: 401 };
  }

  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch {
    return { error: "Invalid or expired token.", status: 401 };
  }

  if (!decoded?.id) {
    return { error: "Invalid session token.", status: 401 };
  }

  if (decoded.sid) {
    const session = await Session.findById(decoded.sid).lean();
    if (!session || new Date(session.expiresAt) <= new Date()) {
      return { error: "Session has expired or been signed out.", status: 401 };
    }
    if (String(session.user) !== String(decoded.id)) {
      return { error: "Session mismatch.", status: 401 };
    }
  }

  const user = await User.findById(decoded.id).select("-password").lean();
  if (!user) {
    return { error: "User account no longer exists.", status: 401 };
  }

  return {
    user,
    token,
    sessionId: decoded.sid || null,
    authSource: source,
  };
}

export async function protect(req, res, next) {
  try {
    const resolved = await resolveAuthFromRequest(req);
    if (resolved.error) {
      return res.status(resolved.status).json({ message: resolved.error });
    }
    req.user = resolved.user;
    req.authToken = resolved.token;
    req.sessionId = resolved.sessionId;
    req.authSource = resolved.authSource;
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req, res, next) {
  try {
    const { token } = extractToken(req);
    if (!token) return next();
    const resolved = await resolveAuthFromRequest(req);
    if (!resolved.error && resolved.user) {
      req.user = resolved.user;
      req.authToken = resolved.token;
      req.sessionId = resolved.sessionId;
    }
    next();
  } catch {
    next();
  }
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access denied. Required role: ${roles.join(" or ")}.`,
      });
    }
    next();
  };
}

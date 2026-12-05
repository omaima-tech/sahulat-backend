var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import crypto from "crypto";
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32);
function getSigningKey() {
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.trim().length >= 16) {
    return crypto.createHash("sha256").update(configured).digest();
  }
  return EPHEMERAL_FALLBACK_SECRET;
}
__name(getSigningKey, "getSigningKey");
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
__name(hashPassword, "hashPassword");
function verifyPassword(password, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
__name(verifyPassword, "verifyPassword");
function verifyPasscodeConstantTime(input, expected) {
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}
__name(verifyPasscodeConstantTime, "verifyPasscodeConstantTime");
function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
__name(base64UrlEncode, "base64UrlEncode");
function base64UrlDecode(input) {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  return Buffer.from(padded, "base64");
}
__name(base64UrlDecode, "base64UrlDecode");
function signToken(userId, role, ttlSeconds = 60 * 60 * 12) {
  const now = Math.floor(Date.now() / 1e3);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      role,
      iat: now,
      exp: now + ttlSeconds
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac("sha256", getSigningKey()).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}
__name(signToken, "signToken");
function verifyToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  if (!header || !payload || !signature) return null;
  const expectedSig = crypto.createHmac("sha256", getSigningKey()).update(`${header}.${payload}`).digest();
  const providedSig = base64UrlDecode(signature);
  if (expectedSig.length !== providedSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(payload).toString("utf8"));
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1e3)) return null;
    return parsed;
  } catch {
    return null;
  }
}
__name(verifyToken, "verifyToken");
class ValidationError extends Error {
  static {
    __name(this, "ValidationError");
  }
  statusCode;
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}
function rejectNoSqlOperators(value, depth = 0) {
  if (depth > 8) {
    throw new ValidationError("Payload nesting exceeds limit.");
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      rejectNoSqlOperators(item, depth + 1);
    }
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith("$") || k.includes(".") || k === "__proto__" || k === "constructor" || k === "prototype") {
        throw new ValidationError("Invalid key detected in request payload.");
      }
      rejectNoSqlOperators(v, depth + 1);
    }
  }
}
__name(rejectNoSqlOperators, "rejectNoSqlOperators");
function assertPlainString(val, field, opts = {}) {
  const min = opts.min ?? 1;
  const max = opts.max ?? 500;
  if ((val === void 0 || val === null || val === "") && opts.optional) {
    return "";
  }
  if (typeof val !== "string") {
    throw new ValidationError(`${field} must be a text string.`);
  }
  const trimmed = val.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new ValidationError(`${field} must be between ${min} and ${max} characters.`);
  }
  return trimmed;
}
__name(assertPlainString, "assertPlainString");
function assertEmail(val) {
  const email = assertPlainString(val, "Email", { min: 5, max: 160 }).toLowerCase();
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!re.test(email)) {
    throw new ValidationError("Please enter a valid email address.");
  }
  return email;
}
__name(assertEmail, "assertEmail");
function assertPositiveNumber(val, field, opts = {}) {
  const num = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(num)) {
    throw new ValidationError(`${field} must be a valid number.`);
  }
  const min = opts.min ?? 0;
  const max = opts.max ?? 1e6;
  if (num < min || num > max) {
    throw new ValidationError(`${field} must be between ${min} and ${max}.`);
  }
  return num;
}
__name(assertPositiveNumber, "assertPositiveNumber");
function assertEnum(val, allowed, field) {
  if (typeof val !== "string" || !allowed.includes(val)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(", ")}.`);
  }
  return val;
}
__name(assertEnum, "assertEnum");
function sanitizePublicKeyJwk(val) {
  if (!val || typeof val !== "object" || Array.isArray(val)) {
    throw new ValidationError("Public key JWK must be a valid object.");
  }
  const obj = val;
  if ("d" in obj) {
    throw new ValidationError("Private key material must never be uploaded to the server.");
  }
  if (obj.kty !== "EC" || obj.crv !== "P-256") {
    throw new ValidationError("Only ECDH P-256 public keys are supported.");
  }
  const x = assertPlainString(obj.x, "JWK x coordinate", { min: 20, max: 120 });
  const y = assertPlainString(obj.y, "JWK y coordinate", { min: 20, max: 120 });
  return {
    kty: "EC",
    crv: "P-256",
    x,
    y,
    ext: true
  };
}
__name(sanitizePublicKeyJwk, "sanitizePublicKeyJwk");
function computeKeyFingerprint(jwk) {
  const canonical = `${jwk.kty}:${jwk.crv}:${jwk.x}:${jwk.y}`;
  const hex = crypto.createHash("sha256").update(canonical).digest("hex").toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}
__name(computeKeyFingerprint, "computeKeyFingerprint");
function toSafeUser(user) {
  const verificationStatus = user.verificationStatus ?? (user.verified ? "verified" : "pending");
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    specialty: user.specialty,
    city: user.city,
    phone: user.phone,
    preferredLanguage: user.preferredLanguage ?? "en",
    avatarUrl: user.avatarUrl,
    avatarStorage: user.avatarStorage,
    bio: user.bio,
    licenseId: user.licenseId,
    verified: user.verified,
    verificationStatus,
    verificationNote: user.verificationNote,
    verificationDocuments: (user.verificationDocuments ?? []).map((d) => ({
      id: d.id,
      originalName: d.originalName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      storageProvider: d.storageProvider ?? (d.cloudinaryUrl ? "cloudinary" : "local"),
      cloudinaryUrl: d.cloudinaryUrl,
      uploadedAt: d.uploadedAt
    })),
    suspended: user.suspended,
    rating: user.rating,
    reviewCount: user.reviewCount,
    completedJobs: user.completedJobs,
    availability: user.availability,
    publicKeyJwk: user.publicKeyJwk ?? null,
    keyFingerprint: user.keyFingerprint ?? null,
    createdAt: user.createdAt
  };
}
__name(toSafeUser, "toSafeUser");
function generateId(prefix) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}
__name(generateId, "generateId");
function formatBookingTrackingCode(year, sequence) {
  return `SH-${year}-${String(sequence).padStart(4, "0")}`;
}
__name(formatBookingTrackingCode, "formatBookingTrackingCode");
export {
  ValidationError,
  assertEmail,
  assertEnum,
  assertPlainString,
  assertPositiveNumber,
  computeKeyFingerprint,
  formatBookingTrackingCode,
  generateId,
  hashPassword,
  rejectNoSqlOperators,
  sanitizePublicKeyJwk,
  signToken,
  toSafeUser,
  verifyPasscodeConstantTime,
  verifyPassword,
  verifyToken
};

var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import express from "express";
import fs from "fs";
import {
  generateAssistantResponse
} from "./assistant.js";
import { dbRepo, initDatabase } from "./db.js";
import { realtimeHub } from "./realtime.js";
import {
  buildProviderDaySlots,
  buildReviewAggregationReport,
  checkProviderSlotConflict,
  createDefaultAvailability,
  normalizeAvailability
} from "./scheduling.js";
import {
  assertEmail,
  assertEnum,
  assertPlainString,
  assertPositiveNumber,
  computeKeyFingerprint,
  generateId,
  hashPassword,
  rejectNoSqlOperators,
  sanitizePublicKeyJwk,
  signToken,
  toSafeUser,
  ValidationError,
  verifyPasscodeConstantTime,
  verifyPassword,
  verifyToken
} from "./security.js";
import { getCloudinaryPublicStatus, isAllowedCloudinaryUrl } from "./cloudinary.js";
import {
  persistAvatarImage,
  persistUploadedDocuments,
  resolveStoredAvatarPath,
  resolveStoredDocumentPath,
  uploadAvatarMiddleware,
  uploadProviderDocsMiddleware
} from "./uploads.js";
const VALID_PROVIDER_TRANSITIONS = {
  requested: ["accepted"],
  accepted: ["en_route", "in_progress", "cancelled"],
  en_route: ["in_progress", "cancelled"],
  in_progress: ["completed"],
  completed: [],
  cancelled: []
};
function normalizeBookingStatusInput(raw) {
  if (typeof raw === "string") {
    const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (cleaned === "on_the_way") return "en_route";
    return assertEnum(
      cleaned,
      ["requested", "accepted", "en_route", "in_progress", "completed", "cancelled"],
      "Booking status"
    );
  }
  return assertEnum(
    raw,
    ["requested", "accepted", "en_route", "in_progress", "completed", "cancelled"],
    "Booking status"
  );
}
__name(normalizeBookingStatusInput, "normalizeBookingStatusInput");
const STATUS_DISPLAY_LABELS = {
  requested: "Requested",
  accepted: "Accepted",
  en_route: "On the way",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled"
};
function sanitizeImageUrl(val) {
  if (!val || typeof val !== "string") return "";
  const trimmed = val.trim();
  if (trimmed.startsWith("/src/assets/") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  throw new ValidationError("Image URL must be a valid https:// URL or local asset path.");
}
__name(sanitizeImageUrl, "sanitizeImageUrl");
async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "Session expired or invalid token." });
    return;
  }
  const user = await dbRepo.findUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: "Account no longer exists." });
    return;
  }
  if (user.suspended) {
    res.status(403).json({ error: "This account has been suspended by marketplace administration." });
    return;
  }
  req.authUser = user;
  next();
}
__name(requireAuth, "requireAuth");
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: "Insufficient permissions for this operation." });
      return;
    }
    next();
  };
}
__name(requireRole, "requireRole");
function handleRouteError(err, res) {
  if (err instanceof ValidationError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  console.error("API route error:", err);
  res.status(500).json({ error: "Internal server error." });
}
__name(handleRouteError, "handleRouteError");
function createApiRouter() {
  const router = express.Router();
  router.use((req, _res, next) => {
    try {
      if (req.body && typeof req.body === "object") {
        rejectNoSqlOperators(req.body);
      }
      if (req.query && typeof req.query === "object") {
        rejectNoSqlOperators(req.query);
      }
      next();
    } catch (err) {
      next(err);
    }
  });
  router.get("/health", async (_req, res) => {
    const storageMode = await initDatabase();
    res.json({ ok: true, storageMode });
  });
  router.get("/auth/bootstrap-status", async (_req, res) => {
    try {
      const adminCount = await dbRepo.countAdmins();
      const envPasscodeRequired = Boolean(process.env.ADMIN_PASSCODE?.trim());
      res.json({
        adminClaimed: adminCount > 0,
        envPasscodeRequired
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/auth/bootstrap-admin", async (req, res) => {
    try {
      const adminCount = await dbRepo.countAdmins();
      if (adminCount > 0) {
        res.status(403).json({ error: "Marketplace administrator has already been claimed." });
        return;
      }
      const configuredPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (configuredPasscode) {
        const supplied = assertPlainString(req.body?.adminPasscode, "Admin passcode", { min: 4, max: 128 });
        if (!verifyPasscodeConstantTime(supplied, configuredPasscode)) {
          res.status(403).json({ error: "Invalid admin setup passcode." });
          return;
        }
      }
      const name = assertPlainString(req.body?.name, "Full name", { min: 2, max: 80 });
      const email = assertEmail(req.body?.email);
      const password = assertPlainString(req.body?.password, "Password", { min: 8, max: 128 });
      const existing = await dbRepo.findUserByEmail(email);
      if (existing) {
        res.status(409).json({ error: "An account with this email already exists." });
        return;
      }
      let publicKeyJwk = null;
      let keyFingerprint = null;
      if (req.body?.publicKeyJwk) {
        publicKeyJwk = sanitizePublicKeyJwk(req.body.publicKeyJwk);
        keyFingerprint = computeKeyFingerprint(publicKeyJwk);
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const adminUser = {
        _id: generateId("adm"),
        name,
        email,
        passwordHash: hashPassword(password),
        role: "admin",
        verified: true,
        suspended: false,
        rating: 5,
        reviewCount: 0,
        completedJobs: 0,
        publicKeyJwk,
        keyFingerprint,
        createdAt: now,
        updatedAt: now
      };
      await dbRepo.createUser(adminUser);
      await dbRepo.appendAuditLog({
        _id: generateId("aud"),
        actorId: adminUser._id,
        actorEmail: adminUser.email,
        actorRole: "admin",
        action: "ADMIN_BOOTSTRAPPED",
        targetType: "user",
        targetId: adminUser._id,
        details: "Initial marketplace administrator claimed",
        createdAt: now
      });
      const token = signToken(adminUser._id, adminUser.role);
      res.status(201).json({ token, user: toSafeUser(adminUser) });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/auth/register", uploadProviderDocsMiddleware, async (req, res) => {
    try {
      if (req.body && typeof req.body === "object") {
        rejectNoSqlOperators(req.body);
      }
      const role = assertEnum(req.body?.role, ["customer", "provider"], "Account role");
      const name = assertPlainString(req.body?.name, "Full name", { min: 2, max: 80 });
      const email = assertEmail(req.body?.email);
      const password = assertPlainString(req.body?.password, "Password", { min: 8, max: 128 });
      const city = assertPlainString(req.body?.city, "City", { min: 2, max: 80, optional: true }) || "Metro District";
      const existing = await dbRepo.findUserByEmail(email);
      if (existing) {
        res.status(409).json({ error: "An account with this email already exists." });
        return;
      }
      let specialty;
      let bio;
      let licenseId;
      const uploadedFiles = Array.isArray(req.files) ? req.files : [];
      if (role === "customer" && uploadedFiles.length > 0) {
        res.status(400).json({ error: "Document uploads are only supported for provider applications." });
        return;
      }
      const userId = generateId(role === "provider" ? "prv" : "cus");
      let verificationDocuments = [];
      if (role === "provider") {
        specialty = assertEnum(
          req.body?.specialty,
          ["home", "health", "bills", "tutoring"],
          "Provider specialty"
        );
        bio = assertPlainString(req.body?.bio, "Professional summary", { min: 10, max: 300, optional: true }) || "Verified field specialist providing scheduled residential visits.";
        licenseId = assertPlainString(req.body?.licenseId, "Credential / License ID", { min: 3, max: 60, optional: true }) || "PENDING-REVIEW";
        verificationDocuments = await persistUploadedDocuments(uploadedFiles, userId);
      }
      let rawJwk = req.body?.publicKeyJwk;
      if (typeof rawJwk === "string") {
        try {
          rawJwk = JSON.parse(rawJwk);
          rejectNoSqlOperators(rawJwk);
        } catch {
          throw new ValidationError("Invalid publicKeyJwk payload.");
        }
      }
      let publicKeyJwk = null;
      let keyFingerprint = null;
      if (rawJwk) {
        publicKeyJwk = sanitizePublicKeyJwk(rawJwk);
        keyFingerprint = computeKeyFingerprint(publicKeyJwk);
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const userDoc = {
        _id: userId,
        name,
        email,
        passwordHash: hashPassword(password),
        role,
        specialty,
        city,
        bio,
        licenseId,
        verified: role === "customer",
        verificationStatus: role === "customer" ? "verified" : "pending",
        verificationDocuments,
        suspended: false,
        rating: 5,
        reviewCount: 0,
        completedJobs: 0,
        publicKeyJwk,
        keyFingerprint,
        createdAt: now,
        updatedAt: now
      };
      await dbRepo.createUser(userDoc);
      const safeUser = toSafeUser(userDoc);
      if (role === "provider") {
        realtimeHub.emitProviderUpdated(safeUser);
      }
      const token = signToken(userDoc._id, userDoc.role);
      res.status(201).json({ token, user: safeUser });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/auth/login", async (req, res) => {
    try {
      const email = assertEmail(req.body?.email);
      const password = assertPlainString(req.body?.password, "Password", { min: 1, max: 128 });
      const user = await dbRepo.findUserByEmail(email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: "Invalid email or password." });
        return;
      }
      if (user.suspended) {
        res.status(403).json({ error: "Account suspended. Contact marketplace administration." });
        return;
      }
      let activeUser = user;
      if (req.body?.publicKeyJwk) {
        const jwk = sanitizePublicKeyJwk(req.body.publicKeyJwk);
        const fingerprint = computeKeyFingerprint(jwk);
        const updated = await dbRepo.updateUser(user._id, {
          publicKeyJwk: jwk,
          keyFingerprint: fingerprint
        });
        if (updated) {
          activeUser = updated;
          realtimeHub.emitPublicKeyUpdated(updated._id, jwk, fingerprint);
        }
      }
      const token = signToken(activeUser._id, activeUser.role);
      res.json({ token, user: toSafeUser(activeUser) });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/auth/me", requireAuth, (req, res) => {
    res.json({ user: toSafeUser(req.authUser) });
  });
  router.put("/auth/public-key", requireAuth, async (req, res) => {
    try {
      const jwk = sanitizePublicKeyJwk(req.body?.publicKeyJwk);
      const fingerprint = computeKeyFingerprint(jwk);
      const updated = await dbRepo.updateUser(req.authUser._id, {
        publicKeyJwk: jwk,
        keyFingerprint: fingerprint
      });
      if (!updated) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      realtimeHub.emitPublicKeyUpdated(updated._id, jwk, fingerprint);
      res.json({ user: toSafeUser(updated) });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/keys/:userId", requireAuth, async (req, res) => {
    try {
      const targetId = assertPlainString(req.params.userId, "User ID", { min: 4, max: 64 });
      const target = await dbRepo.findUserById(targetId);
      if (!target) {
        res.status(404).json({ error: "Peer user not found." });
        return;
      }
      const caller = req.authUser;
      let authorized = caller._id === target._id || caller.role === "admin" || target.role === "provider" && target.verified;
      if (!authorized) {
        const callerBookings = caller.role === "customer" ? await dbRepo.listCustomerBookings(caller._id) : await dbRepo.listProviderBookings(caller._id, caller.specialty, caller.verified);
        authorized = callerBookings.some(
          (b) => b.customerId === target._id || b.providerId === target._id
        );
      }
      if (!authorized) {
        res.status(403).json({ error: "Not authorized to retrieve key for this user." });
        return;
      }
      res.json({
        userId: target._id,
        name: target.name,
        role: target.role,
        publicKeyJwk: target.publicKeyJwk ?? null,
        keyFingerprint: target.keyFingerprint ?? null
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/services", async (req, res) => {
    try {
      let includeInactive = false;
      const header = req.headers.authorization;
      if (header?.startsWith("Bearer ")) {
        const payload = verifyToken(header.slice(7).trim());
        if (payload?.role === "admin") {
          includeInactive = true;
        }
      }
      const services = await dbRepo.listServices(!includeInactive);
      res.json({ services });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/providers", async (_req, res) => {
    try {
      const providers = await dbRepo.listUsers({ role: "provider", verified: true });
      const active = providers.filter((p) => !p.suspended).map((p) => ({
        id: p._id,
        name: p.name,
        specialty: p.specialty,
        city: p.city,
        bio: p.bio,
        avatarUrl: p.avatarUrl ?? void 0,
        rating: p.rating,
        reviewCount: p.reviewCount,
        completedJobs: p.completedJobs,
        verified: p.verified,
        verificationStatus: p.verificationStatus ?? (p.verified ? "verified" : "pending"),
        availability: p.availability ?? createDefaultAvailability(),
        publicKeyJwk: p.publicKeyJwk ?? null,
        keyFingerprint: p.keyFingerprint ?? null
      }));
      res.json({ providers: active });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.put("/providers/me/availability", requireAuth, requireRole("provider"), async (req, res) => {
    try {
      const provider = req.authUser;
      const normalized = normalizeAvailability(req.body?.availability ?? req.body);
      const activeBookings = await dbRepo.listActiveBookingsForProvider(provider._id);
      const proposedProvider = { ...provider, availability: normalized };
      for (const b of activeBookings) {
        const conflict = checkProviderSlotConflict({
          provider: proposedProvider,
          scheduledIso: b.scheduledAt,
          durationMinutes: b.durationMinutes ?? 60,
          providerBookings: []
        });
        if (!conflict.ok) {
          res.status(409).json({
            error: `Cannot block or disable window affecting active booking ${b.code} (${new Date(b.scheduledAt).toLocaleString()}).`
          });
          return;
        }
      }
      const updated = await dbRepo.updateUser(provider._id, { availability: normalized });
      if (!updated) {
        res.status(404).json({ error: "Provider account not found." });
        return;
      }
      const safe = toSafeUser(updated);
      realtimeHub.emitProviderUpdated(safe);
      res.json({ user: safe, availability: normalized });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/providers/:id/availability", async (req, res) => {
    try {
      const providerId = assertPlainString(req.params.id, "Provider ID", { min: 4, max: 64 });
      const provider = await dbRepo.findUserById(providerId);
      if (!provider || provider.role !== "provider" || provider.suspended) {
        res.status(404).json({ error: "Provider not found." });
        return;
      }
      let callerIsOwnerOrAdmin = false;
      const header = req.headers.authorization;
      if (header?.startsWith("Bearer ")) {
        const payload = verifyToken(header.slice(7).trim());
        if (payload && (payload.sub === provider._id || payload.role === "admin")) {
          callerIsOwnerOrAdmin = true;
        }
      }
      if (!provider.verified && !callerIsOwnerOrAdmin) {
        res.status(404).json({ error: "Verified specialist not found." });
        return;
      }
      const rawDate = typeof req.query.date === "string" ? req.query.date.trim() : "";
      const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const rawDur = Number(req.query.durationMinutes);
      const durationMinutes = Number.isFinite(rawDur) && rawDur >= 15 && rawDur <= 480 ? Math.round(rawDur) : 60;
      const providerBookings = await dbRepo.listActiveBookingsForProvider(provider._id);
      const schedule = buildProviderDaySlots({
        provider,
        dateKey,
        durationMinutes,
        providerBookings,
        includeBookingCodes: callerIsOwnerOrAdmin
      });
      res.json({
        providerId: provider._id,
        providerName: provider.name,
        ...schedule
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post(
    "/providers/documents",
    requireAuth,
    requireRole("provider"),
    uploadProviderDocsMiddleware,
    async (req, res) => {
      try {
        const provider = req.authUser;
        const files = Array.isArray(req.files) ? req.files : [];
        if (files.length === 0) {
          res.status(400).json({ error: "Please attach at least one PDF or image credential document." });
          return;
        }
        const existingDocs = provider.verificationDocuments ?? [];
        if (existingDocs.length + files.length > 6) {
          res.status(400).json({ error: "Maximum 6 verification documents stored per specialist." });
          return;
        }
        const addedDocs = await persistUploadedDocuments(files, provider._id);
        const licenseId = assertPlainString(req.body?.licenseId, "License ID", { min: 3, max: 60, optional: true }) || provider.licenseId;
        const updated = await dbRepo.updateUser(provider._id, {
          licenseId,
          verificationDocuments: [...existingDocs, ...addedDocs],
          verified: provider.verificationStatus === "verified" ? provider.verified : false,
          verificationStatus: provider.verificationStatus === "verified" ? "verified" : "pending",
          verificationNote: provider.verificationStatus === "rejected" ? void 0 : provider.verificationNote
        });
        if (!updated) {
          res.status(404).json({ error: "Provider account not found." });
          return;
        }
        const safe = toSafeUser(updated);
        realtimeHub.emitProviderUpdated(safe);
        res.status(201).json({ user: safe });
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );
  async function serveVerificationDocument(doc, res) {
    if (doc.storageProvider === "cloudinary" && doc.cloudinaryUrl) {
      if (!isAllowedCloudinaryUrl(doc.cloudinaryUrl)) {
        res.status(400).json({ error: "Stored document URL failed security verification." });
        return;
      }
      const upstream = await fetch(doc.cloudinaryUrl);
      if (!upstream.ok) {
        res.status(502).json({ error: "Unable to retrieve document from Cloudinary." });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader("Content-Type", doc.mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Disposition", `inline; filename="${doc.originalName}"`);
      res.send(buf);
      return;
    }
    const filePath = resolveStoredDocumentPath(doc.storedName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: "Document file is unavailable on this storage instance." });
      return;
    }
    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename="${doc.originalName}"`);
    fs.createReadStream(filePath).pipe(res);
  }
  __name(serveVerificationDocument, "serveVerificationDocument");
  router.get("/storage/cloudinary-status", (_req, res) => {
    res.json({ cloudinary: getCloudinaryPublicStatus() });
  });
  router.put("/users/me/profile", requireAuth, async (req, res) => {
    try {
      const caller = req.authUser;
      const patch = {};
      if (req.body?.name !== void 0) {
        patch.name = assertPlainString(req.body.name, "Full name", { min: 2, max: 80 });
      }
      if (req.body?.city !== void 0) {
        patch.city = assertPlainString(req.body.city, "City / Area", { min: 2, max: 80 });
      }
      if (req.body?.phone !== void 0) {
        patch.phone = assertPlainString(req.body.phone, "Phone number", { min: 0, max: 32, optional: true });
      }
      if (req.body?.preferredLanguage !== void 0) {
        patch.preferredLanguage = assertEnum(
          req.body.preferredLanguage,
          ["en", "ur"],
          "Preferred language"
        );
      }
      if (req.body?.bio !== void 0) {
        patch.bio = assertPlainString(req.body.bio, "Bio", { min: 0, max: 320, optional: true });
      }
      if (req.body?.licenseId !== void 0) {
        patch.licenseId = assertPlainString(req.body.licenseId, "License ID", { min: 0, max: 60, optional: true });
      }
      if (caller.role === "provider" && req.body?.specialty !== void 0) {
        patch.specialty = assertEnum(
          req.body.specialty,
          ["home", "health", "bills", "tutoring"],
          "Specialty"
        );
      }
      const updated = await dbRepo.updateUser(caller._id, patch);
      if (!updated) {
        res.status(404).json({ error: "Account not found." });
        return;
      }
      const safe = toSafeUser(updated);
      if (updated.role === "provider") {
        realtimeHub.emitProviderUpdated(safe);
      }
      res.json({ user: safe });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post(
    "/users/me/avatar",
    requireAuth,
    uploadAvatarMiddleware,
    async (req, res) => {
      try {
        const caller = req.authUser;
        if (!req.file) {
          res.status(400).json({ error: "Please select an avatar image (JPG, PNG, or WEBP)." });
          return;
        }
        const saved = await persistAvatarImage(req.file, caller._id);
        const updated = await dbRepo.updateUser(caller._id, {
          avatarUrl: saved.avatarUrl,
          avatarStorage: saved.storage,
          avatarCloudinaryPublicId: saved.cloudinaryPublicId
        });
        if (!updated) {
          res.status(404).json({ error: "Account not found." });
          return;
        }
        const safe = toSafeUser(updated);
        if (updated.role === "provider") {
          realtimeHub.emitProviderUpdated(safe);
        }
        res.status(201).json({ user: safe });
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );
  router.get("/users/avatar/:fileName", (req, res) => {
    try {
      const fileName = assertPlainString(req.params.fileName, "Avatar file", { min: 4, max: 140 });
      const filePath = resolveStoredAvatarPath(fileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: "Avatar image not found." });
        return;
      }
      const lower = fileName.toLowerCase();
      const mimeType = lower.endsWith(".png") ? "image/png" : lower.endsWith(".webp") ? "image/webp" : "image/jpeg";
      res.setHeader("Content-Type", mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post(
    "/users/me/documents",
    requireAuth,
    uploadProviderDocsMiddleware,
    async (req, res) => {
      try {
        const caller = req.authUser;
        const files = Array.isArray(req.files) ? req.files : [];
        if (files.length === 0) {
          res.status(400).json({ error: "Please attach at least one PDF or image document." });
          return;
        }
        const existingDocs = caller.verificationDocuments ?? [];
        if (existingDocs.length + files.length > 6) {
          res.status(400).json({ error: "Maximum 6 documents can be stored per profile." });
          return;
        }
        const addedDocs = await persistUploadedDocuments(files, caller._id);
        const licenseId = assertPlainString(req.body?.licenseId, "Credential / Document ID", {
          min: 0,
          max: 60,
          optional: true
        }) || caller.licenseId;
        const patch = {
          licenseId,
          verificationDocuments: [...existingDocs, ...addedDocs]
        };
        if (caller.role === "provider") {
          patch.verified = caller.verificationStatus === "verified" ? caller.verified : false;
          patch.verificationStatus = caller.verificationStatus === "verified" ? "verified" : "pending";
          if (caller.verificationStatus === "rejected") {
            patch.verificationNote = void 0;
          }
        }
        const updated = await dbRepo.updateUser(caller._id, patch);
        if (!updated) {
          res.status(404).json({ error: "Account not found." });
          return;
        }
        const safe = toSafeUser(updated);
        if (updated.role === "provider") {
          realtimeHub.emitProviderUpdated(safe);
        }
        res.status(201).json({ user: safe });
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );
  router.get("/users/:userId/documents/:docId", requireAuth, async (req, res) => {
    try {
      const caller = req.authUser;
      const userId = assertPlainString(req.params.userId, "User ID", { min: 4, max: 64 });
      const docId = assertPlainString(req.params.docId, "Document ID", { min: 4, max: 64 });
      if (caller.role !== "admin" && caller._id !== userId) {
        res.status(403).json({ error: "Only the account owner or an administrator may view these documents." });
        return;
      }
      const target = await dbRepo.findUserById(userId);
      if (!target) {
        res.status(404).json({ error: "Account not found." });
        return;
      }
      const doc = (target.verificationDocuments ?? []).find((d) => d.id === docId);
      if (!doc) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      await serveVerificationDocument(doc, res);
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/providers/:providerId/documents/:docId", requireAuth, async (req, res) => {
    try {
      const caller = req.authUser;
      const providerId = assertPlainString(req.params.providerId, "Provider ID", { min: 4, max: 64 });
      const docId = assertPlainString(req.params.docId, "Document ID", { min: 4, max: 64 });
      if (caller.role !== "admin" && caller._id !== providerId) {
        res.status(403).json({ error: "Only the applicant or an administrator may inspect verification documents." });
        return;
      }
      const provider = await dbRepo.findUserById(providerId);
      if (!provider || provider.role !== "provider") {
        res.status(404).json({ error: "Provider not found." });
        return;
      }
      const doc = (provider.verificationDocuments ?? []).find((d) => d.id === docId);
      if (!doc) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      await serveVerificationDocument(doc, res);
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/bookings", requireAuth, async (req, res) => {
    try {
      const user = req.authUser;
      let bookings;
      if (user.role === "admin") {
        bookings = await dbRepo.listAllBookings();
      } else if (user.role === "provider") {
        bookings = await dbRepo.listProviderBookings(user._id, user.specialty, user.verified);
      } else {
        bookings = await dbRepo.listCustomerBookings(user._id);
      }
      res.json({ bookings });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/bookings", requireAuth, requireRole("customer"), async (req, res) => {
    try {
      const customer = req.authUser;
      if (req.body && typeof req.body === "object" && ("timeline" in req.body || "history" in req.body || "code" in req.body || "status" in req.body)) {
        res.status(403).json({
          error: "Tracking number, initial status, and status history are server-managed and cannot be supplied."
        });
        return;
      }
      const serviceId = assertPlainString(req.body?.serviceId, "Service ID", { min: 3, max: 64 });
      const service = await dbRepo.getServiceById(serviceId);
      if (!service || !service.active) {
        res.status(404).json({ error: "Selected service is unavailable." });
        return;
      }
      const scheduledAt = assertPlainString(req.body?.scheduledAt, "Scheduled time", { min: 8, max: 64 });
      const parsedDate = new Date(scheduledAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new ValidationError("Please choose a valid appointment date and time.");
      }
      const address = assertPlainString(req.body?.address, "Service address", { min: 6, max: 220 });
      const rawArea = assertPlainString(req.body?.area, "Service area", { min: 0, max: 60, optional: true });
      const derivedSegment = address.includes(",") ? address.split(",").map((s) => s.trim()).filter(Boolean).pop() : void 0;
      const area = rawArea || customer.city?.trim() || derivedSegment || "Metro Central";
      const notes = assertPlainString(req.body?.notes, "Visit notes", { min: 0, max: 500, optional: true });
      let providerId = null;
      let providerName = null;
      if (req.body?.providerId) {
        const requestedProviderId = assertPlainString(req.body.providerId, "Provider ID", { min: 4, max: 64 });
        const provider = await dbRepo.findUserById(requestedProviderId);
        if (!provider || provider.role !== "provider" || !provider.verified || provider.suspended) {
          res.status(400).json({ error: "Selected specialist is not currently available." });
          return;
        }
        if (provider.specialty !== service.category) {
          res.status(400).json({ error: "Selected specialist does not match this service category." });
          return;
        }
        const providerBookings = await dbRepo.listActiveBookingsForProvider(provider._id);
        const slotCheck = checkProviderSlotConflict({
          provider,
          scheduledIso: parsedDate.toISOString(),
          durationMinutes: service.durationMinutes,
          providerBookings
        });
        if (!slotCheck.ok) {
          res.status(409).json({ error: slotCheck.reason });
          return;
        }
        providerId = provider._id;
        providerName = provider.name;
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const trackingCode = await dbRepo.nextBookingCode();
      const booking = {
        _id: generateId("bkg"),
        code: trackingCode,
        serviceId: service._id,
        serviceTitle: service.title,
        category: service.category,
        customerId: customer._id,
        customerName: customer.name,
        providerId,
        providerName,
        status: "requested",
        priceUsd: service.basePriceUsd,
        durationMinutes: service.durationMinutes,
        scheduledAt: parsedDate.toISOString(),
        area,
        address,
        notes,
        timeline: [
          {
            status: "requested",
            actorId: customer._id,
            actorRole: "customer",
            actorName: customer.name,
            note: providerName ? `Requested specialist: ${providerName}` : "Submitted to verified dispatch pool",
            timestamp: now
          }
        ],
        createdAt: now,
        updatedAt: now
      };
      await dbRepo.createBooking(booking);
      realtimeHub.emitBookingEvent("booking:created", booking);
      const targetProviders = providerId ? [await dbRepo.findUserById(providerId)].filter((p) => Boolean(p)) : (await dbRepo.listUsers({ role: "provider", verified: true })).filter(
        (p) => !p.suspended && p.specialty === service.category
      );
      if (targetProviders.length > 0) {
        const jobAlerts = targetProviders.map((prv) => ({
          _id: generateId("ntf"),
          userId: prv._id,
          type: "new_job",
          title: `New Job Alert \xB7 ${booking.code}`,
          message: `${service.title} requested ($${service.basePriceUsd}) in your ${service.category} dispatch queue.`,
          bookingId: booking._id,
          bookingCode: booking.code,
          status: booking.status,
          read: false,
          createdAt: now
        }));
        await dbRepo.createNotifications(jobAlerts);
        for (const alert of jobAlerts) {
          realtimeHub.emitNotificationCreated(alert);
        }
      }
      res.status(201).json({ booking });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/bookings/:id/accept", requireAuth, requireRole("provider"), async (req, res) => {
    try {
      const provider = req.authUser;
      if (!provider.verified) {
        res.status(403).json({ error: "Provider verification by an administrator is required before accepting jobs." });
        return;
      }
      const bookingId = assertPlainString(req.params.id, "Booking ID", { min: 4, max: 64 });
      const targetBooking = await dbRepo.getBookingById(bookingId);
      if (!targetBooking) {
        res.status(404).json({ error: "Booking not found." });
        return;
      }
      const providerBookings = await dbRepo.listActiveBookingsForProvider(provider._id);
      const slotCheck = checkProviderSlotConflict({
        provider,
        scheduledIso: targetBooking.scheduledAt,
        durationMinutes: targetBooking.durationMinutes ?? 60,
        providerBookings,
        excludeBookingId: targetBooking._id
      });
      if (!slotCheck.ok) {
        res.status(409).json({ error: slotCheck.reason });
        return;
      }
      const claimed = await dbRepo.claimBookingAtomically(
        bookingId,
        provider._id,
        provider.name,
        provider.specialty
      );
      if (!claimed) {
        res.status(409).json({ error: "This job is no longer available or does not match your specialty." });
        return;
      }
      realtimeHub.emitBookingEvent("booking:updated", claimed);
      const acceptAlert = {
        _id: generateId("ntf"),
        userId: claimed.customerId,
        type: "status_update",
        title: `${claimed.code} \xB7 Accepted`,
        message: `${provider.name} accepted your ${claimed.serviceTitle} booking.`,
        bookingId: claimed._id,
        bookingCode: claimed.code,
        status: "accepted",
        read: false,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await dbRepo.createNotifications([acceptAlert]);
      realtimeHub.emitNotificationCreated(acceptAlert);
      res.json({ booking: claimed });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/bookings/:id/status", requireAuth, async (req, res) => {
    try {
      const actor = req.authUser;
      if (req.body && typeof req.body === "object" && ("timeline" in req.body || "history" in req.body || "code" in req.body)) {
        res.status(403).json({
          error: "Status history is immutable and append-only; prior entries and tracking codes cannot be edited."
        });
        return;
      }
      const bookingId = assertPlainString(req.params.id, "Booking ID", { min: 4, max: 64 });
      const nextStatus = normalizeBookingStatusInput(req.body?.status);
      if (nextStatus === "requested") {
        res.status(400).json({ error: "Cannot revert an active booking back to Requested." });
        return;
      }
      const note = assertPlainString(req.body?.note, "Status note", { min: 0, max: 200, optional: true });
      const booking = await dbRepo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: "Booking not found." });
        return;
      }
      if (actor.role === "customer") {
        if (booking.customerId !== actor._id) {
          res.status(403).json({ error: "You can only update your own bookings." });
          return;
        }
        if (nextStatus !== "cancelled" || !["requested", "accepted"].includes(booking.status)) {
          res.status(400).json({ error: "Customers can only cancel bookings prior to arrival." });
          return;
        }
      } else if (actor.role === "provider") {
        if (booking.providerId !== actor._id) {
          res.status(403).json({ error: "Only the assigned provider can update this job." });
          return;
        }
        const allowedNext = VALID_PROVIDER_TRANSITIONS[booking.status] ?? [];
        if (!allowedNext.includes(nextStatus)) {
          res.status(400).json({ error: `Cannot transition booking from ${booking.status} to ${nextStatus}.` });
          return;
        }
      } else if (actor.role === "admin") {
        if (nextStatus !== "cancelled" || booking.status === "completed" || booking.status === "cancelled") {
          res.status(400).json({ error: "Administrators can only cancel active non-completed bookings." });
          return;
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const updated = await dbRepo.transitionBookingStatus(booking._id, booking.status, nextStatus, {
        status: nextStatus,
        actorId: actor._id,
        actorRole: actor.role,
        actorName: actor.name,
        note: note || void 0,
        timestamp: now
      });
      if (!updated) {
        res.status(409).json({ error: "Booking status changed concurrently; please refresh and try again." });
        return;
      }
      if (nextStatus === "completed" && booking.providerId) {
        const provider = await dbRepo.findUserById(booking.providerId);
        if (provider) {
          const updatedProvider = await dbRepo.updateUser(provider._id, {
            completedJobs: provider.completedJobs + 1
          });
          if (updatedProvider) {
            realtimeHub.emitProviderUpdated(toSafeUser(updatedProvider));
          }
        }
      }
      if (actor.role === "admin") {
        await dbRepo.appendAuditLog({
          _id: generateId("aud"),
          actorId: actor._id,
          actorEmail: actor.email,
          actorRole: "admin",
          action: "BOOKING_CANCELLED_BY_ADMIN",
          targetType: "booking",
          targetId: booking._id,
          details: `Cancelled ${booking.code}${note ? `: ${note}` : ""}`,
          createdAt: now
        });
      }
      realtimeHub.emitBookingEvent("booking:updated", updated);
      const statusLabel = STATUS_DISPLAY_LABELS[nextStatus];
      const statusNotifications = [];
      if (actor._id !== updated.customerId) {
        statusNotifications.push({
          _id: generateId("ntf"),
          userId: updated.customerId,
          type: "status_update",
          title: `${updated.code} \xB7 ${statusLabel}`,
          message: `Your ${updated.serviceTitle} booking is now ${statusLabel}.`,
          bookingId: updated._id,
          bookingCode: updated.code,
          status: nextStatus,
          read: false,
          createdAt: now
        });
      }
      if (updated.providerId && actor._id !== updated.providerId) {
        statusNotifications.push({
          _id: generateId("ntf"),
          userId: updated.providerId,
          type: "status_update",
          title: `${updated.code} \xB7 ${statusLabel}`,
          message: `${updated.serviceTitle} was marked ${statusLabel} by ${actor.role}.`,
          bookingId: updated._id,
          bookingCode: updated.code,
          status: nextStatus,
          read: false,
          createdAt: now
        });
      }
      if (statusNotifications.length > 0) {
        await dbRepo.createNotifications(statusNotifications);
        for (const n of statusNotifications) {
          realtimeHub.emitNotificationCreated(n);
        }
      }
      res.json({ booking: updated });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get(["/bookings/:id/history", "/bookings/:id/timeline"], requireAuth, async (req, res) => {
    try {
      const actor = req.authUser;
      const bookingId = assertPlainString(req.params.id, "Booking ID", { min: 4, max: 64 });
      const booking = await dbRepo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: "Booking not found." });
        return;
      }
      if (actor.role !== "admin" && actor._id !== booking.customerId && actor._id !== booking.providerId) {
        res.status(403).json({ error: "Not authorized to view this booking status history." });
        return;
      }
      res.json({
        bookingId: booking._id,
        code: booking.code,
        currentStatus: booking.status,
        immutable: true,
        history: booking.timeline
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.all(["/bookings/:id/timeline", "/bookings/:id/history"], requireAuth, (_req, res) => {
    res.status(403).json({
      error: "Booking status history is append-only and never editable or deletable."
    });
  });
  router.post("/bookings/:id/review", requireAuth, requireRole("customer"), async (req, res) => {
    try {
      const customer = req.authUser;
      const bookingId = assertPlainString(req.params.id, "Booking ID", { min: 4, max: 64 });
      const rating = assertPositiveNumber(req.body?.rating, "Rating", { min: 1, max: 5 });
      const comment = assertPlainString(req.body?.comment, "Review comment", { min: 2, max: 400 });
      const booking = await dbRepo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: "Booking not found." });
        return;
      }
      if (booking.customerId !== customer._id) {
        res.status(403).json({ error: "You can only review your own completed bookings." });
        return;
      }
      if (booking.status !== "completed") {
        res.status(400).json({ error: "Only completed bookings can be reviewed." });
        return;
      }
      if (booking.review) {
        res.status(409).json({ error: "A review has already been submitted for this booking." });
        return;
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const updated = await dbRepo.saveBookingReview(booking._id, {
        rating: Math.round(rating),
        comment,
        createdAt: now
      });
      if (booking.providerId) {
        const updatedProvider = await dbRepo.recomputeProviderRating(booking.providerId);
        if (updatedProvider) {
          realtimeHub.emitProviderUpdated(toSafeUser(updatedProvider));
        }
      }
      if (updated) {
        realtimeHub.emitBookingEvent("booking:updated", updated);
      }
      res.json({ booking: updated });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/bookings/:id/messages", requireAuth, async (req, res) => {
    try {
      const user = req.authUser;
      const bookingId = assertPlainString(req.params.id, "Booking ID", { min: 4, max: 64 });
      const booking = await dbRepo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: "Booking not found." });
        return;
      }
      if (user._id !== booking.customerId && user._id !== booking.providerId) {
        res.status(403).json({ error: "Only assigned booking participants can access encrypted chat." });
        return;
      }
      const messages = await dbRepo.listMessagesByBooking(booking._id);
      res.json({ messages });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/bookings/:id/messages", requireAuth, async (req, res) => {
    try {
      const user = req.authUser;
      const bookingId = assertPlainString(req.params.id, "Booking ID", { min: 4, max: 64 });
      const booking = await dbRepo.getBookingById(bookingId);
      if (!booking) {
        res.status(404).json({ error: "Booking not found." });
        return;
      }
      if (user._id !== booking.customerId && user._id !== booking.providerId) {
        res.status(403).json({ error: "Only assigned booking participants can send encrypted messages." });
        return;
      }
      if (!booking.providerId) {
        res.status(400).json({ error: "A specialist must accept this booking before encrypted messaging begins." });
        return;
      }
      if ("plaintext" in (req.body ?? {}) || "text" in (req.body ?? {})) {
        res.status(400).json({ error: "Plaintext messages are rejected; encrypt payload client-side first." });
        return;
      }
      const ciphertext = assertPlainString(req.body?.ciphertext, "Ciphertext", { min: 8, max: 12e3 });
      const iv = assertPlainString(req.body?.iv, "Initialization vector", { min: 8, max: 64 });
      const senderPublicKeyJwk = sanitizePublicKeyJwk(req.body?.senderPublicKeyJwk);
      const recipientPublicKeyJwk = sanitizePublicKeyJwk(req.body?.recipientPublicKeyJwk);
      const keyFingerprint = assertPlainString(req.body?.keyFingerprint, "Key fingerprint", { min: 8, max: 64 });
      const recipientId = user._id === booking.customerId ? booking.providerId : booking.customerId;
      const msgDoc = {
        _id: generateId("msg"),
        bookingId: booking._id,
        senderId: user._id,
        senderName: user.name,
        senderRole: user.role,
        recipientId,
        ciphertext,
        iv,
        senderPublicKeyJwk,
        recipientPublicKeyJwk,
        keyFingerprint,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await dbRepo.createMessage(msgDoc);
      realtimeHub.emitEncryptedMessage(booking, msgDoc);
      res.status(201).json({ message: msgDoc });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/admin/overview", requireAuth, requireRole("admin"), async (_req, res) => {
    try {
      const [users, services, bookings, auditLogs] = await Promise.all([
        dbRepo.listUsers(),
        dbRepo.listServices(false),
        dbRepo.listAllBookings(),
        dbRepo.listAuditLogs(40)
      ]);
      const completedBookings = bookings.filter((b) => b.status === "completed");
      const activeBookingList = bookings.filter(
        (b) => ["requested", "accepted", "en_route", "in_progress"].includes(b.status)
      );
      const cancelledBookings = bookings.filter((b) => b.status === "cancelled");
      const grossVolumeUsd = completedBookings.reduce((sum, b) => sum + b.priceUsd, 0);
      const pipelineUsd = activeBookingList.reduce((sum, b) => sum + b.priceUsd, 0);
      const cancelledUsd = cancelledBookings.reduce((sum, b) => sum + b.priceUsd, 0);
      const platformFeeRate = 0.12;
      const platformFeeUsd = Math.round(grossVolumeUsd * platformFeeRate * 100) / 100;
      const providerPayoutUsd = Math.round((grossVolumeUsd - platformFeeUsd) * 100) / 100;
      const allStatuses = [
        "requested",
        "accepted",
        "en_route",
        "in_progress",
        "completed",
        "cancelled"
      ];
      const byStatus = allStatuses.map((st) => {
        const items = bookings.filter((b) => b.status === st);
        return {
          status: st,
          count: items.length,
          revenueUsd: items.reduce((sum, b) => sum + b.priceUsd, 0)
        };
      });
      const byCategory = ["home", "health", "bills", "tutoring"].map((cat) => {
        const items = bookings.filter((b) => b.category === cat);
        const completed = items.filter((b) => b.status === "completed");
        return {
          category: cat,
          count: items.length,
          completedCount: completed.length,
          revenueUsd: completed.reduce((sum, b) => sum + b.priceUsd, 0),
          pipelineUsd: items.filter((b) => ["requested", "accepted", "en_route", "in_progress"].includes(b.status)).reduce((sum, b) => sum + b.priceUsd, 0)
        };
      });
      const areaMap = /* @__PURE__ */ new Map();
      for (const b of bookings) {
        const areaName = b.area?.trim() || (b.address.includes(",") ? b.address.split(",").map((s) => s.trim()).filter(Boolean).pop() : void 0) || "Metro Central";
        const entry = areaMap.get(areaName) ?? {
          area: areaName,
          count: 0,
          activeCount: 0,
          completedCount: 0,
          revenueUsd: 0,
          pipelineUsd: 0
        };
        entry.count += 1;
        if (["requested", "accepted", "en_route", "in_progress"].includes(b.status)) {
          entry.activeCount += 1;
          entry.pipelineUsd += b.priceUsd;
        }
        if (b.status === "completed") {
          entry.completedCount += 1;
          entry.revenueUsd += b.priceUsd;
        }
        areaMap.set(areaName, entry);
      }
      const byArea = Array.from(areaMap.values()).sort((a, b) => b.count - a.count || b.revenueUsd - a.revenueUsd);
      const nonCancelled = bookings.filter((b) => b.status !== "cancelled");
      const averageTicketUsd = nonCancelled.length > 0 ? Math.round(nonCancelled.reduce((s, b) => s + b.priceUsd, 0) / nonCancelled.length * 100) / 100 : 0;
      res.json({
        metrics: {
          totalUsers: users.length,
          verifiedProviders: users.filter((u) => u.role === "provider" && u.verified).length,
          pendingProviders: users.filter(
            (u) => u.role === "provider" && (u.verificationStatus ?? (u.verified ? "verified" : "pending")) === "pending"
          ).length,
          activeServices: services.filter((s) => s.active).length,
          totalBookings: bookings.length,
          activeBookings: activeBookingList.length,
          completedBookings: completedBookings.length,
          grossVolumeUsd
        },
        analytics: {
          byStatus,
          byCategory,
          byArea,
          revenue: {
            simulated: true,
            realizedUsd: grossVolumeUsd,
            pipelineUsd,
            projectedTotalUsd: grossVolumeUsd + pipelineUsd,
            cancelledUsd,
            platformFeeRate,
            platformFeeUsd,
            providerPayoutUsd,
            averageTicketUsd,
            homeRevenueUsd: byCategory.find((c) => c.category === "home")?.revenueUsd ?? 0,
            healthRevenueUsd: byCategory.find((c) => c.category === "health")?.revenueUsd ?? 0,
            billsRevenueUsd: byCategory.find((c) => c.category === "bills")?.revenueUsd ?? 0,
            tutoringRevenueUsd: byCategory.find((c) => c.category === "tutoring")?.revenueUsd ?? 0
          }
        },
        reviewReport: buildReviewAggregationReport({
          bookings,
          services,
          providers: users,
          fullCustomerNames: true
        }),
        users: users.map(toSafeUser),
        services,
        bookings,
        auditLogs
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/admin/providers/:id/verify", requireAuth, requireRole("admin"), async (req, res) => {
    try {
      const admin = req.authUser;
      const providerId = assertPlainString(req.params.id, "Provider ID", { min: 4, max: 64 });
      let decision;
      if (typeof req.body?.decision === "string") {
        decision = assertEnum(
          req.body.decision,
          ["verified", "rejected", "pending"],
          "Verification decision"
        );
      } else {
        decision = Boolean(req.body?.verified) ? "verified" : "pending";
      }
      const note = assertPlainString(req.body?.note, "Review note", {
        min: 0,
        max: 240,
        optional: true
      });
      const target = await dbRepo.findUserById(providerId);
      if (!target || target.role !== "provider") {
        res.status(404).json({ error: "Provider account not found." });
        return;
      }
      const verified = decision === "verified";
      const updated = await dbRepo.updateUser(target._id, {
        verified,
        verificationStatus: decision,
        verificationNote: note || void 0
      });
      if (!updated) {
        res.status(404).json({ error: "Provider account not found." });
        return;
      }
      await dbRepo.appendAuditLog({
        _id: generateId("aud"),
        actorId: admin._id,
        actorEmail: admin.email,
        actorRole: "admin",
        action: decision === "verified" ? "PROVIDER_VERIFIED" : decision === "rejected" ? "PROVIDER_REJECTED" : "PROVIDER_SET_PENDING",
        targetType: "provider",
        targetId: updated._id,
        details: `${updated.name} (${updated.email}) marked ${decision}${note ? ` \u2014 ${note}` : ""}`,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      const safe = toSafeUser(updated);
      realtimeHub.emitProviderUpdated(safe);
      const verifAlert = {
        _id: generateId("ntf"),
        userId: updated._id,
        type: "verification",
        title: decision === "verified" ? "Specialist Verification Approved" : decision === "rejected" ? "Verification Application Rejected" : "Verification Status Updated",
        message: decision === "verified" ? "Your credentials are verified. You now receive live job alerts and can claim bookings." : decision === "rejected" ? `Application rejected${note ? `: ${note}` : "."}` : "Your verification status was returned to pending review.",
        read: false,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await dbRepo.createNotifications([verifAlert]);
      realtimeHub.emitNotificationCreated(verifAlert);
      res.json({ provider: safe });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/admin/users/:id/status", requireAuth, requireRole("admin"), async (req, res) => {
    try {
      const admin = req.authUser;
      const targetId = assertPlainString(req.params.id, "User ID", { min: 4, max: 64 });
      if (targetId === admin._id) {
        res.status(400).json({ error: "Administrators cannot suspend their own active account." });
        return;
      }
      const suspended = Boolean(req.body?.suspended);
      const target = await dbRepo.findUserById(targetId);
      if (!target) {
        res.status(404).json({ error: "User account not found." });
        return;
      }
      if (target.role === "admin") {
        res.status(403).json({ error: "Administrator accounts cannot be suspended via this endpoint." });
        return;
      }
      const updated = await dbRepo.updateUser(target._id, { suspended });
      if (!updated) {
        res.status(404).json({ error: "User account not found." });
        return;
      }
      await dbRepo.appendAuditLog({
        _id: generateId("aud"),
        actorId: admin._id,
        actorEmail: admin.email,
        actorRole: "admin",
        action: suspended ? "USER_SUSPENDED" : "USER_RESTORED",
        targetType: "user",
        targetId: updated._id,
        details: `${updated.email} (${updated.role}) ${suspended ? "suspended" : "restored"}`,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      const safe = toSafeUser(updated);
      if (updated.role === "provider") {
        realtimeHub.emitProviderUpdated(safe);
      }
      res.json({ user: safe });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/admin/services", requireAuth, requireRole("admin"), async (req, res) => {
    try {
      const admin = req.authUser;
      const title = assertPlainString(req.body?.title, "Service title", { min: 4, max: 100 });
      const titleUr = assertPlainString(req.body?.titleUr, "Urdu service title", {
        min: 0,
        max: 120,
        optional: true
      });
      const category = assertEnum(
        req.body?.category,
        ["home", "health", "bills", "tutoring"],
        "Category"
      );
      const summary = assertPlainString(req.body?.summary, "Summary", { min: 10, max: 320 });
      const summaryUr = assertPlainString(req.body?.summaryUr, "Urdu summary", {
        min: 0,
        max: 360,
        optional: true
      });
      const durationMinutes = Math.round(assertPositiveNumber(req.body?.durationMinutes, "Duration", { min: 15, max: 480 }));
      const basePriceUsd = Math.round(assertPositiveNumber(req.body?.basePriceUsd, "Base price", { min: 5, max: 5e3 }));
      const imageUrl = req.body?.imageUrl ? sanitizeImageUrl(req.body.imageUrl) : void 0;
      const checklistRaw = Array.isArray(req.body?.checklist) ? req.body.checklist : [];
      const checklist = checklistRaw.slice(0, 6).map((item, i) => assertPlainString(item, `Checklist item ${i + 1}`, { min: 2, max: 120 }));
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const service = {
        _id: generateId("svc"),
        title,
        titleUr: titleUr || void 0,
        category,
        summary,
        summaryUr: summaryUr || void 0,
        durationMinutes,
        basePriceUsd,
        imageUrl,
        checklist: checklist.length > 0 ? checklist : ["Certified specialist arrival & verification", "Post-service quality check"],
        active: true,
        createdAt: now,
        updatedAt: now
      };
      await dbRepo.createService(service);
      await dbRepo.appendAuditLog({
        _id: generateId("aud"),
        actorId: admin._id,
        actorEmail: admin.email,
        actorRole: "admin",
        action: "SERVICE_CREATED",
        targetType: "service",
        targetId: service._id,
        details: `Added ${service.title} ($${service.basePriceUsd})`,
        createdAt: now
      });
      realtimeHub.emitServiceUpdated(service);
      res.status(201).json({ service });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/admin/services/:id", requireAuth, requireRole("admin"), async (req, res) => {
    try {
      const admin = req.authUser;
      const serviceId = assertPlainString(req.params.id, "Service ID", { min: 3, max: 64 });
      const existing = await dbRepo.getServiceById(serviceId);
      if (!existing) {
        res.status(404).json({ error: "Service not found." });
        return;
      }
      const patch = {};
      if (typeof req.body?.active === "boolean") patch.active = req.body.active;
      if (req.body?.basePriceUsd !== void 0) {
        patch.basePriceUsd = Math.round(assertPositiveNumber(req.body.basePriceUsd, "Base price", { min: 5, max: 5e3 }));
      }
      if (req.body?.title !== void 0) {
        patch.title = assertPlainString(req.body.title, "Service title", { min: 4, max: 100 });
      }
      if (req.body?.summary !== void 0) {
        patch.summary = assertPlainString(req.body.summary, "Summary", { min: 10, max: 320 });
      }
      const updated = await dbRepo.updateService(serviceId, patch);
      if (!updated) {
        res.status(404).json({ error: "Service not found." });
        return;
      }
      await dbRepo.appendAuditLog({
        _id: generateId("aud"),
        actorId: admin._id,
        actorEmail: admin.email,
        actorRole: "admin",
        action: "SERVICE_UPDATED",
        targetType: "service",
        targetId: updated._id,
        details: `Updated ${updated.title} (active=${updated.active}, price=$${updated.basePriceUsd})`,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      realtimeHub.emitServiceUpdated(updated);
      res.json({ service: updated });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/notifications", requireAuth, async (req, res) => {
    try {
      const result = await dbRepo.listUserNotifications(req.authUser._id);
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/notifications/read-all", requireAuth, async (req, res) => {
    try {
      await dbRepo.markAllNotificationsRead(req.authUser._id);
      realtimeHub.emitNotificationsSynced(req.authUser._id, 0);
      res.json({ unreadCount: 0 });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.patch("/notifications/:id/read", requireAuth, async (req, res) => {
    try {
      const notificationId = assertPlainString(req.params.id, "Notification ID", { min: 4, max: 64 });
      const result = await dbRepo.markNotificationRead(notificationId, req.authUser._id);
      if (!result) {
        res.status(404).json({ error: "Notification not found." });
        return;
      }
      realtimeHub.emitNotificationsSynced(req.authUser._id, result.unreadCount, notificationId);
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/track/:code", async (req, res) => {
    try {
      const rawCode = assertPlainString(req.params.code, "Tracking code", { min: 4, max: 32 });
      const booking = await dbRepo.getBookingByCode(rawCode);
      if (!booking) {
        res.status(404).json({ error: "No booking found for this tracking number." });
        return;
      }
      let providerVerified = false;
      if (booking.providerId) {
        const provider = await dbRepo.findUserById(booking.providerId);
        providerVerified = Boolean(provider?.verified);
      }
      res.json({
        tracking: {
          code: booking.code,
          serviceTitle: booking.serviceTitle,
          category: booking.category,
          status: booking.status,
          scheduledAt: booking.scheduledAt,
          providerAssigned: Boolean(booking.providerId),
          providerFirstName: booking.providerName ? booking.providerName.trim().split(/\s+/)[0] : null,
          providerVerified,
          timeline: booking.timeline.map((entry) => ({
            status: entry.status,
            timestamp: entry.timestamp
          })),
          updatedAt: booking.updatedAt
        }
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.get("/reviews/report", async (_req, res) => {
    try {
      const [bookings, services, providers] = await Promise.all([
        dbRepo.listAllBookings(),
        dbRepo.listServices(false),
        dbRepo.listUsers({ role: "provider", verified: true })
      ]);
      const report = buildReviewAggregationReport({
        bookings,
        services,
        providers: providers.filter((p) => !p.suspended),
        fullCustomerNames: false
      });
      res.json({ report });
    } catch (err) {
      handleRouteError(err, res);
    }
  });
  router.post("/ai/assistant", async (req, res) => {
    try {
      const message = assertPlainString(req.body?.message, "Question", { min: 1, max: 1200 });
      const currentRoute = assertPlainString(req.body?.currentRoute, "Route", {
        optional: true,
        min: 1,
        max: 120
      }) || "/";
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history = [];
      for (const entry of rawHistory.slice(-8)) {
        if (!entry || typeof entry !== "object") continue;
        const obj = entry;
        const role = obj.role === "assistant" ? "assistant" : obj.role === "user" ? "user" : null;
        const content = typeof obj.content === "string" ? obj.content.trim().slice(0, 1200) : "";
        if (role && content) {
          history.push({ role, content });
        }
      }
      let authenticatedUser = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        const token = authHeader.slice("Bearer ".length).trim();
        const payload = verifyToken(token);
        if (payload) {
          const found = await dbRepo.findUserById(payload.sub);
          if (found && !found.suspended) {
            authenticatedUser = found;
          }
        }
      }
      const bookingsPromise = !authenticatedUser ? Promise.resolve([]) : authenticatedUser.role === "customer" ? dbRepo.listCustomerBookings(authenticatedUser._id) : authenticatedUser.role === "provider" ? dbRepo.listProviderBookings(
        authenticatedUser._id,
        authenticatedUser.specialty,
        authenticatedUser.verified
      ) : Promise.resolve([]);
      const [adminCount, services, verifiedProviders, userBookings] = await Promise.all([
        dbRepo.countAdmins(),
        dbRepo.listServices(false),
        dbRepo.listUsers({ role: "provider", verified: true }),
        bookingsPromise
      ]);
      const assistantReply = await generateAssistantResponse(message, history, {
        currentRoute,
        adminClaimed: adminCount > 0,
        services,
        verifiedProvidersCount: verifiedProviders.filter((p) => !p.suspended).length,
        authenticatedUser,
        userBookings
      });
      res.json(assistantReply);
    } catch (err) {
      if (err instanceof ValidationError) {
        handleRouteError(err, res);
        return;
      }
      const msg = err instanceof Error ? err.message : "Unable to reach AI assistant right now.";
      const status = typeof err?.status === "number" ? err.status : 502;
      res.status(status >= 400 && status < 600 ? status : 502).json({
        error: msg
      });
    }
  });
  return router;
}
__name(createApiRouter, "createApiRouter");
export {
  createApiRouter
};

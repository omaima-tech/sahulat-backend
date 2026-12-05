var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import crypto from "crypto";
import fs from "fs";
import multer from "multer";
import path from "path";
import { getCloudinaryConfig, uploadBufferToCloudinary } from "./cloudinary.js";
import { ValidationError } from "./security.js";
const BACKEND_DIR = path.resolve(import.meta.dirname, "..");
const UPLOADS_DIR = process.env.VERCEL ? path.resolve("/tmp", "sahulat-uploads") : path.resolve(BACKEND_DIR, "uploads", "verification-docs");
const AVATARS_DIR = process.env.VERCEL ? path.resolve("/tmp", "sahulat-avatars") : path.resolve(BACKEND_DIR, "uploads", "avatars");
const ALLOWED_MIME_EXT = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};
const ALLOWED_IMAGE_MIME_EXT = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp"
};
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 3;
const uploadInstance = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_UPLOAD
  },
  fileFilter: /* @__PURE__ */ __name((_req, file, cb) => {
    if (!ALLOWED_MIME_EXT[file.mimetype]) {
      cb(new ValidationError("Only PDF, JPG, PNG, or WEBP documents are allowed."));
      return;
    }
    cb(null, true);
  }, "fileFilter")
});
const avatarUploadInstance = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1
  },
  fileFilter: /* @__PURE__ */ __name((_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_EXT[file.mimetype]) {
      cb(new ValidationError("Profile picture must be a JPG, PNG, or WEBP image."));
      return;
    }
    cb(null, true);
  }, "fileFilter")
});
const uploadProviderDocsMiddleware = /* @__PURE__ */ __name((req, res, next) => {
  const ct = req.headers["content-type"] || "";
  if (!ct.includes("multipart/form-data")) {
    next();
    return;
  }
  uploadInstance.array("documents", MAX_FILES_PER_UPLOAD)(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "Each document must be 5 MB or smaller." });
        return;
      }
      if (err.code === "LIMIT_FILE_COUNT") {
        res.status(400).json({ error: `Maximum ${MAX_FILES_PER_UPLOAD} documents allowed per upload.` });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof ValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(400).json({ error: "Invalid document upload payload." });
  });
}, "uploadProviderDocsMiddleware");
const uploadAvatarMiddleware = /* @__PURE__ */ __name((req, res, next) => {
  const ct = req.headers["content-type"] || "";
  if (!ct.includes("multipart/form-data")) {
    res.status(400).json({ error: "Multipart form-data with an avatar image is required." });
    return;
  }
  avatarUploadInstance.single("avatar")(req, res, (err) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({ error: "Profile picture must be 5 MB or smaller." });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof ValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(400).json({ error: "Invalid profile picture upload." });
  });
}, "uploadAvatarMiddleware");
function verifyFileMagicBytes(buffer, mimeType) {
  if (buffer.length < 12) return false;
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  }
  if (mimeType === "image/png") {
    return buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71;
  }
  if (mimeType === "image/webp") {
    return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}
__name(verifyFileMagicBytes, "verifyFileMagicBytes");
function sanitizeDisplayFileName(raw) {
  const base = path.basename(raw || "document").replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 100) || "document";
}
__name(sanitizeDisplayFileName, "sanitizeDisplayFileName");
async function persistUploadedDocuments(files, ownerPrefix) {
  if (files.length === 0) return [];
  const cloudinaryEnabled = Boolean(getCloudinaryConfig());
  if (!cloudinaryEnabled) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const docs = [];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const file of files) {
    const ext = ALLOWED_MIME_EXT[file.mimetype];
    if (!ext || !verifyFileMagicBytes(file.buffer, file.mimetype)) {
      throw new ValidationError(
        `File "${sanitizeDisplayFileName(file.originalname)}" failed signature validation for ${file.mimetype}.`
      );
    }
    const id = `doc_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const safePrefix = ownerPrefix.replace(/[^a-zA-Z0-9_-]/g, "");
    if (cloudinaryEnabled) {
      const cloudResult = await uploadBufferToCloudinary({
        buffer: file.buffer,
        mimeType: file.mimetype,
        subFolder: "documents",
        publicId: `${safePrefix}_${id}`,
        resourceType: "auto"
      });
      if (cloudResult) {
        docs.push({
          id,
          originalName: sanitizeDisplayFileName(file.originalname),
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storedName: "",
          storageProvider: "cloudinary",
          cloudinaryUrl: cloudResult.secureUrl,
          cloudinaryPublicId: cloudResult.publicId,
          uploadedAt: now
        });
        continue;
      }
    }
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const storedName = `${safePrefix}_${crypto.randomUUID()}${ext}`;
    const resolvedPath = path.resolve(UPLOADS_DIR, storedName);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      throw new ValidationError("Invalid storage path.");
    }
    fs.writeFileSync(resolvedPath, file.buffer);
    docs.push({
      id,
      originalName: sanitizeDisplayFileName(file.originalname),
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storedName,
      storageProvider: "local",
      uploadedAt: now
    });
  }
  return docs;
}
__name(persistUploadedDocuments, "persistUploadedDocuments");
async function persistAvatarImage(file, userId) {
  const ext = ALLOWED_IMAGE_MIME_EXT[file.mimetype];
  if (!ext || !verifyFileMagicBytes(file.buffer, file.mimetype)) {
    throw new ValidationError("Profile picture failed image format validation.");
  }
  const safePrefix = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  const cloudinaryEnabled = Boolean(getCloudinaryConfig());
  if (cloudinaryEnabled) {
    const cloudResult = await uploadBufferToCloudinary({
      buffer: file.buffer,
      mimeType: file.mimetype,
      subFolder: "avatars",
      publicId: `${safePrefix}_avatar_${Date.now()}`,
      resourceType: "image"
    });
    if (cloudResult) {
      return {
        avatarUrl: cloudResult.secureUrl,
        storage: "cloudinary",
        cloudinaryPublicId: cloudResult.publicId
      };
    }
  }
  fs.mkdirSync(AVATARS_DIR, { recursive: true });
  const storedName = `${safePrefix}_${crypto.randomUUID()}${ext}`;
  const resolvedPath = path.resolve(AVATARS_DIR, storedName);
  if (!resolvedPath.startsWith(AVATARS_DIR + path.sep)) {
    throw new ValidationError("Invalid avatar storage path.");
  }
  fs.writeFileSync(resolvedPath, file.buffer);
  return {
    avatarUrl: `/api/users/avatar/${storedName}`,
    storage: "local"
  };
}
__name(persistAvatarImage, "persistAvatarImage");
function resolveStoredDocumentPath(storedName) {
  const safeBase = path.basename(storedName);
  const resolvedPath = path.resolve(UPLOADS_DIR, safeBase);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new ValidationError("Invalid document path.", 403);
  }
  return resolvedPath;
}
__name(resolveStoredDocumentPath, "resolveStoredDocumentPath");
function resolveStoredAvatarPath(storedName) {
  const safeBase = path.basename(storedName);
  const resolvedPath = path.resolve(AVATARS_DIR, safeBase);
  if (!resolvedPath.startsWith(AVATARS_DIR + path.sep)) {
    throw new ValidationError("Invalid avatar path.", 403);
  }
  return resolvedPath;
}
__name(resolveStoredAvatarPath, "resolveStoredAvatarPath");
export {
  persistAvatarImage,
  persistUploadedDocuments,
  resolveStoredAvatarPath,
  resolveStoredDocumentPath,
  uploadAvatarMiddleware,
  uploadProviderDocsMiddleware
};

import multer from "multer";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 4 * 1024 * 1024, // 4MB per file (Vercel request payload limit)
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error("Unsupported file format. Upload PDF, JPG, PNG, or WEBP files.");
      err.status = 400;
      cb(err);
    }
  },
});

const rawUpload = upload.array("documents", 5);

export function documentUpload(req, res, next) {
  rawUpload(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        err.status = 400;
      }
      return next(err);
    }
    next();
  });
}

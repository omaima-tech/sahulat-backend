var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import crypto from "crypto";
function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || "";
  const folder = (process.env.CLOUDINARY_UPLOAD_FOLDER?.trim() || "sahulat").replace(
    /[^a-zA-Z0-9/_-]/g,
    ""
  );
  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }
  return {
    cloudName,
    apiKey,
    apiSecret,
    folder: folder || "sahulat"
  };
}
__name(getCloudinaryConfig, "getCloudinaryConfig");
function getCloudinaryPublicStatus() {
  const cfg = getCloudinaryConfig();
  if (!cfg) {
    return {
      configured: false,
      cloudNameMasked: null,
      folder: process.env.CLOUDINARY_UPLOAD_FOLDER?.trim() || "sahulat"
    };
  }
  const visiblePrefix = cfg.cloudName.slice(0, 3);
  const masked = cfg.cloudName.length > 3 ? `${visiblePrefix}${"*".repeat(Math.min(6, cfg.cloudName.length - 3))}` : cfg.cloudName;
  return {
    configured: true,
    cloudNameMasked: masked,
    folder: cfg.folder
  };
}
__name(getCloudinaryPublicStatus, "getCloudinaryPublicStatus");
function isAllowedCloudinaryUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}
__name(isAllowedCloudinaryUrl, "isAllowedCloudinaryUrl");
async function uploadBufferToCloudinary(params) {
  const cfg = getCloudinaryConfig();
  if (!cfg) return null;
  const timestamp = Math.floor(Date.now() / 1e3);
  const fullFolder = `${cfg.folder}/${params.subFolder}`;
  const safePublicId = params.publicId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  const signatureBase = `folder=${fullFolder}&public_id=${safePublicId}&timestamp=${timestamp}${cfg.apiSecret}`;
  const signature = crypto.createHash("sha1").update(signatureBase).digest("hex");
  const form = new FormData();
  const arrayCopy = new Uint8Array(params.buffer.byteLength);
  arrayCopy.set(params.buffer);
  form.append("file", new Blob([arrayCopy], { type: params.mimeType }), safePublicId);
  form.append("api_key", cfg.apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", fullFolder);
  form.append("public_id", safePublicId);
  form.append("signature", signature);
  const resourceType = params.resourceType ?? "auto";
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cfg.cloudName
  )}/${resourceType}/upload`;
  const response = await fetch(endpoint, {
    method: "POST",
    body: form
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Cloudinary upload failed (${response.status}): ${errText.slice(0, 200)}`);
  }
  const data = await response.json();
  if (!data.secure_url || !isAllowedCloudinaryUrl(data.secure_url)) {
    throw new Error("Cloudinary did not return a valid secure HTTPS URL.");
  }
  return {
    secureUrl: data.secure_url,
    publicId: data.public_id || `${fullFolder}/${safePublicId}`,
    resourceType: data.resource_type || resourceType,
    bytes: typeof data.bytes === "number" ? data.bytes : params.buffer.length
  };
}
__name(uploadBufferToCloudinary, "uploadBufferToCloudinary");
export {
  getCloudinaryConfig,
  getCloudinaryPublicStatus,
  isAllowedCloudinaryUrl,
  uploadBufferToCloudinary
};

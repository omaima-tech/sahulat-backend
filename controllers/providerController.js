import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import Provider from "../models/Provider.js";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";

const VALID_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;

function parsePktDay(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0) - PKT_OFFSET_MS;
  const pktDate = new Date(startUtcMs + PKT_OFFSET_MS);
  return {
    dayStart: new Date(startUtcMs),
    dayEnd: new Date(startUtcMs + 24 * 60 * 60 * 1000),
    weekday: VALID_DAYS[pktDate.getUTCDay()],
  };
}

function configureCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return false;
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
  });
  return true;
}

function uploadBufferToCloudinary(file, docType) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "sahulat/providers",
        resource_type: "auto",
      },
      (error, result) => {
        if (error) return reject(error);
        resolve({
          docType: docType || "other",
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );
    stream.end(file.buffer);
  });
}

function parseAreas(rawAreas) {
  if (Array.isArray(rawAreas)) {
    return rawAreas.map((a) => String(a).trim()).filter(Boolean);
  }
  if (typeof rawAreas === "string") {
    return rawAreas
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean);
  }
  return [];
}

export async function getMyProfile(req, res, next) {
  try {
    const provider = await Provider.findOne({ user: req.user._id })
      .populate("user", "name email phone area role")
      .lean();

    if (!provider) {
      return res.json({ provider: null });
    }

    return res.json({ provider });
  } catch (err) {
    next(err);
  }
}

export async function applyAsProvider(req, res, next) {
  try {
    const { category, areas, docType } = req.body || {};

    if (typeof category !== "string" || !category.trim()) {
      return res.status(400).json({ message: "Service category is required." });
    }

    const areaList = parseAreas(areas);
    const cleanDocType = typeof docType === "string" && docType.trim() ? docType.trim() : "other";
    const files = Array.isArray(req.files) ? req.files : [];

    let uploadedDocs = [];
    if (files.length > 0) {
      if (!configureCloudinary()) {
        return res.status(503).json({
          message: "Cloudinary credentials are not configured in backend environment variables.",
        });
      }
      uploadedDocs = await Promise.all(
        files.map((file) => uploadBufferToCloudinary(file, cleanDocType))
      );
    }

    const existing = await Provider.findOne({ user: req.user._id });
    const nextDocs =
      uploadedDocs.length > 0
        ? [...(existing?.documents || []), ...uploadedDocs]
        : existing?.documents || [];

    const provider = await Provider.findOneAndUpdate(
      { user: req.user._id },
      {
        $set: {
          user: req.user._id,
          category: category.trim(),
          areas: areaList,
          documents: nextDocs,
          verificationStatus: "pending",
          rejectionReason: "",
        },
      },
      { upsert: true, new: true }
    ).populate("user", "name email phone area role");

    return res.status(201).json({ provider });
  } catch (err) {
    next(err);
  }
}

export async function updateAvailability(req, res, next) {
  try {
    const { days, startHour, endHour, blockedDates } = req.body || {};

    const cleanDays = Array.isArray(days)
      ? days.filter((d) => typeof d === "string" && VALID_DAYS.includes(d))
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    if (cleanDays.length === 0) {
      return res.status(400).json({ message: "Select at least one working weekday." });
    }

    const sHour = Number(startHour ?? 9);
    const eHour = Number(endHour ?? 18);
    if (
      !Number.isInteger(sHour) ||
      !Number.isInteger(eHour) ||
      sHour < 0 ||
      sHour > 23 ||
      eHour < 1 ||
      eHour > 24 ||
      sHour >= eHour
    ) {
      return res.status(400).json({
        message: "Start hour must be earlier than end hour (0-23 to 1-24).",
      });
    }

    const cleanBlocked = Array.isArray(blockedDates)
      ? [...new Set(blockedDates.filter((d) => typeof d === "string" && DATE_RE.test(d.trim())).map((d) => d.trim()))].slice(0, 60)
      : [];

    const existing = await Provider.findOne({ user: req.user._id });
    if (!existing) {
      return res.status(404).json({
        message: "Submit your provider verification profile before setting availability.",
      });
    }

    existing.availability = {
      days: cleanDays,
      startHour: sHour,
      endHour: eHour,
      blockedDates: cleanBlocked,
    };
    await existing.save();

    const populated = await Provider.findById(existing._id)
      .populate("user", "name email phone area role")
      .lean();

    return res.json({ provider: populated });
  } catch (err) {
    next(err);
  }
}

export async function getAvailableSlots(req, res, next) {
  try {
    const rawDate = typeof req.query?.date === "string" ? req.query.date.trim() : "";
    const defaultTomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000 + PKT_OFFSET_MS)
      .toISOString()
      .slice(0, 10);
    const targetDate = DATE_RE.test(rawDate) ? rawDate : defaultTomorrow;

    const { dayStart, dayEnd, weekday } = parsePktDay(targetDate);
    if (Number.isNaN(dayStart.getTime())) {
      return res.status(400).json({ message: "Invalid date format. Use YYYY-MM-DD." });
    }

    const verifiedProviders = await Provider.find({ verificationStatus: "verified" })
      .select("user category availability")
      .lean();

    const activeBookings = await Booking.find({
      status: { $in: ["Accepted", "On the way", "In Progress"] },
      scheduledAt: { $gte: dayStart, $lt: dayEnd },
      provider: { $ne: null },
    })
      .select("provider scheduledAt")
      .lean();

    const [y, m, d] = targetDate.split("-").map(Number);
    const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    const slots = hours.map((hour) => {
      const slotTime = Date.UTC(y, m - 1, d, hour, 0, 0) - PKT_OFFSET_MS;
      let availableProviders = 0;

      for (const prov of verifiedProviders) {
        const avail = prov.availability || {};
        const days = Array.isArray(avail.days) && avail.days.length > 0 ? avail.days : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const startH = Number.isFinite(avail.startHour) ? avail.startHour : 9;
        const endH = Number.isFinite(avail.endHour) ? avail.endHour : 18;
        const blocked = Array.isArray(avail.blockedDates) ? avail.blockedDates : [];

        if (!days.includes(weekday)) continue;
        if (blocked.includes(targetDate)) continue;
        if (hour < startH || hour >= endH) continue;

        const hasConflict = activeBookings.some((b) => {
          if (String(b.provider) !== String(prov.user)) return false;
          if (!b.scheduledAt) return false;
          return Math.abs(new Date(b.scheduledAt).getTime() - slotTime) < 60 * 60 * 1000;
        });
        if (!hasConflict) {
          availableProviders += 1;
        }
      }

      return {
        hour,
        label: `${String(hour).padStart(2, "0")}:00`,
        availableProviders,
        available: availableProviders > 0 || verifiedProviders.length === 0,
      };
    });

    return res.json({
      date: targetDate,
      weekday,
      verifiedProviderCount: verifiedProviders.length,
      slots,
    });
  } catch (err) {
    next(err);
  }
}

export async function listProviders(req, res, next) {
  try {
    const statusParam = req.query?.status;
    const filter = {};
    if (typeof statusParam === "string" && ["pending", "verified", "rejected"].includes(statusParam)) {
      filter.verificationStatus = statusParam;
    }

    const providers = await Provider.find(filter)
      .populate("user", "name email phone area role")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ providers });
  } catch (err) {
    next(err);
  }
}

export async function verifyProvider(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid provider ID." });
    }

    const { action, rejectionReason } = req.body || {};
    if (action !== "verify" && action !== "reject") {
      return res.status(400).json({ message: "Action must be either 'verify' or 'reject'." });
    }

    const provider = await Provider.findById(id);
    if (!provider) {
      return res.status(404).json({ message: "Provider application not found." });
    }

    provider.verificationStatus = action === "verify" ? "verified" : "rejected";
    provider.rejectionReason =
      action === "reject" && typeof rejectionReason === "string"
        ? rejectionReason.trim()
        : "";
    await provider.save();

    await Notification.create({
      user: provider.user,
      message:
        action === "verify"
          ? "Your Sahulat provider profile has been verified. You can now accept dispatch bookings."
          : `Your provider verification was rejected${provider.rejectionReason ? `: ${provider.rejectionReason}` : "."}`,
    });

    const populated = await Provider.findById(provider._id)
      .populate("user", "name email phone area role")
      .lean();

    return res.json({ provider: populated });
  } catch (err) {
    next(err);
  }
}

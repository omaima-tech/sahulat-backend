import crypto from "crypto";
import mongoose from "mongoose";
import Booking, { STATUSES } from "../models/Booking.js";
import Provider from "../models/Provider.js";
import Notification from "../models/Notification.js";

const VALID_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOT_WINDOW_MS = 60 * 60 * 1000;

async function generateTrackingNumber(attempt = 0) {
  const count = await Booking.countDocuments();
  const seq = 2100 + count + attempt;
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase().slice(0, 3);
  return `SHL-${seq}-${suffix}`;
}

async function attachVerifiedFlags(bookings) {
  const list = Array.isArray(bookings) ? bookings : [bookings];
  const providerIds = [
    ...new Set(
      list
        .map((b) => b?.provider?._id || b?.provider)
        .filter(Boolean)
        .map((id) => String(id))
    ),
  ];

  if (providerIds.length === 0) {
    return Array.isArray(bookings)
      ? list.map((b) => ({ ...b, providerVerified: false }))
      : { ...bookings, providerVerified: false };
  }

  const verifiedProfiles = await Provider.find({
    user: { $in: providerIds },
    verificationStatus: "verified",
  })
    .select("user category")
    .lean();

  const verifiedMap = new Map(verifiedProfiles.map((p) => [String(p.user), p]));

  const mapped = list.map((b) => {
    const pid = b?.provider?._id || b?.provider;
    const profile = pid ? verifiedMap.get(String(pid)) : null;
    return {
      ...b,
      providerVerified: Boolean(profile),
      providerCategory: profile?.category || null,
    };
  });

  return Array.isArray(bookings) ? mapped : mapped[0];
}

export async function publicTrackBooking(req, res, next) {
  try {
    const rawCode = req.params?.trackingNumber;
    if (typeof rawCode !== "string" || rawCode.trim().length < 3 || rawCode.trim().length > 40) {
      return res.status(400).json({ message: "Valid tracking number is required." });
    }

    const cleanCode = rawCode.trim().toUpperCase();
    const booking = await Booking.findOne({ trackingNumber: cleanCode })
      .populate("provider", "name")
      .lean();

    if (!booking) {
      return res.status(404).json({ message: "No booking found with that tracking number." });
    }

    let providerVerified = false;
    if (booking.provider?._id) {
      const profile = await Provider.findOne({
        user: booking.provider._id,
        verificationStatus: "verified",
      })
        .select("_id")
        .lean();
      providerVerified = Boolean(profile);
    }

    return res.json({
      publicTracking: true,
      booking: {
        trackingNumber: booking.trackingNumber,
        category: booking.category,
        area: booking.area,
        status: booking.status,
        scheduledAt: booking.scheduledAt || null,
        providerName: booking.provider?.name || null,
        providerVerified,
        statusHistory: (booking.statusHistory || []).map((entry) => ({
          status: entry.status,
          role: entry.role || "",
          note: entry.note || "",
          at: entry.at,
        })),
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function createBooking(req, res, next) {
  try {
    const { category, area, address, scheduledAt, amount } = req.body || {};

    if (typeof category !== "string" || !category.trim()) {
      return res.status(400).json({ message: "Service category is required." });
    }
    if (typeof area !== "string" || !area.trim()) {
      return res.status(400).json({ message: "Service area is required." });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      return res.status(400).json({ message: "Valid non-negative booking amount is required." });
    }

    let parsedDate;
    if (scheduledAt) {
      const candidate = new Date(scheduledAt);
      if (Number.isNaN(candidate.getTime())) {
        return res.status(400).json({ message: "Invalid scheduled date/time." });
      }
      if (candidate.getTime() < Date.now() - 5 * 60 * 1000) {
        return res.status(400).json({ message: "Scheduled time cannot be in the past." });
      }
      parsedDate = candidate;

      const windowStart = new Date(parsedDate.getTime() - SLOT_WINDOW_MS + 1);
      const windowEnd = new Date(parsedDate.getTime() + SLOT_WINDOW_MS - 1);
      const customerConflict = await Booking.findOne({
        customer: req.user._id,
        status: { $nin: ["Completed", "Cancelled"] },
        scheduledAt: { $gte: windowStart, $lte: windowEnd },
      }).lean();

      if (customerConflict) {
        return res.status(409).json({
          message: `Slot conflict: you already have booking ${customerConflict.trackingNumber} scheduled within this time window.`,
        });
      }
    }

    let created = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const trackingNumber = await generateTrackingNumber(attempt);
      try {
        created = await Booking.create({
          trackingNumber,
          customer: req.user._id,
          category: category.trim(),
          area: area.trim(),
          address: typeof address === "string" ? address.trim() : "",
          scheduledAt: parsedDate,
          amount: numericAmount,
          status: "Requested",
          statusHistory: [
            {
              status: "Requested",
              changedBy: req.user._id,
              role: req.user.role,
              note: "Booking submitted by customer.",
              at: new Date(),
            },
          ],
        });
        break;
      } catch (err) {
        if (err?.code === 11000 && attempt < 4) {
          continue;
        }
        throw err;
      }
    }

    await Notification.create({
      user: req.user._id,
      booking: created._id,
      message: `Booking ${created.trackingNumber} for ${created.category} has been created.`,
    });

    const populated = await Booking.findById(created._id)
      .populate("customer", "name email phone area")
      .populate("provider", "name email phone area")
      .lean();

    const enriched = await attachVerifiedFlags(populated);
    return res.status(201).json({
      booking: enriched,
      trackingNumber: created.trackingNumber,
    });
  } catch (err) {
    next(err);
  }
}

export async function listBookings(req, res, next) {
  try {
    const query = {};
    if (req.user.role === "customer") {
      query.customer = req.user._id;
    } else if (req.user.role === "provider") {
      query.provider = req.user._id;
    }

    const bookings = await Booking.find(query)
      .populate("customer", "name email phone area")
      .populate("provider", "name email phone area")
      .sort({ createdAt: -1 })
      .lean();

    const enriched = await attachVerifiedFlags(bookings);
    return res.json({ bookings: enriched });
  } catch (err) {
    next(err);
  }
}

export async function availableBookings(req, res, next) {
  try {
    const profile = await Provider.findOne({ user: req.user._id }).lean();
    if (!profile || profile.verificationStatus !== "verified") {
      return res.status(403).json({
        message: "Only verified service providers can view available dispatch bookings.",
      });
    }

    const bookings = await Booking.find({
      status: "Requested",
      provider: null,
    })
      .populate("customer", "name email phone area")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ bookings });
  } catch (err) {
    next(err);
  }
}

function canAccessBooking(booking, user, isVerifiedProvider = false) {
  if (!booking || !user) return false;
  if (user.role === "admin") return true;

  const customerId = String(booking.customer?._id || booking.customer || "");
  const providerId = String(booking.provider?._id || booking.provider || "");
  const userId = String(user._id);

  if (customerId === userId) return true;
  if (providerId && providerId === userId) return true;
  if (isVerifiedProvider && booking.status === "Requested" && !booking.provider) return true;
  return false;
}

export async function getBooking(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const booking = await Booking.findById(id)
      .populate("customer", "name email phone area")
      .populate("provider", "name email phone area")
      .lean();

    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    let isVerifiedProvider = false;
    if (req.user.role === "provider") {
      const profile = await Provider.findOne({ user: req.user._id }).lean();
      isVerifiedProvider = profile?.verificationStatus === "verified";
    }

    if (!canAccessBooking(booking, req.user, isVerifiedProvider)) {
      return res.status(403).json({ message: "You do not have permission to view this booking." });
    }

    const enriched = await attachVerifiedFlags(booking);
    return res.json({ booking: enriched });
  } catch (err) {
    next(err);
  }
}

export async function updateStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const { status, note } = req.body || {};
    if (typeof status !== "string" || !STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Invalid status. Allowed values: ${STATUSES.join(", ")}.`,
      });
    }

    const booking = await Booking.findById(id);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    const userId = String(req.user._id);
    const isOwnerCustomer = String(booking.customer) === userId;
    const isAssignedProvider = booking.provider && String(booking.provider) === userId;
    const cleanNote = typeof note === "string" ? note.trim() : "";

    if (req.user.role === "customer") {
      if (!isOwnerCustomer) {
        return res.status(403).json({ message: "You can only update your own bookings." });
      }
      if (status !== "Cancelled") {
        return res.status(403).json({ message: "Customers can only cancel active bookings." });
      }
      if (booking.status === "Completed" || booking.status === "Cancelled") {
        return res.status(400).json({ message: `Cannot cancel a ${booking.status} booking.` });
      }
    } else if (req.user.role === "provider") {
      const profile = await Provider.findOne({ user: req.user._id }).lean();
      if (!profile || profile.verificationStatus !== "verified") {
        return res.status(403).json({
          message: "Only verified providers can accept or update bookings.",
        });
      }

      if (status === "Accepted") {
        if (booking.status !== "Requested" || booking.provider) {
          return res.status(400).json({ message: "Booking is no longer available to accept." });
        }

        if (booking.scheduledAt) {
          const dt = new Date(booking.scheduledAt);
          const pkt = new Date(dt.getTime() + 5 * 60 * 60 * 1000);
          const dateStr = pkt.toISOString().slice(0, 10);
          const weekday = VALID_DAYS[pkt.getUTCDay()];
          const hour = pkt.getUTCHours();

          const avail = profile.availability || {};
          const days = Array.isArray(avail.days) && avail.days.length > 0 ? avail.days : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
          const startH = Number.isFinite(avail.startHour) ? avail.startHour : 9;
          const endH = Number.isFinite(avail.endHour) ? avail.endHour : 18;
          const blocked = Array.isArray(avail.blockedDates) ? avail.blockedDates : [];

          if (blocked.includes(dateStr)) {
            return res.status(409).json({
              message: `Schedule conflict: ${dateStr} is marked unavailable in your availability calendar.`,
            });
          }
          if (!days.includes(weekday)) {
            return res.status(409).json({
              message: `Schedule conflict: ${weekday} is outside your configured working days.`,
            });
          }
          if (hour < startH || hour >= endH) {
            return res.status(409).json({
              message: `Schedule conflict: ${hour}:00 falls outside your working hours (${startH}:00–${endH}:00).`,
            });
          }

          const windowStart = new Date(dt.getTime() - SLOT_WINDOW_MS + 1);
          const windowEnd = new Date(dt.getTime() + SLOT_WINDOW_MS - 1);
          const overlap = await Booking.findOne({
            _id: { $ne: booking._id },
            provider: req.user._id,
            status: { $in: ["Accepted", "On the way", "In Progress"] },
            scheduledAt: { $gte: windowStart, $lte: windowEnd },
          }).lean();

          if (overlap) {
            return res.status(409).json({
              message: `Slot conflict: you already have booking ${overlap.trackingNumber} scheduled around this time.`,
            });
          }
        }

        const claimed = await Booking.findOneAndUpdate(
          { _id: id, status: "Requested", provider: null },
          {
            $set: { provider: req.user._id, status: "Accepted" },
            $push: {
              statusHistory: {
                status: "Accepted",
                changedBy: req.user._id,
                role: req.user.role,
                note: cleanNote,
                at: new Date(),
              },
            },
          },
          { new: true }
        );

        if (!claimed) {
          return res.status(409).json({ message: "Booking was just accepted by another provider." });
        }

        await Notification.create({
          user: claimed.customer,
          booking: claimed._id,
          message: `Booking ${claimed.trackingNumber} was accepted by a verified provider.`,
        });

        const populatedClaimed = await Booking.findById(claimed._id)
          .populate("customer", "name email phone area")
          .populate("provider", "name email phone area")
          .lean();

        return res.json({ booking: await attachVerifiedFlags(populatedClaimed) });
      }

      if (!isAssignedProvider) {
        return res.status(403).json({ message: "You are not assigned to this booking." });
      }
      const allowedProgress = ["On the way", "In Progress", "Completed"];
      if (!allowedProgress.includes(status)) {
        return res.status(400).json({
          message: `Providers can transition assigned bookings to: ${allowedProgress.join(", ")}.`,
        });
      }
    } else if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Unauthorized role." });
    }

    booking.status = status;
    booking.statusHistory.push({
      status,
      changedBy: req.user._id,
      role: req.user.role,
      note: cleanNote,
      at: new Date(),
    });
    await booking.save();

    await Notification.create({
      user: booking.customer,
      booking: booking._id,
      message: `Booking ${booking.trackingNumber} status updated to "${status}".`,
    });

    if (booking.provider && String(booking.provider) !== userId) {
      await Notification.create({
        user: booking.provider,
        booking: booking._id,
        message: `Booking ${booking.trackingNumber} status updated to "${status}".`,
      });
    }

    const populated = await Booking.findById(booking._id)
      .populate("customer", "name email phone area")
      .populate("provider", "name email phone area")
      .lean();

    return res.json({ booking: await attachVerifiedFlags(populated) });
  } catch (err) {
    next(err);
  }
}

export async function getReceipt(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const booking = await Booking.findById(id)
      .populate("customer", "name email phone area")
      .populate("provider", "name email phone area")
      .lean();

    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    if (!canAccessBooking(booking, req.user, false)) {
      return res.status(403).json({ message: "You do not have permission to view this receipt." });
    }

    const enriched = await attachVerifiedFlags(booking);
    return res.json({
      receipt: {
        bookingId: String(enriched._id),
        trackingNumber: enriched.trackingNumber,
        category: enriched.category,
        area: enriched.area,
        address: enriched.address || "",
        scheduledAt: enriched.scheduledAt || null,
        amount: enriched.amount,
        paid: enriched.paid,
        status: enriched.status,
        customer: enriched.customer || null,
        provider: enriched.provider || null,
        providerVerified: Boolean(enriched.providerVerified),
        statusHistory: enriched.statusHistory || [],
        issuedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
}

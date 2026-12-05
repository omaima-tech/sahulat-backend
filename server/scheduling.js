var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { ValidationError } from "./security.js";
const ACTIVE_SLOT_STATUSES = /* @__PURE__ */ new Set(["requested", "accepted", "en_route", "in_progress"]);
const WEEKDAY_KEYS = ["0", "1", "2", "3", "4", "5", "6"];
function createDefaultAvailability(timezoneOffsetMinutes = 0) {
  return {
    timezoneOffsetMinutes,
    weekly: {
      "0": { enabled: false, startHour: 9, endHour: 17 },
      "1": { enabled: true, startHour: 8, endHour: 20 },
      "2": { enabled: true, startHour: 8, endHour: 20 },
      "3": { enabled: true, startHour: 8, endHour: 20 },
      "4": { enabled: true, startHour: 8, endHour: 20 },
      "5": { enabled: true, startHour: 8, endHour: 20 },
      "6": { enabled: true, startHour: 9, endHour: 18 }
    },
    blockedDates: [],
    blockedSlots: []
  };
}
__name(createDefaultAvailability, "createDefaultAvailability");
function normalizeAvailability(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ValidationError("Availability payload must be a valid schedule object.");
  }
  const obj = raw;
  const defaults = createDefaultAvailability();
  let timezoneOffsetMinutes = 0;
  if (obj.timezoneOffsetMinutes !== void 0) {
    const tz = Number(obj.timezoneOffsetMinutes);
    if (!Number.isFinite(tz) || tz < -720 || tz > 840) {
      throw new ValidationError("Invalid timezone offset.");
    }
    timezoneOffsetMinutes = Math.round(tz);
  }
  const weeklyInput = obj.weekly && typeof obj.weekly === "object" && !Array.isArray(obj.weekly) ? obj.weekly : {};
  const weekly = { ...defaults.weekly };
  for (const key of WEEKDAY_KEYS) {
    const dayRaw = weeklyInput[key];
    if (dayRaw && typeof dayRaw === "object" && !Array.isArray(dayRaw)) {
      const d = dayRaw;
      const enabled = Boolean(d.enabled);
      const startHour = Number(d.startHour);
      const endHour = Number(d.endHour);
      if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || startHour > 23 || endHour < 1 || endHour > 24 || startHour >= endHour) {
        throw new ValidationError(`Invalid working hours for day ${key}.`);
      }
      weekly[key] = { enabled, startHour, endHour };
    }
  }
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const blockedDates = [];
  if (Array.isArray(obj.blockedDates)) {
    for (const item of obj.blockedDates.slice(0, 180)) {
      if (typeof item === "string" && dateRe.test(item.trim())) {
        const clean = item.trim();
        if (!blockedDates.includes(clean)) blockedDates.push(clean);
      }
    }
  }
  const slotRe = /^\d{4}-\d{2}-\d{2}T\d{2}:00$/;
  const blockedSlots = [];
  if (Array.isArray(obj.blockedSlots)) {
    for (const item of obj.blockedSlots.slice(0, 500)) {
      if (typeof item === "string" && slotRe.test(item.trim())) {
        const clean = item.trim();
        if (!blockedSlots.includes(clean)) blockedSlots.push(clean);
      }
    }
  }
  return {
    timezoneOffsetMinutes,
    weekly,
    blockedDates: blockedDates.sort(),
    blockedSlots: blockedSlots.sort()
  };
}
__name(normalizeAvailability, "normalizeAvailability");
function toProviderWallClock(isoTimestamp, timezoneOffsetMinutes) {
  const shiftedMs = new Date(isoTimestamp).getTime() + timezoneOffsetMinutes * 6e4;
  const local = new Date(shiftedMs);
  const dateKey = local.toISOString().slice(0, 10);
  const weekday = String(local.getUTCDay());
  const hour = local.getUTCHours();
  const minute = local.getUTCMinutes();
  return {
    dateKey,
    weekday,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute
  };
}
__name(toProviderWallClock, "toProviderWallClock");
function checkProviderSlotConflict(params) {
  const { provider, scheduledIso, durationMinutes, providerBookings, excludeBookingId } = params;
  const availability = provider.availability ?? createDefaultAvailability();
  const newStartMs = new Date(scheduledIso).getTime();
  const newEndMs = newStartMs + durationMinutes * 6e4;
  for (const existing of providerBookings) {
    if (excludeBookingId && existing._id === excludeBookingId) continue;
    if (!ACTIVE_SLOT_STATUSES.has(existing.status)) continue;
    const exStartMs = new Date(existing.scheduledAt).getTime();
    const exDuration = existing.durationMinutes && existing.durationMinutes > 0 ? existing.durationMinutes : 60;
    const exEndMs = exStartMs + exDuration * 6e4;
    if (exStartMs < newEndMs && exEndMs > newStartMs) {
      return {
        ok: false,
        reason: `${provider.name} already has a conflicting booking (${existing.code}) during this time slot.`,
        conflictCode: existing.code
      };
    }
  }
  const tzOffset = availability.timezoneOffsetMinutes ?? 0;
  const wallStart = toProviderWallClock(scheduledIso, tzOffset);
  const dayRule = availability.weekly[wallStart.weekday];
  if (!dayRule || !dayRule.enabled) {
    return {
      ok: false,
      reason: `${provider.name} does not accept appointments on that day of the week.`
    };
  }
  if (availability.blockedDates.includes(wallStart.dateKey)) {
    return {
      ok: false,
      reason: `${provider.name} is marked unavailable on ${wallStart.dateKey}.`
    };
  }
  const endMinutesOfDay = wallStart.minutesOfDay + durationMinutes;
  if (wallStart.minutesOfDay < dayRule.startHour * 60 || endMinutesOfDay > dayRule.endHour * 60) {
    return {
      ok: false,
      reason: `Selected time falls outside ${provider.name}'s working hours (${String(dayRule.startHour).padStart(2, "0")}:00\u2013${String(dayRule.endHour).padStart(2, "0")}:00).`
    };
  }
  const firstHour = Math.floor(wallStart.minutesOfDay / 60);
  const lastHour = Math.floor((endMinutesOfDay - 1) / 60);
  for (let h = firstHour; h <= lastHour; h += 1) {
    const slotKey = `${wallStart.dateKey}T${String(h).padStart(2, "0")}:00`;
    if (availability.blockedSlots.includes(slotKey)) {
      return {
        ok: false,
        reason: `${provider.name} has blocked the ${String(h).padStart(2, "0")}:00 slot on ${wallStart.dateKey}.`
      };
    }
  }
  return { ok: true };
}
__name(checkProviderSlotConflict, "checkProviderSlotConflict");
function buildProviderDaySlots(params) {
  const { provider, dateKey, durationMinutes, providerBookings, includeBookingCodes = false } = params;
  const availability = provider.availability ?? createDefaultAvailability();
  const tzOffset = availability.timezoneOffsetMinutes ?? 0;
  const [yStr, mStr, dStr] = dateKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const dayDate = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const weekday = String(dayDate.getUTCDay());
  const dayRule = availability.weekly[weekday];
  const isDateBlocked = availability.blockedDates.includes(dateKey);
  const nowMs = Date.now();
  const slots = [];
  for (let hour = 7; hour <= 21; hour += 1) {
    const slotKey = `${dateKey}T${String(hour).padStart(2, "0")}:00`;
    const utcMs = Date.UTC(year, month - 1, day, hour, 0, 0) - tzOffset * 6e4;
    const timeIso = new Date(utcMs).toISOString();
    const slotEndMs = utcMs + durationMinutes * 6e4;
    let overlappingBooking;
    for (const existing of providerBookings) {
      if (!ACTIVE_SLOT_STATUSES.has(existing.status)) continue;
      const exStart = new Date(existing.scheduledAt).getTime();
      const exDuration = existing.durationMinutes && existing.durationMinutes > 0 ? existing.durationMinutes : 60;
      const exEnd = exStart + exDuration * 6e4;
      if (exStart < slotEndMs && exEnd > utcMs) {
        overlappingBooking = existing;
        break;
      }
    }
    let status = "available";
    if (overlappingBooking) {
      status = "booked";
    } else if (isDateBlocked) {
      status = "blocked";
    } else if (!dayRule?.enabled || hour < dayRule.startHour || hour * 60 + durationMinutes > dayRule.endHour * 60) {
      status = "outside_hours";
    } else {
      const lastHour = Math.floor((hour * 60 + durationMinutes - 1) / 60);
      for (let h = hour; h <= lastHour; h += 1) {
        const checkKey = `${dateKey}T${String(h).padStart(2, "0")}:00`;
        if (availability.blockedSlots.includes(checkKey)) {
          status = "blocked";
          break;
        }
      }
      if (status === "available" && utcMs < nowMs - 5 * 6e4) {
        status = "past";
      }
    }
    slots.push({
      hour,
      label: `${String(hour).padStart(2, "0")}:00`,
      slotKey,
      timeIso,
      status,
      ...includeBookingCodes && overlappingBooking ? { bookingCode: overlappingBooking.code } : {}
    });
  }
  return {
    dateKey,
    availability,
    slots
  };
}
__name(buildProviderDaySlots, "buildProviderDaySlots");
function buildReviewAggregationReport(params) {
  const { bookings, services, providers, fullCustomerNames = false } = params;
  const reviewed = bookings.filter((b) => b.status === "completed" && b.review).sort((a, b) => (b.review.createdAt || b.updatedAt).localeCompare(a.review.createdAt || a.updatedAt));
  const totalReviews = reviewed.length;
  const sumRatings = reviewed.reduce((s, b) => s + (b.review?.rating ?? 0), 0);
  const averageRating = totalReviews > 0 ? Number((sumRatings / totalReviews).toFixed(2)) : 0;
  const positiveCount = reviewed.filter((b) => (b.review?.rating ?? 0) >= 4).length;
  const positiveRatePct = totalReviews > 0 ? Math.round(positiveCount / totalReviews * 100) : 0;
  const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const b of reviewed) {
    const r = Math.min(5, Math.max(1, Math.round(b.review.rating)));
    starCounts[r] += 1;
  }
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: starCounts[stars],
    pct: totalReviews > 0 ? Math.round(starCounts[stars] / totalReviews * 100) : 0
  }));
  const byService = services.map((svc) => {
    const items = reviewed.filter((b) => b.serviceId === svc._id);
    const count = items.length;
    const avg = count > 0 ? Number((items.reduce((s, b) => s + b.review.rating, 0) / count).toFixed(2)) : 0;
    const pos = count > 0 ? Math.round(items.filter((b) => b.review.rating >= 4).length / count * 100) : 0;
    return {
      serviceId: svc._id,
      serviceTitle: svc.title,
      category: svc.category,
      reviewCount: count,
      averageRating: avg,
      positiveRatePct: pos
    };
  }).sort((a, b) => b.reviewCount - a.reviewCount || b.averageRating - a.averageRating);
  const byProvider = providers.filter((p) => p.role === "provider").map((p) => {
    const items = reviewed.filter((b) => b.providerId === p._id);
    const count = items.length;
    const avg = count > 0 ? Number((items.reduce((s, b) => s + b.review.rating, 0) / count).toFixed(2)) : p.rating;
    const pos = count > 0 ? Math.round(items.filter((b) => b.review.rating >= 4).length / count * 100) : 0;
    return {
      providerId: p._id,
      providerName: p.name,
      specialty: p.specialty,
      city: p.city,
      verified: p.verified,
      reviewCount: count > 0 ? count : p.reviewCount,
      averageRating: avg,
      completedJobs: p.completedJobs,
      positiveRatePct: pos
    };
  }).sort((a, b) => b.averageRating - a.averageRating || b.reviewCount - a.reviewCount);
  const areaMap = /* @__PURE__ */ new Map();
  for (const b of reviewed) {
    const areaName = b.area?.trim() || "Metro Central";
    const current = areaMap.get(areaName) ?? { sum: 0, count: 0 };
    current.sum += b.review.rating;
    current.count += 1;
    areaMap.set(areaName, current);
  }
  const byArea = Array.from(areaMap.entries()).map(([area, stats]) => ({
    area,
    reviewCount: stats.count,
    averageRating: Number((stats.sum / stats.count).toFixed(2))
  })).sort((a, b) => b.reviewCount - a.reviewCount || b.averageRating - a.averageRating);
  const reviews = reviewed.map((b) => {
    const parts = b.customerName.trim().split(/\s+/);
    const anonymized = parts.length > 1 ? `${parts[0]} ${parts[1][0].toUpperCase()}.` : parts[0] || "Customer";
    return {
      bookingId: b._id,
      bookingCode: b.code,
      serviceId: b.serviceId,
      serviceTitle: b.serviceTitle,
      category: b.category,
      area: b.area?.trim() || "Metro Central",
      providerId: b.providerId,
      providerName: b.providerName,
      customerDisplayName: fullCustomerNames ? b.customerName : anonymized,
      rating: b.review.rating,
      comment: b.review.comment,
      createdAt: b.review.createdAt
    };
  });
  return {
    summary: {
      totalReviews,
      averageRating,
      positiveRatePct,
      distribution
    },
    byService,
    byProvider,
    byArea,
    reviews
  };
}
__name(buildReviewAggregationReport, "buildReviewAggregationReport");
export {
  buildProviderDaySlots,
  buildReviewAggregationReport,
  checkProviderSlotConflict,
  createDefaultAvailability,
  normalizeAvailability,
  toProviderWallClock
};

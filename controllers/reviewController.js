import Review from "../models/Review.js";
import Booking from "../models/Booking.js";

export const STARTER_REVIEWS = [
  {
    reviewerName: "Tariq & Ayesha Mehmood",
    city: "DHA Phase 6, Lahore",
    discipline: "Hybrid Solar & Smart Electrical",
    rating: 5,
    comment:
      "Sahulat balanced our three-phase load and commissioned a 15kW hybrid array cleanly. Their QR tracking log made every breaker test and handover milestone transparent.",
    commentUr:
      "سہولت نے ہمارے تھری فیز لوڈ کو متوازن کیا اور 15 کلوواٹ ہائبرڈ سولر سسٹم نہایت صفائی سے نصب کیا۔ کیو آر ٹریکنگ کے باعث ہر مرحلہ مکمل شفاف رہا۔",
    projectRef: "SHL-2041-K9M",
    verifiedBooking: true,
    createdAt: new Date("2026-08-18T10:00:00.000Z"),
  },
  {
    reviewerName: "Dr. Kamran Qureshi",
    city: "F-7/2, Islamabad",
    discipline: "Concealed Inverter HVAC",
    rating: 5,
    comment:
      "Zero visible condensate staining and whisper-quiet plenum balancing across 5 bedrooms. Easily the most disciplined MEP crew we have hired.",
    commentUr:
      "پانچوں بیڈرومز میں بغیر کسی نمی یا شور کے بہترین کولنگ اور متوازن ایئر فلو فراہم کیا گیا۔ انتہائی منظم اور پیشہ ور انجینئرنگ ٹیم۔",
    projectRef: "SHL-2042-B4R",
    verifiedBooking: true,
    createdAt: new Date("2026-08-14T10:00:00.000Z"),
  },
  {
    reviewerName: "Nadia & Salman Raza",
    city: "Clifton Block 4, Karachi",
    discipline: "Pressurized Hydro-Manifold",
    rating: 5,
    comment:
      "They replaced corroded risers with pressure-tested manifolds in 48 hours without breaking surrounding marble finishes. TDS telemetry stays rock steady.",
    commentUr:
      "ماربل کو نقصان پہنچائے بغیر 48 گھنٹوں میں پرانی پائپ لائنز تبدیل کر کے پریشر ٹیسٹڈ مینی فولڈ نصب کیا۔ پانی کا پریشر اور فلٹریشن اب بہترین ہے۔",
    projectRef: "SHL-2039-M8P",
    verifiedBooking: true,
    createdAt: new Date("2026-08-05T10:00:00.000Z"),
  },
  {
    reviewerName: "Omer Farooq Malik",
    city: "Gulberg III, Lahore",
    discipline: "Biometric Access & Smart Telemetry",
    rating: 5,
    comment:
      "Integrated gate access, CCTV PoE conduits, and automated surge protection with crisp labeling inside the main DB panel.",
    commentUr:
      "گیٹ بائیومیٹرک سیکیورٹی، سی سی ٹی وی اور سرج پروٹیکشن کو مین ڈی بی پینل میں صاف لیبلنگ کے ساتھ منسلک کیا۔",
    projectRef: "SHL-2036-T3N",
    verifiedBooking: true,
    createdAt: new Date("2026-07-29T10:00:00.000Z"),
  },
  {
    reviewerName: "Hina & Bilal Siddiqui",
    city: "Bahria Town, Rawalpindi",
    discipline: "Thermal Roof Shield & Generator Enclosure",
    rating: 4,
    comment:
      "Top-floor bedroom temperatures dropped noticeably after elastomeric roof coating and generator sound attenuation. Thorough pre-audit dossier.",
    commentUr:
      "روف تھرمل کوٹنگ اور جنریٹر اکوسٹک انکلوژر کے بعد بالائی منزل کا درجہ حرارت واضح طور پر کم ہوا اور شور بھی ختم ہو گیا۔",
    projectRef: "SHL-2031-L5W",
    verifiedBooking: true,
    createdAt: new Date("2026-07-19T10:00:00.000Z"),
  },
];

async function ensureStarterReviewsInDb() {
  const existingCount = await Review.estimatedDocumentCount();
  if (existingCount === 0) {
    await Review.insertMany(STARTER_REVIEWS);
  }
}

async function computeMongoSummary() {
  const [agg] = await Review.aggregate([
    {
      $group: {
        _id: null,
        totalCount: { $sum: 1 },
        avgRating: { $avg: "$rating" },
        verifiedCount: {
          $sum: { $cond: [{ $eq: ["$verifiedBooking", true] }, 1, 0] },
        },
      },
    },
  ]);

  if (!agg) {
    return { avgRating: 5.0, totalCount: 0, verifiedCount: 0 };
  }

  return {
    avgRating: Number((agg.avgRating || 5).toFixed(1)),
    totalCount: agg.totalCount || 0,
    verifiedCount: agg.verifiedCount || 0,
  };
}

function serializeReview(doc) {
  return {
    id: String(doc._id),
    _id: doc._id,
    reviewerName: doc.reviewerName,
    city: doc.city,
    discipline: doc.discipline,
    rating: doc.rating,
    comment: doc.comment,
    commentUr: doc.commentUr || doc.comment,
    projectRef: doc.projectRef || "Direct Client Feedback",
    verifiedBooking: Boolean(doc.verifiedBooking),
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString().slice(0, 10) : "",
  };
}

export async function listReviews(req, res, next) {
  try {
    await ensureStarterReviewsInDb();

    const query = {};
    if (req.query.filter === "verified") {
      query.verifiedBooking = true;
    }
    if (typeof req.query.discipline === "string" && req.query.discipline.trim()) {
      query.discipline = req.query.discipline.trim();
    }

    const [reviews, summary] = await Promise.all([
      Review.find(query).sort({ createdAt: -1 }).limit(100).lean(),
      computeMongoSummary(),
    ]);

    return res.json({
      reviews: reviews.map(serializeReview),
      summary,
    });
  } catch (err) {
    next(err);
  }
}

export async function createReview(req, res, next) {
  try {
    const body = req.body || {};
    const cleanName = typeof body.reviewerName === "string" ? body.reviewerName.trim().slice(0, 80) : "";
    const cleanCity = typeof body.city === "string" && body.city.trim() ? body.city.trim().slice(0, 80) : "Lahore";
    const cleanDiscipline =
      typeof body.discipline === "string" && body.discipline.trim()
        ? body.discipline.trim().slice(0, 120)
        : "Whole-Residence Engineering Audit";
    const cleanComment = typeof body.comment === "string" ? body.comment.trim().slice(0, 600) : "";
    const numRating = Math.min(5, Math.max(1, Math.round(Number(body.rating) || 5)));
    const rawTrack = typeof body.trackingCode === "string" ? body.trackingCode.trim().toUpperCase() : "";

    if (cleanName.length < 2 || cleanComment.length < 8) {
      return res.status(400).json({
        message: "Please provide your name (at least 2 chars) and feedback (at least 8 chars).",
      });
    }

    let matchedBooking = null;
    if (rawTrack) {
      matchedBooking = await Booking.findOne({ trackingNumber: rawTrack }).select("_id trackingNumber").lean();
    }

    const created = await Review.create({
      reviewerName: cleanName,
      city: cleanCity,
      discipline: cleanDiscipline,
      rating: numRating,
      comment: cleanComment,
      commentUr: cleanComment,
      projectRef: matchedBooking ? matchedBooking.trackingNumber : rawTrack || "Direct Client Feedback",
      verifiedBooking: Boolean(matchedBooking),
      booking: matchedBooking ? matchedBooking._id : null,
      user: req.user?._id || null,
    });

    const summary = await computeMongoSummary();

    return res.status(201).json({
      review: serializeReview(created),
      summary,
    });
  } catch (err) {
    next(err);
  }
}

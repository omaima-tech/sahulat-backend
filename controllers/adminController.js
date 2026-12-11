import User from "../models/User.js";
import Provider from "../models/Provider.js";
import Booking from "../models/Booking.js";

export async function dashboard(_req, res, next) {
  try {
    const [
      totalUsers,
      totalCustomers,
      totalProviders,
      pendingProviders,
      verifiedProviders,
      totalBookings,
      activeBookings,
      completedBookings,
      paidSummary,
      byStatusRaw,
      byCategoryRaw,
      byAreaRaw,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: "customer" }),
      User.countDocuments({ role: "provider" }),
      Provider.countDocuments({ verificationStatus: "pending" }),
      Provider.countDocuments({ verificationStatus: "verified" }),
      Booking.countDocuments(),
      Booking.countDocuments({ status: { $nin: ["Completed", "Cancelled"] } }),
      Booking.countDocuments({ status: "Completed" }),
      Booking.aggregate([
        { $match: { paid: true } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Booking.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            revenue: { $sum: { $cond: ["$paid", "$amount", 0] } },
          },
        },
        { $sort: { count: -1 } },
      ]),
      Booking.aggregate([
        {
          $group: {
            _id: "$category",
            count: { $sum: 1 },
            revenue: { $sum: { $cond: ["$paid", "$amount", 0] } },
          },
        },
        { $sort: { count: -1 } },
      ]),
      Booking.aggregate([
        {
          $group: {
            _id: "$area",
            count: { $sum: 1 },
            revenue: { $sum: { $cond: ["$paid", "$amount", 0] } },
          },
        },
        { $sort: { count: -1 } },
      ]),
    ]);

    const paidRevenue = paidSummary[0]?.total || 0;
    const bookingsByStatus = byStatusRaw.map((r) => ({
      status: r._id || "Unknown",
      count: r.count,
      revenue: r.revenue || 0,
    }));
    const bookingsByCategory = byCategoryRaw.map((r) => ({
      category: r._id || "Other",
      count: r.count,
      revenue: r.revenue || 0,
    }));
    const bookingsByArea = byAreaRaw.map((r) => ({
      area: r._id || "Unspecified",
      count: r.count,
      revenue: r.revenue || 0,
    }));

    const summary = {
      totalUsers,
      totalCustomers,
      totalProviders,
      pendingProviders,
      verifiedProviders,
      totalBookings,
      activeBookings,
      completedBookings,
      paidRevenue,
      bookingsByStatus,
      bookingsByCategory,
      bookingsByArea,
    };

    return res.json({
      dashboard: summary,
      stats: summary,
    });
  } catch (err) {
    next(err);
  }
}

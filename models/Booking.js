import mongoose from "mongoose";

export const STATUSES = ["Requested", "Accepted", "On the way", "In Progress", "Completed", "Cancelled"];

// History entries are only ever pushed, never edited or removed
const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: STATUSES, required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    role: String,
    note: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    trackingNumber: { type: String, required: true, unique: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    category: { type: String, required: true },
    area: { type: String, required: true },
    address: String,
    scheduledAt: Date,
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: STATUSES, default: "Requested" },
    statusHistory: { type: [historySchema], default: [] },
    paid: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model("Booking", bookingSchema);

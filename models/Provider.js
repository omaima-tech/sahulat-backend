import mongoose from "mongoose";

const providerSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    category: { type: String, required: true },
    areas: [String],
    documents: [
      {
        docType: { type: String, default: "other" },
        url: String,
        publicId: String,
        _id: false,
      },
    ],
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
    },
    rejectionReason: String,
    availability: {
      days: {
        type: [String],
        default: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      },
      startHour: { type: Number, default: 9, min: 0, max: 23 },
      endHour: { type: Number, default: 18, min: 1, max: 24 },
      blockedDates: { type: [String], default: [] },
    },
  },
  { timestamps: true }
);

export default mongoose.model("Provider", providerSchema);

import mongoose from "mongoose";

const reviewSchema = new mongoose.Schema(
  {
    reviewerName: { type: String, required: true, trim: true, maxlength: 80 },
    city: { type: String, required: true, trim: true, maxlength: 80, default: "Lahore" },
    discipline: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      default: "Whole-Residence Engineering Audit",
    },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxlength: 600 },
    commentUr: { type: String, trim: true, maxlength: 600, default: "" },
    projectRef: { type: String, trim: true, maxlength: 60, default: "Direct Client Feedback" },
    verifiedBooking: { type: Boolean, default: false },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
  },
  { timestamps: true }
);

reviewSchema.index({ createdAt: -1 });
reviewSchema.index({ verifiedBooking: 1, createdAt: -1 });

export default mongoose.model("Review", reviewSchema);

import mongoose from "mongoose";

const walletSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  balance: { type: Number, default: 0 },
});

const transactionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["topup", "payment"], required: true },
    amount: { type: Number, required: true, min: 0 },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", default: null },
    idempotencyKey: { type: String, required: true },
  },
  { timestamps: true }
);

// Same key cannot be used twice by the same user (prevents double charge)
transactionSchema.index({ user: 1, idempotencyKey: 1 }, { unique: true });

export const Transaction = mongoose.model("Transaction", transactionSchema);
export default mongoose.model("Wallet", walletSchema);

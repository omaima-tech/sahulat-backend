import mongoose from "mongoose";
import Wallet, { Transaction } from "../models/Wallet.js";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";

async function findOrCreateWallet(userId) {
  let wallet = await Wallet.findOne({ user: userId });
  if (!wallet) {
    wallet = await Wallet.create({ user: userId, balance: 0 });
  }
  return wallet;
}

export async function getWallet(req, res, next) {
  try {
    const wallet = await findOrCreateWallet(req.user._id);
    const transactions = await Transaction.find({ user: req.user._id })
      .populate("booking", "trackingNumber category amount")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      wallet,
      balance: wallet.balance,
      transactions,
    });
  } catch (err) {
    next(err);
  }
}

export async function topUp(req, res, next) {
  try {
    const idempotencyKey = req.get("Idempotency-Key")?.trim();
    if (!idempotencyKey) {
      return res.status(400).json({ message: "Idempotency-Key header is required." });
    }

    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: "Top-up amount must be greater than zero." });
    }

    const existingTx = await Transaction.findOne({
      user: req.user._id,
      idempotencyKey,
    }).lean();

    if (existingTx) {
      const wallet = await findOrCreateWallet(req.user._id);
      return res.json({
        wallet,
        balance: wallet.balance,
        transaction: existingTx,
        idempotentReplay: true,
      });
    }

    let transaction;
    try {
      transaction = await Transaction.create({
        user: req.user._id,
        type: "topup",
        amount,
        idempotencyKey,
      });
    } catch (err) {
      if (err?.code === 11000) {
        const replayTx = await Transaction.findOne({
          user: req.user._id,
          idempotencyKey,
        }).lean();
        const wallet = await findOrCreateWallet(req.user._id);
        return res.json({
          wallet,
          balance: wallet.balance,
          transaction: replayTx,
          idempotentReplay: true,
        });
      }
      throw err;
    }

    const wallet = await Wallet.findOneAndUpdate(
      { user: req.user._id },
      { $inc: { balance: amount } },
      { upsert: true, new: true }
    );

    return res.status(201).json({
      wallet,
      balance: wallet.balance,
      transaction,
    });
  } catch (err) {
    next(err);
  }
}

export async function payBooking(req, res, next) {
  try {
    const { bookingId } = req.params;
    if (!mongoose.isValidObjectId(bookingId)) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const idempotencyKey = req.get("Idempotency-Key")?.trim();
    if (!idempotencyKey) {
      return res.status(400).json({ message: "Idempotency-Key header is required." });
    }

    const existingTx = await Transaction.findOne({
      user: req.user._id,
      idempotencyKey,
    }).lean();

    if (existingTx) {
      const wallet = await findOrCreateWallet(req.user._id);
      const booking = await Booking.findById(bookingId).lean();
      return res.json({
        wallet,
        balance: wallet.balance,
        booking,
        transaction: existingTx,
        idempotentReplay: true,
      });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }
    if (String(booking.customer) !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only pay for your own bookings." });
    }
    if (booking.status === "Cancelled") {
      return res.status(400).json({ message: "Cannot pay for a cancelled booking." });
    }
    if (booking.paid) {
      return res.status(400).json({ message: "This booking has already been paid." });
    }

    const wallet = await findOrCreateWallet(req.user._id);
    if (wallet.balance < booking.amount) {
      return res.status(400).json({
        message: "Insufficient wallet balance. Please top up your wallet first.",
      });
    }

    let transaction;
    try {
      transaction = await Transaction.create({
        user: req.user._id,
        type: "payment",
        amount: booking.amount,
        booking: booking._id,
        idempotencyKey,
      });
    } catch (err) {
      if (err?.code === 11000) {
        const replayTx = await Transaction.findOne({
          user: req.user._id,
          idempotencyKey,
        }).lean();
        const latestWallet = await findOrCreateWallet(req.user._id);
        return res.json({
          wallet: latestWallet,
          balance: latestWallet.balance,
          booking,
          transaction: replayTx,
          idempotentReplay: true,
        });
      }
      throw err;
    }

    const updatedWallet = await Wallet.findOneAndUpdate(
      { user: req.user._id, balance: { $gte: booking.amount } },
      { $inc: { balance: -booking.amount } },
      { new: true }
    );

    if (!updatedWallet) {
      await Transaction.deleteOne({ _id: transaction._id });
      return res.status(400).json({ message: "Insufficient wallet balance." });
    }

    booking.paid = true;
    await booking.save();

    await Notification.create({
      user: req.user._id,
      booking: booking._id,
      message: `Payment of PKR ${booking.amount} received for booking ${booking.trackingNumber}.`,
    });

    return res.json({
      wallet: updatedWallet,
      balance: updatedWallet.balance,
      booking,
      transaction,
    });
  } catch (err) {
    next(err);
  }
}

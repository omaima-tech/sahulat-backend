import mongoose from "mongoose";
import Notification from "../models/Notification.js";

export async function listNotifications(req, res, next) {
  try {
    const notifications = await Notification.find({ user: req.user._id })
      .populate("booking", "trackingNumber category status")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.json({ notifications });
  } catch (err) {
    next(err);
  }
}

export async function unreadCount(req, res, next) {
  try {
    const count = await Notification.countDocuments({
      user: req.user._id,
      read: false,
    });

    return res.json({ count, unreadCount: count });
  } catch (err) {
    next(err);
  }
}

export async function markRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid notification ID." });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: id, user: req.user._id },
      { $set: { read: true } },
      { new: true }
    ).lean();

    if (!notification) {
      return res.status(404).json({ message: "Notification not found." });
    }

    return res.json({ notification });
  } catch (err) {
    next(err);
  }
}

export async function markAllRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { user: req.user._id, read: false },
      { $set: { read: true } }
    );

    return res.json({ updated: result.modifiedCount || 0 });
  } catch (err) {
    next(err);
  }
}

import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import User from "../models/User.js";
import Provider from "../models/Provider.js";
import Wallet from "../models/Wallet.js";
import Review from "../models/Review.js";
import { STARTER_REVIEWS } from "../controllers/reviewController.js";

async function seed() {
  await connectDB();

  const seedPassword = process.env.SEED_PASSWORD || "Password123!";
  const hashedPassword = await bcrypt.hash(seedPassword, 10);

  const admin = await User.findOneAndUpdate(
    { email: "admin@sahulat.pk" },
    {
      $setOnInsert: {
        name: "Sahulat Operations Admin",
        email: "admin@sahulat.pk",
        password: hashedPassword,
        role: "admin",
        phone: "+92 300 0000001",
        area: "Gulberg III, Lahore",
      },
    },
    { upsert: true, new: true }
  );

  const customer = await User.findOneAndUpdate(
    { email: "customer@sahulat.pk" },
    {
      $setOnInsert: {
        name: "Zainab Farooq",
        email: "customer@sahulat.pk",
        password: hashedPassword,
        role: "customer",
        phone: "+92 300 5550101",
        area: "DHA Phase 6, Lahore",
      },
    },
    { upsert: true, new: true }
  );

  await Wallet.findOneAndUpdate(
    { user: customer._id },
    { $setOnInsert: { user: customer._id, balance: 25000 } },
    { upsert: true, new: true }
  );

  const providerUser = await User.findOneAndUpdate(
    { email: "provider@sahulat.pk" },
    {
      $setOnInsert: {
        name: "Engr. Bilal Qureshi",
        email: "provider@sahulat.pk",
        password: hashedPassword,
        role: "provider",
        phone: "+92 300 5550202",
        area: "Gulberg III, Lahore",
      },
    },
    { upsert: true, new: true }
  );

  await Provider.findOneAndUpdate(
    { user: providerUser._id },
    {
      $setOnInsert: {
        user: providerUser._id,
        category: "Hybrid Solar & Smart Electrical",
        areas: ["Gulberg III, Lahore", "DHA Phase 6, Lahore", "Model Town, Lahore"],
        documents: [],
        verificationStatus: "verified",
      },
    },
    { upsert: true, new: true }
  );

  for (const rev of STARTER_REVIEWS) {
    await Review.findOneAndUpdate(
      { projectRef: rev.projectRef, reviewerName: rev.reviewerName },
      { $setOnInsert: rev },
      { upsert: true, new: true }
    );
  }

  console.log("Seed complete:", {
    admin: admin.email,
    customer: customer.email,
    provider: providerUser.email,
    reviews: STARTER_REVIEWS.length,
  });

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

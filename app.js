import dns from "node:dns";
dns.setServers(["8.8.8.8", "8.8.4.4"]);
import "dotenv/config";
import express from "express";
import cors from "cors";
import connectDB from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import providerRoutes from "./routes/providerRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import walletRoutes from "./routes/walletRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import reviewRoutes from "./routes/reviewRoutes.js";
import { parseCookies, SESSION_COOKIE_NAME } from "./middleware/auth.js";

const app = express();
app.set("trust proxy", 1);

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000,http://localhost:5173")
  .split(",")
  .map((s) => s.trim().replace(/\/$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "X-Requested-With"],
  })
);
app.use(express.json());

// CSRF check on cookie-authenticated mutations when Bearer header is absent
app.use((req, res, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    return next();
  }
  const hasBearer = Boolean(req.headers.authorization?.startsWith("Bearer "));
  const cookies = parseCookies(req);
  if (!hasBearer && cookies[SESSION_COOKIE_NAME]) {
    const customHeader = req.headers["x-requested-with"];
    const origin = String(req.headers.origin || "").replace(/\/$/, "");
    const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
    const originMatchesHost =
      origin &&
      expectedHost &&
      (() => {
        try {
          return new URL(origin).host.toLowerCase() === expectedHost;
        } catch {
          return false;
        }
      })();
    const originAllowed = origin && (allowedOrigins.includes(origin) || originMatchesHost);
    if (customHeader !== "SahulatWebClient" && !originAllowed) {
      return res.status(403).json({ message: "Cross-site mutation rejected." });
    }
  }
  next();
});

// DB connection per request (cached, so it reuses the connection on Vercel)
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    next(err);
  }
});

app.get("/api/health", (req, res) => res.json({ status: "ok", service: "sahulat-api" }));
app.use("/api/auth", authRoutes);
app.use("/api/providers", providerRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/reviews", reviewRoutes);

app.use((req, res) => {
  console.log("404:", req.method, req.originalUrl);
  res.status(404).json({ message: "Route not found" });
});
app.use((err, req, res, next) => {
  const status =
    err.name === "ValidationError" || err.name === "CastError" ? 400 : err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ message: err.message || "Server error" });
});

// Vercel sets VERCEL=1, so listen only on local machine
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => console.log(`Sahulat API running on http://localhost:${PORT}`));
}

export default app;
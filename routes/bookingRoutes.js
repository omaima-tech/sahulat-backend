import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import {
  createBooking,
  listBookings,
  availableBookings,
  getBooking,
  updateStatus,
  getReceipt,
  publicTrackBooking,
} from "../controllers/bookingController.js";

const router = Router();

router.get("/track/:trackingNumber", publicTrackBooking);

router.use(protect);

router.post("/", authorize("customer"), createBooking);
router.get("/", listBookings);
router.get("/available", authorize("provider"), availableBookings);
router.get("/:id", getBooking);
router.patch("/:id/status", updateStatus);
router.get("/:id/receipt", getReceipt);

export default router;

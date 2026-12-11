import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { getWallet, topUp, payBooking } from "../controllers/walletController.js";

const router = Router();

router.use(protect, authorize("customer"));

router.get("/", getWallet);
router.post("/topup", topUp);
router.post("/pay/:bookingId", payBooking);

export default router;

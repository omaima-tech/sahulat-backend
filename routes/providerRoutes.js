import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { documentUpload } from "../middleware/upload.js";
import {
  getMyProfile,
  applyAsProvider,
  updateAvailability,
  getAvailableSlots,
} from "../controllers/providerController.js";

const router = Router();

router.get("/slots", getAvailableSlots);
router.get("/me", protect, authorize("provider"), getMyProfile);
router.post("/apply", protect, authorize("provider"), documentUpload, applyAsProvider);
router.patch("/availability", protect, authorize("provider"), updateAvailability);

export default router;

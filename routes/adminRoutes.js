import { Router } from "express";
import { protect, authorize } from "../middleware/auth.js";
import { dashboard } from "../controllers/adminController.js";
import { listProviders, verifyProvider } from "../controllers/providerController.js";

const router = Router();

router.use(protect, authorize("admin"));

router.get("/dashboard", dashboard);
router.get("/providers", listProviders);
router.patch("/providers/:id/verify", verifyProvider);

export default router;

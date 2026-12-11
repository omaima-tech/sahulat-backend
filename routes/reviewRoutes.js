import { Router } from "express";
import { createReview, listReviews } from "../controllers/reviewController.js";
import { optionalAuth } from "../middleware/auth.js";

const router = Router();

router.get("/", listReviews);
router.post("/", optionalAuth, createReview);

export default router;

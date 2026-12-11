import { Router } from "express";
import { register, registerAdmin, login, me, logout } from "../controllers/authController.js";
import { protect } from "../middleware/auth.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.post("/admin/register", registerAdmin);
router.post("/logout", logout);
router.get("/me", protect, me);

export default router;

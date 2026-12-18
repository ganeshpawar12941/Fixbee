import { Router } from "express";
import ApiResponse from "../utils/ApiResponse.js";
import authRoutes from "./auth.routes.js";
import complaintRoutes from "./complaint.routes.js";
import notificationRoutes from "./notification.routes.js";
import dashboardRoutes from "./dashboard.routes.js";
import adminRoutes from "./admin.routes.js";
import protect from "../middlewares/auth.middleware.js";
import { getLikedComplaintsController } from "../controllers/complaint.controller.js";

const router = Router();

/**
 * Health-check / root endpoint.
 * GET /api/v1/health
 */
router.get("/health", (_req, res) => {
  res
    .status(200)
    .json(new ApiResponse(200, { uptime: process.uptime() }, "FixBee API is healthy 🐝"));
});

router.use("/auth", authRoutes);

router.use("/complaints", complaintRoutes);
router.get("/liked-complaints", protect, getLikedComplaintsController);

router.use("/notifications", notificationRoutes);

router.use("/dashboard", dashboardRoutes);

router.use("/admin", adminRoutes);

export default router;

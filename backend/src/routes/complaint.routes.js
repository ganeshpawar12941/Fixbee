import { Router } from "express";
import upload, {
  verifyUploadedImage,
} from "../middlewares/upload.middleware.js";
import protect from "../middlewares/auth.middleware.js";

import {
  createComplaintController,
  getMyComplaintsController,
  getComplaintByIdController,
  getManagementComplaintsController,
  addAdditionalInfoController,
  updateComplaintStatusController,
  resolveComplaintController,
  generateComplaintDetailsController,
  getPublicComplaintFeedController,
  toggleComplaintLikeController,
  updateComplaintController,
  deleteComplaintController,
  getComplaintByDraftIdController,
  getLikedComplaintsController,
  decrementRejectedComplaintStrikeController,

} from "../controllers/complaint.controller.js";

const router = Router();

// All complaint routes require authentication
router.use(protect);


// Student routes

// Public complaint feed
router.get("/feed", getPublicComplaintFeedController);

// Complaints liked by the authenticated user
router.get("/liked", getLikedComplaintsController);

router.get("/my", getMyComplaintsController);

// Management routes
router.get("/management", getManagementComplaintsController);

// Like or unlike a complaint
router.patch("/:id/like", toggleComplaintLikeController);

router.post(
  "/generate-details",
  upload.single("complaintImage"),
  verifyUploadedImage,
  generateComplaintDetailsController
);

router.post(
  "/",
  upload.single("complaintImage"),
  verifyUploadedImage,
  createComplaintController
);

router.get("/draft-submissions/:draftId", getComplaintByDraftIdController);

// Update own complaint
router.patch("/:id", updateComplaintController);

// Delete own complaint
router.delete("/:id", deleteComplaintController);

// Additional information for an existing complaint
router.post("/:id/additional-info", addAdditionalInfoController);

router.patch("/:id/status", updateComplaintStatusController);

router.patch("/:id/decrement-strike", decrementRejectedComplaintStrikeController);

// Get one complaint by its ID. Named/static routes above must remain before this guard.
router.get("/:id", (req, res, next) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
        return res.status(404).json({
            success: false,
            message: "Unknown complaints route",
        });
    }
    return getComplaintByIdController(req, res, next);
});

router.patch(
  "/:id/resolve",
  upload.single("resolutionPhoto"),
  verifyUploadedImage,
  resolveComplaintController
);

export default router;
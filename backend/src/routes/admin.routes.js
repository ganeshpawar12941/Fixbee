import { Router } from "express";
import ApiError from "../utils/ApiError.js";
import protect from "../middlewares/auth.middleware.js";
import {
    getAdminUsersController,
    updateUserRoleController,
} from "../controllers/admin.controller.js";

const router = Router();

router.use(protect);
router.use((req, _res, next) => {
    if (req.user.role !== "admin") {
        throw new ApiError(403, "Only admins can manage users");
    }
    next();
});

router.get("/users", getAdminUsersController);
router.patch("/users/:id/role", updateUserRoleController);

export default router;

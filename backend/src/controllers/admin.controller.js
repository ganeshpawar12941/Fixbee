import asyncHandler from "../utils/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import { getAdminUsers, updateUserRole } from "../services/admin.service.js";

export const getAdminUsersController = asyncHandler(async (req, res) => {
    const result = await getAdminUsers({
        search: req.query.search,
        page: req.query.page,
        limit: req.query.limit,
    });

    return res.status(200).json(
        new ApiResponse(200, result, "Users fetched successfully")
    );
});

export const updateUserRoleController = asyncHandler(async (req, res) => {
    const updatedUser = await updateUserRole(
        req.params.id,
        req.user.id,
        req.body.role,
        req.body.wardenType
    );

    return res.status(200).json(
        new ApiResponse(200, updatedUser, "User role updated successfully")
    );
});

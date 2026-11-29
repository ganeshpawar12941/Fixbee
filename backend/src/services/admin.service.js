import mongoose from "mongoose";
import Complaint from "../models/complaint.model.js";
import { sendEmailSafely } from "./email.service.js";
import { createNotificationSafely } from "./notification.service.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";

const ALLOWED_ROLES = new Set([
    "student",
    "warden",
    "infrastructure_dean",
    "admin",
]);
const WARDEN_TYPES = new Set(["boys_hostel", "girls_hostel"]);
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getRoleLabel = (role, wardenType) => {
    if (role === "warden") {
        if (wardenType === "boys_hostel") return "Boys' Hostel Warden";
        if (wardenType === "girls_hostel") return "Girls' Hostel Warden";
        return "Warden";
    }

    if (role === "infrastructure_dean") return "Infrastructure Dean";
    if (role === "admin") return "Administrator";
    return "Student";
};

const toPublicUser = (user) => ({
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    wardenType: user.wardenType || null,
    isActive: user.isActive,
    createdAt: user.createdAt,
});

const getRoleLocations = (role, wardenType) => {
    if (role === "admin") return ["boys_hostel", "girls_hostel", "campus"];
    if (role === "warden") return [wardenType];
    if (role === "infrastructure_dean") return ["campus"];
    return [];
};

const findReplacementManager = (locationType, excludedUserId) => {
    const filter = locationType === "campus"
        ? { role: "infrastructure_dean", isActive: true }
        : {
            role: "warden",
            wardenType: locationType,
            isActive: true,
        };

    return User.findOne({
        ...filter,
        _id: { $ne: excludedUserId },
    }).sort({ createdAt: 1 });
};

const reassignOutOfJurisdictionComplaints = async (userId, retainedLocations) => {
    const locations = await Complaint.distinct("locationType", {
        assignedManagement: userId,
        isDeleted: false,
        locationType: { $nin: retainedLocations },
    });

    for (const locationType of locations) {
        const replacement = await findReplacementManager(locationType, userId);
        await Complaint.updateMany(
            {
                assignedManagement: userId,
                isDeleted: false,
                locationType,
            },
            { $set: { assignedManagement: replacement?._id || null } }
        );
    }
};

const assignJurisdictionComplaints = async (userId, role, wardenType) => {
    if (role === "admin") return;
    const locations = getRoleLocations(role, wardenType);

    for (const locationType of locations) {
        await Complaint.updateMany(
            { locationType, isDeleted: false },
            { $set: { assignedManagement: userId } }
        );
    }
};

export const getAdminUsers = async ({ search = "", page = 1, limit = DEFAULT_PAGE_SIZE }) => {
    const parsedPage = Number.parseInt(page, 10);
    const parsedLimit = Number.parseInt(limit, 10);
    const currentPage = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
    const pageSize = Number.isFinite(parsedLimit)
        ? Math.min(MAX_PAGE_SIZE, Math.max(1, parsedLimit))
        : DEFAULT_PAGE_SIZE;
    const normalizedSearch = typeof search === "string" ? search.trim().slice(0, 100) : "";

    const filter = normalizedSearch
        ? {
            $or: [
                { name: { $regex: escapeRegex(normalizedSearch), $options: "i" } },
                { email: { $regex: escapeRegex(normalizedSearch), $options: "i" } },
            ],
        }
        : {};

    const [users, total] = await Promise.all([
        User.find(filter)
            .select("name email role wardenType isActive createdAt")
            .sort({ name: 1, email: 1 })
            .skip((currentPage - 1) * pageSize)
            .limit(pageSize),
        User.countDocuments(filter),
    ]);

    return {
        users: users.map(toPublicUser),
        pagination: {
            page: currentPage,
            limit: pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
    };
};

export const updateUserRole = async (targetUserId, adminId, role, wardenType) => {
    if (!mongoose.isValidObjectId(targetUserId)) {
        throw new ApiError(400, "Invalid user ID");
    }

    if (!ALLOWED_ROLES.has(role)) {
        throw new ApiError(400, "Invalid user role");
    }

    if (role === "warden" && !WARDEN_TYPES.has(wardenType)) {
        throw new ApiError(400, "A warden must be assigned to the boys' or girls' hostel");
    }

    if (role !== "warden" && wardenType != null) {
        throw new ApiError(400, "Warden type can only be set for warden accounts");
    }

    const targetUser = await User.findById(targetUserId);
    if (!targetUser) {
        throw new ApiError(404, "User not found");
    }

    if (
        targetUser._id.toString() === String(adminId) &&
        role !== "admin"
    ) {
        throw new ApiError(400, "You cannot revoke your own admin role");
    }

    if (
        !targetUser.isActive &&
        (role === "warden" || role === "infrastructure_dean")
    ) {
        throw new ApiError(409, "An inactive user cannot be assigned a management role");
    }

    if (targetUser.isActive && targetUser.role === "admin" && role !== "admin") {
        const activeAdminCount = await User.countDocuments({
            role: "admin",
            isActive: true,
        });
        if (activeAdminCount <= 1) {
            throw new ApiError(409, "At least one active admin account must remain");
        }
    }

    const nextWardenType = role === "warden" ? wardenType : null;
    const previousRole = targetUser.role;
    const previousWardenType = targetUser.wardenType || null;
    const roleChanged = previousRole !== role
        || (role === "warden" && previousWardenType !== nextWardenType);

    await reassignOutOfJurisdictionComplaints(
        targetUser._id,
        getRoleLocations(role, nextWardenType)
    );

    targetUser.role = role;
    targetUser.wardenType = nextWardenType;
    await targetUser.save();

    if (roleChanged) {
        const previousRoleLabel = getRoleLabel(previousRole, previousWardenType);
        const nextRoleLabel = getRoleLabel(role, nextWardenType);
        const message = `Your FixBee role has changed from ${previousRoleLabel} to ${nextRoleLabel}. Sign out and sign back in to access your updated dashboard and permissions.`;

        await createNotificationSafely({
            recipient: targetUser._id,
            title: "Account Role Updated",
            message,
            type: "account_role_changed",
        });

        void sendEmailSafely({
            to: targetUser.email,
            subject: "FixBee - Your account role has changed",
            html: `
                <h2>FixBee Account Role Updated</h2>
                <p>Your account role has changed from <strong>${previousRoleLabel}</strong> to <strong>${nextRoleLabel}</strong>.</p>
                <p>Sign out and sign back in to access your updated dashboard and permissions.</p>
                <p>If you have questions, please contact your campus administrator.</p>
                <br/>
                <p>Regards,<br/>FixBee Team</p>
            `,
        });
    }

    await assignJurisdictionComplaints(targetUser._id, role, nextWardenType);

    return toPublicUser(targetUser);
};

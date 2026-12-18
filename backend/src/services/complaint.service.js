import Complaint from "../models/complaint.model.js";
import ApiError from "../utils/ApiError.js";
import User from "../models/user.model.js";
import fs from "fs/promises";
import { uploadImage } from "./cloudinary.services.js";
import {
    isComplaintImageValidationTokenValid,
} from "./ai.service.js";
import { createNotificationSafely } from "./notification.service.js";
import { sendEmailSafely } from "./email.service.js";
import { isInsideCampus } from "../utils/campusGeofence.js";
import {
    canManageComplaint,
    getManagementComplaintFilter,
} from "../utils/managementJurisdiction.js";

const MANAGEMENT_ROLES = [
    "warden",
    "infrastructure_dean",
    "admin",
];

const MAX_INVALID_STRIKES = 10;
const BLOCK_DURATION_DAYS = 7;

const MAX_MONTHLY_COMPLAINTS = 10;

export const validateComplaintCoordinates = (data, { requireFresh = false } = {}) => {
    if (
        data.latitude === undefined ||
        data.longitude === undefined ||
        data.accuracy === undefined ||
        String(data.latitude).trim() === "" ||
        String(data.longitude).trim() === "" ||
        String(data.accuracy).trim() === ""
    ) {
        throw new ApiError(400, "GPS coordinates and accuracy are required");
    }

    const latitude = Number(data.latitude);
    const longitude = Number(data.longitude);
    const accuracy = Number(data.accuracy);

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        !Number.isFinite(accuracy) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180 ||
        accuracy < 0
    ) {
        throw new ApiError(400, "Invalid GPS coordinates or accuracy");
    }

    if (!isInsideCampus(latitude, longitude)) {
        throw new ApiError(
            403,
            "You must be inside the college campus to submit a complaint."
        );
    }

    const hasCaptureTime =
        data.locationCapturedAt !== undefined &&
        String(data.locationCapturedAt).trim() !== "";
    if (requireFresh && !hasCaptureTime) {
        throw new ApiError(400, "Fresh GPS capture time is required");
    }

    if (hasCaptureTime) {
        const capturedAt = Number(data.locationCapturedAt);
        const age = Date.now() - capturedAt;
        if (
            !Number.isFinite(capturedAt) ||
            age < -30_000 ||
            age > 120_000
        ) {
            throw new ApiError(
                422,
                "GPS location is stale. Please verify your location again."
            );
        }
    }

    return { latitude, longitude, accuracy };
};

const sendUserEmailInBackground = (userId, createEmail, action) => {
    void User.findById(userId)
        .then((recipient) => recipient ? sendEmailSafely(createEmail(recipient)) : null)
        .catch((error) => {
            console.error(`Failed to prepare ${action} email:`, error.message);
        });
};

const escapeEmailHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
}[character]));

const notifyManagementForComplaint = async (
    complaint,
    title,
    message,
    type = "complaint_submitted"
) => {
    const managerFilter = complaint.locationType === "campus"
        ? { role: "infrastructure_dean" }
        : { role: "warden", wardenType: complaint.locationType };
    const managers = await User.find({
        ...managerFilter,
        isActive: true,
    }).select("_id email name");

    if (managers.length === 0) {
        console.error(
            `No active management recipients found for complaint ${complaint._id}`
        );
        return;
    }

    await Promise.all(managers.map(async (manager) => {
        await createNotificationSafely({
            recipient: manager._id,
            title,
            message,
            type,
            relatedComplaint: complaint._id,
        });

        if (type === "complaint_submitted") {
            sendUserEmailInBackground(manager._id, (recipient) => ({
                to: recipient.email,
                subject: `Fixbee - ${title}`,
                html: `
                    <h2>${escapeEmailHtml(title)}</h2>
                    <p>Hello ${escapeEmailHtml(manager.name)},</p>
                    <p>${escapeEmailHtml(message)}</p>
                    <p><strong>Complaint:</strong> ${escapeEmailHtml(complaint.title)}</p>
                    <p>Please log in to Fixbee to review the complaint.</p>
                `,
            }), "management complaint notification");
        }
    }));
};


// Check monthly complaint submission limit
export const ensureMonthlyComplaintLimit = async (userId) => {
    const now = new Date();

    // Convert current time to Indian Standard Time
    const indiaTime = new Date(
        now.getTime() + (5.5 * 60 * 60 * 1000)
    );

    const year = indiaTime.getUTCFullYear();
    const month = indiaTime.getUTCMonth();

    // Start of current month in IST, converted to UTC
    const monthStart = new Date(
        Date.UTC(year, month, 1) - (5.5 * 60 * 60 * 1000)
    );

    // Start of next month in IST, converted to UTC
    const nextMonthStart = new Date(
        Date.UTC(year, month + 1, 1) - (5.5 * 60 * 60 * 1000)
    );

    const complaintCount = await Complaint.countDocuments({
        student: userId,
        createdAt: {
            $gte: monthStart,
            $lt: nextMonthStart,
        },
    });

    if (complaintCount >= MAX_MONTHLY_COMPLAINTS) {
        await createNotificationSafely({
            recipient: userId,
            title: "Monthly Complaint Limit Reached",
            message: "You have reached the maximum limit of 10 complaints this month. You can submit new complaints from the 1st of next month.",
            type: "monthly_limit_reached",
        });


        throw new ApiError(
            403,
            "You have reached the maximum limit of 10 complaints this month. You can submit new complaints next month."
        );
    }

    // Send monthly limit email to student

};


// Check whether a student can submit complaints
export const ensureStudentCanSubmitComplaint = async (userId, currentUser = null) => {
    const user = currentUser || await User.findById(userId);

    if (!user) {
        throw new ApiError(404, "User not found");
    }

    const now = new Date();

    // Student is currently blocked
    if (user.complaintBlockedUntil > now) {
        throw new ApiError(
            403,
            `Your complaint submissions are blocked until ${user.complaintBlockedUntil.toLocaleString("en-IN")}`
        );
    }

    // Reset strikes after the blocking period expires
    if (
        user.complaintBlockedUntil &&
        user.complaintBlockedUntil <= now
    ) {
        await User.findByIdAndUpdate(userId, {
            $set: {
                invalidImageStrikes: 0,
                complaintBlockedUntil: null,
            },
        });
    }
};

// Record a confirmed invalid image
export const recordInvalidImageStrike = async (userId) => {
    const user = await User.findByIdAndUpdate(
        userId,
        { $inc: { invalidImageStrikes: 1 } },
        { new: true }
    );

    if (!user) {
        throw new ApiError(404, "User not found");
    }

    const strikes = user.invalidImageStrikes;

    // Maximum invalid attempt: block for 7 days
    if (strikes >= MAX_INVALID_STRIKES) {
        const blockedUntil = new Date(
            Date.now() + BLOCK_DURATION_DAYS * 24 * 60 * 60 * 1000
        );

        await User.findByIdAndUpdate(userId, {
            $set: { complaintBlockedUntil: blockedUntil }
        });

        await createNotificationSafely({
            recipient: userId,
            title: "Complaint Submission Blocked",
            message: `You have submitted 10 invalid images. Your complaint submissions are blocked for 7 days, until ${blockedUntil.toLocaleString("en-IN")}.`,
            type: "complaint_blocked",
        });

        return {
            strikes,
            blocked: true,
            blockedUntil,
        };
    }

    // Invalid attempts before the blocking threshold
    await createNotificationSafely({
        recipient: userId,
        title: strikes === MAX_INVALID_STRIKES - 1 ? "Final Warning" : "Invalid Image Warning",
        message: `Your uploaded image was not valid for a campus maintenance or cleanliness complaint. This is warning ${strikes}/10. After 10 invalid image attempts, complaint submissions will be blocked for 7 days.`,
        type: "invalid_image_warning",
    });

    // Send warning email
    await sendEmailSafely({
        to: user.email,
        subject: `Fixbee - Invalid Image Warning ${strikes}/10`,
        html: `
            <h2>${strikes === MAX_INVALID_STRIKES - 1 ? "Final Warning" : "Invalid Image Warning"}</h2>
            <p>Hello ${user.name},</p>
            <p>Your uploaded image was not valid for a campus maintenance or cleanliness complaint.</p>
            <p><strong>Warning: ${strikes}/10</strong></p>
            <p>After 10 invalid image attempts, your complaint submissions will be blocked for 7 days.</p>
            <p>Please upload genuine images showing campus maintenance or cleanliness issues.</p>
            <br/>
            <p>Regards,<br/>Fixbee Team</p>
        `,
    });

    return {
        strikes,
        blocked: false,
        blockedUntil: null,
    };
};

// Check whether a user can access a complaint

const canAccessComplaint = (complaint, user) => {
    const studentId = complaint.student?._id?.toString()
        || complaint.student?.toString();
    // Student can access only their own complaints
    if (
        user.role === "student" &&
        studentId === user.id
    ) {
        return true;
    }

    if (MANAGEMENT_ROLES.includes(user.role)) {
        return canManageComplaint(complaint, user);
    }

    return false;
};



// Create a complaint
const createComplaint = async (data, file, user) => {
    if (user.role !== "student") {
        throw new ApiError(403, "Only students can create complaints");
    }

    if (data.source && data.source !== "offline_draft") {
        throw new ApiError(400, "Invalid complaint submission source");
    }

    if (
        data.clientDraftId !== undefined &&
        typeof data.clientDraftId !== "string"
    ) {
        throw new ApiError(400, "Invalid complaint draft ID");
    }

    const clientDraftId = data.clientDraftId?.trim();
    if (
        clientDraftId &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientDraftId)
    ) {
        throw new ApiError(400, "Invalid complaint draft ID");
    }
    if (data.source === "offline_draft" && !clientDraftId) {
        throw new ApiError(400, "An offline draft ID is required");
    }

    try {
        if (clientDraftId) {
            const existing = await Complaint.findOne({
                student: user.id,
                clientDraftId,
            });
            if (existing) return existing;
        }

        if (!file) {
            throw new ApiError(400, "Complaint image is required");
        }

        await ensureStudentCanSubmitComplaint(user.id, user);
        await ensureMonthlyComplaintLimit(user.id);

        const {
            title,
            description,
            category,
            locationType,
        } = data;

        // 1. Validate complaint location type
        if (!["boys_hostel", "girls_hostel", "campus"].includes(locationType)) {
            throw new ApiError(400, "Invalid complaint location");
        }

        // Revalidate the fresh GPS capture at submission for every complaint.
        const { latitude, longitude, accuracy } = validateComplaintCoordinates(
            data,
            { requireFresh: true }
        );

        // 5. Find the management member responsible for this location
        const assignedManagementQuery = locationType === "boys_hostel"
            ? User.findOne({
                role: "warden",
                wardenType: "boys_hostel",
                isActive: true,
            })
            : locationType === "girls_hostel"
                ? User.findOne({
                    role: "warden",
                    wardenType: "girls_hostel",
                    isActive: true,
                })
                : User.findOne({
                    role: "infrastructure_dean",
                    isActive: true,
                });

        // 6. Validate AI image token and find assigned management
        const [tokenIsValid, assignedManagement] = await Promise.all([
            isComplaintImageValidationTokenValid(
                file,
                user.id,
                data.imageValidationToken
            ),
            assignedManagementQuery,
        ]);

        if (!tokenIsValid) {
            throw new ApiError(
                422,
                "AI image validation is required for this photo. Generate the report with FixBee AI, or retake the photo and validate it again."
            );
        }

        if (!assignedManagement) {
            throw new ApiError(
                503,
                "No active management member is configured for this complaint location"
            );
        }

        // 7. Upload validated image to Cloudinary
        const uploadedImage = await uploadImage(
            file.path,
            "fixbee/complaints"
        );

        // 8. Create complaint in MongoDB
        let complaint;
        try {
            complaint = await Complaint.create({
                title,
                description,
                category,
                locationType,

                // GPS location
                coordinates: {
                    latitude,
                    longitude,
                    accuracy,
                },

                imageUrl: uploadedImage.url,
                severity: data.severity || "medium",
                student: user.id,
                assignedManagement: assignedManagement._id,
                ...(clientDraftId ? { clientDraftId } : {}),

                // Initial status history
                statusHistory: [
                    {
                        fromStatus: null,
                        toStatus: "submitted",
                        changedBy: user.id,
                        remarks: "Complaint submitted",
                        changedAt: new Date(),
                    },
                ],
            });
        } catch (error) {
            if (!clientDraftId || error?.code !== 11000) throw error;

            const existing = await Complaint.findOne({
                student: user.id,
                clientDraftId,
            });
            if (!existing) throw error;
            return existing;
        }

        // Persist in-app notifications before confirming complaint submission.
        await Promise.all([
            createNotificationSafely({
                recipient: user.id,
                title: "Complaint Submitted",
                message: `Your complaint "${complaint.title}" has been submitted successfully.`,
                type: "complaint_submitted",
                relatedComplaint: complaint._id,
            }),
            notifyManagementForComplaint(
                complaint,
                "New Complaint Assigned",
                `A new ${complaint.category} complaint "${complaint.title}" has been submitted for your jurisdiction.`
            ),
        ]).catch((error) => {
            console.error("Failed to dispatch complaint notifications:", error.message);
        });

        return complaint;

    } finally {
        // 12. Always remove temporary image
        if (file?.path) {
            await fs.unlink(file.path).catch(() => { });
        }
    }
};

// Get complaints submitted by the logged-in student
const getMyComplaints = async (user, page = 1, limit = 10) => {
    if (user.role !== "student") {
        throw new ApiError(
            403,
            "This endpoint is only for students"
        );
    }

    const filter = {
        student: user.id,
        isDeleted: false,
    };

    const complaints = await Complaint.find(filter)
        .select(
            "title description locationType category imageUrl severity status createdAt updatedAt resolvedAt resolutionPhoto rejectionReason statusHistory likesCount likedBy additionalInfo assignedManagement student"
        )
        .populate("assignedManagement", "name email role")
        .populate("additionalInfo.sender", "name role")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);

    const total = await Complaint.countDocuments(filter);

    return {
        complaints,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

export const getLikedComplaints = async (user, page = 1, limit = 10) => {
    const filter = { likedBy: user.id, isDeleted: { $ne: true } };
    const complaints = await Complaint.find(filter)
        .select(
            "title description locationType category imageUrl severity status createdAt updatedAt resolvedAt resolutionPhoto rejectionReason statusHistory likesCount likedBy additionalInfo assignedManagement student"
        )
        .populate("student", "name email role")
        .populate("assignedManagement", "name email role")
        .populate("additionalInfo.sender", "name role")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);
    const total = await Complaint.countDocuments(filter);

    return {
        complaints: complaints.map((complaint) => {
            const data = complaint.toObject();
            data.isLiked = true;
            delete data.likedBy;
            return data;
        }),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
};

// Get public campus complaint feed
export const getPublicComplaintFeed = async (
    user,
    page = 1,
    limit = 10,
    filters = {}
) => {

    const filterQuery = {
        isDeleted: { $ne: true },
        status: { $ne: "resolved" },
    };

    if (filters.category) {
        filterQuery.category = filters.category;
    }

    if (filters.locationType) {
        filterQuery.locationType = filters.locationType;
    }

    if (filters.severity) {
        filterQuery.severity = filters.severity;
    }

    if (filters.status) {
        filterQuery.$and = [{ status: filters.status }];
    }

    if (filters.search) {
        const searchRegex = new RegExp(
            filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "i"
        );

        filterQuery.$or = [
            { title: searchRegex },
            { description: searchRegex },
        ];
    }

    const complaints = await Complaint.find(filterQuery)
        .select(
            "title description locationType category imageUrl severity status student likesCount likedBy createdAt updatedAt"
        )
        .populate("student", "name profilePicture")
        .sort(
            filters.sortBy === "newest"
                ? { createdAt: -1 }
                : filters.sortBy === "oldest"
                    ? { createdAt: 1 }
                    : { likesCount: -1, createdAt: -1 }
        )
        .skip((page - 1) * limit)
        .limit(limit);

    const total = await Complaint.countDocuments(filterQuery);

    const feed = complaints.map((complaint) => {
        const complaintData = complaint.toObject();

        complaintData.isOwner =
            complaint.student._id.toString() === user.id;

        complaintData.isLiked = complaint.likedBy.some(
            (studentId) => studentId.toString() === user.id
        );

        delete complaintData.likedBy;

        return complaintData;
    });

    return {
        complaints: feed,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

export const toggleComplaintLike = async (complaintId, user) => {
    const complaint = await Complaint.findById(complaintId);

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }

    const userId = user.id;

    const alreadyLiked = complaint.likedBy.some(
        (id) => id.toString() === userId
    );

    if (alreadyLiked) {
        // Unlike the complaint
        complaint.likedBy.pull(userId);
    } else {
        // Like the complaint
        complaint.likedBy.push(userId);
    }

    // Keep the count synchronized
    complaint.likesCount = complaint.likedBy.length;

    await complaint.save({ validateModifiedOnly: true });

    return {
        isLiked: !alreadyLiked,
        likesCount: complaint.likesCount,
    };
};

export const updateComplaint = async (complaintId, user, updateData) => {
    if (user.role !== "student") {
        throw new ApiError(403, "Only students can edit complaints");
    }

    const complaint = await Complaint.findById(complaintId);

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }

    // Only the complaint owner can edit it
    if (complaint.student.toString() !== user.id) {
        throw new ApiError(403, "You can only edit your own complaints");
    }

    // Only submitted complaints can be edited
    if (complaint.status !== "submitted") {
        throw new ApiError(
            400,
            "You can only edit complaints that are still submitted"
        );
    }

    const allowedFields = [
        "title",
        "description",
        "category",
        "severity",
    ];

    allowedFields.forEach((field) => {
        if (updateData[field] !== undefined) {
            complaint[field] = updateData[field];
        }
    });

    await complaint.save({ validateModifiedOnly: true });

    return complaint;
};

export const deleteComplaint = async (complaintId, user) => {
    if (user.role !== "student") {
        throw new ApiError(403, "Only students can delete complaints");
    }

    const complaint = await Complaint.findById(complaintId);

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }

    if (complaint.student.toString() !== user.id) {
        throw new ApiError(403, "You can only delete your own complaints");
    }

    // Only submitted complaints can be deleted
    if (complaint.status !== "submitted") {
        throw new ApiError(
            400,
            "You can only delete complaints that are still submitted"
        );
    }

    await Complaint.deleteOne({ _id: complaint._id });

    return {
        message: "Complaint deleted successfully",
    };
};

// Get one complaint by ID
const getComplaintById = async (complaintId, user) => {
    const complaint = await Complaint.findById(complaintId)
        .populate("student", "name profilePicture")
        .populate("assignedManagement", "name email role")
        .populate("additionalInfo.sender", "name role");

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }

    if (!canAccessComplaint(complaint, user)) {
        throw new ApiError(
            403,
            "You are not allowed to access this complaint"
        );
    }

    return complaint;
};

const getComplaintByDraftId = async (draftId, user) => {
    if (user.role !== "student") {
        throw new ApiError(403, "Only students can check draft submissions");
    }

    if (
        typeof draftId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(draftId)
    ) {
        throw new ApiError(400, "Invalid complaint draft ID");
    }

    const complaint = await Complaint.findOne({
        student: user.id,
        clientDraftId: draftId,
    });
    if (!complaint) throw new ApiError(404, "No submitted complaint for this draft");
    return complaint;
};

// Get complaints visible to management
const getManagementComplaints = async (
    user,
    page = 1,
    limit = 10
) => {
    if (!MANAGEMENT_ROLES.includes(user.role)) {
        throw new ApiError(
            403,
            "Only management can access this endpoint"
        );
    }

    const filter = getManagementComplaintFilter(user);

    const complaints = await Complaint.find({ ...filter, isDeleted: false })
        .populate("student", "name profilePicture")
        .populate("assignedManagement", "name email role")
        .populate("additionalInfo.sender", "name role")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit);

    const total = await Complaint.countDocuments({ ...filter, isDeleted: false });

    return {
        complaints,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};



// Add additional information to a complaint
const addAdditionalInfo = async (
    complaintId,
    message,
    user
) => {
    if (!message || !message.trim()) {
        throw new ApiError(
            400,
            "Additional information cannot be empty"
        );
    }

    if (message.trim().length > 1000) {
        throw new ApiError(
            400,
            "Additional information cannot exceed 1000 characters"
        );
    }

    const complaint = await Complaint.findById(complaintId);

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }

    if (!canAccessComplaint(complaint, user)) {
        throw new ApiError(
            403,
            "You are not allowed to update this complaint"
        );
    }

    if (complaint.status === "resolved") {
        throw new ApiError(
            400,
            "You cannot add information to a resolved complaint"
        );
    }

    complaint.additionalInfo.push({
        message: message.trim(),
        sender: user.id,
        senderRole: user.role,
    });

    await complaint.save({ validateModifiedOnly: true });

    const notificationMessage = user.role === "student"
        ? `The reporting student added information to "${complaint.title}".`
        : `New information has been added to your complaint "${complaint.title}".`;
    if (user.role === "student") {
        await notifyManagementForComplaint(
            complaint,
            "New Additional Information",
            notificationMessage,
            "additional_info_requested"
        ).catch((error) => {
            console.error(
                "Additional information was saved, but management notifications failed:",
                error.message
            );
        });
    } else {
        await createNotificationSafely({
            recipient: complaint.student,
            title: "Additional Information Requested",
            message: notificationMessage,
            type: "additional_info_requested",
            relatedComplaint: complaint._id,
        });
    }

    return complaint;
};

export {
    createComplaint,
    getMyComplaints,
    getComplaintById,
    getComplaintByDraftId,
    getManagementComplaints,
    addAdditionalInfo,
};

export const updateComplaintStatus = async (complaintId, newStatus, user) => {
    // 1. Only management can update complaint status
    const allowedRoles = ["warden", "infrastructure_dean", "admin"];

    if (!allowedRoles.includes(user.role)) {
        throw new ApiError(403, "You are not authorized to update complaint status");
    }

    // 2. Validate the requested status
    const allowedStatuses = [
        "under_review",
        "in_progress",
        "resolved",
        "rejected",
    ];

    if (!allowedStatuses.includes(newStatus)) {
        throw new ApiError(400, "Invalid complaint status");
    }

    // 3. Find the complaint
    const complaint = await Complaint.findById(complaintId);

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }

    // 4. Check whether this management user can access the complaint
    if (!canManageComplaint(complaint, user)) {
        throw new ApiError(
            403,
            "You can only update complaints in your jurisdiction"
        );
    }

    // 5. Define valid status transitions
    const allowedTransitions = {
        submitted: ["under_review", "rejected"],
        under_review: ["in_progress", "rejected"],
        in_progress: ["resolved"],
        resolved: [],
        rejected: [],
    };

    // 6. Prevent invalid status changes
    if (!allowedTransitions[complaint.status]?.includes(newStatus)) {
        throw new ApiError(
            400,
            `Cannot change status from ${complaint.status} to ${newStatus}`
        );
    }

    // 7. Update the complaint and record status history
    const previousStatus = complaint.status;

    complaint.status = newStatus;

    complaint.statusHistory.push({
        fromStatus: previousStatus,
        toStatus: newStatus,
        changedBy: user.id,
        remarks: `Status changed from ${previousStatus} to ${newStatus}`,
        changedAt: new Date(),
    });

    // Record when the complaint is resolved
    if (newStatus === "resolved") {
        complaint.resolvedAt = new Date();
    }

    await complaint.save({ validateModifiedOnly: true });

    // 8. Prepare notification message
    const formattedStatus = newStatus
        .replace("_", " ")
        .replace(/\b\w/g, char => char.toUpperCase());

    let notificationType = "complaint_status_updated";
    let notificationTitle = "Complaint Status Updated";

    if (newStatus === "resolved") {
        notificationType = "complaint_resolved";
        notificationTitle = "Complaint Resolved";
    } else if (newStatus === "rejected") {
        notificationType = "complaint_rejected";
        notificationTitle = "Complaint Rejected";
    }

    // 9. Notify the student
    await createNotificationSafely({
        recipient: complaint.student,
        title: notificationTitle,
        message: `Your complaint "${complaint.title}" status has been updated to ${formattedStatus}.`,
        type: notificationType,
        relatedComplaint: complaint._id,
    });


    return complaint;
};

export const decrementRejectedComplaintStrike = async (complaintId, user) => {
    if (!["warden", "infrastructure_dean"].includes(user.role)) {
        throw new ApiError(403, "Only warden or infrastructure dean can decrement complaint strikes");
    }

    const complaint = await Complaint.findById(complaintId)
        .populate("student", "name email invalidImageStrikes")
        .populate("assignedManagement", "name email role");

    if (!complaint || complaint.isDeleted) {
        throw new ApiError(404, "Complaint not found");
    }
    if (complaint.status !== "rejected") {
        throw new ApiError(400, "Only rejected complaints can have a strike decremented");
    }
    if (!canManageComplaint(complaint, user)) {
        throw new ApiError(403, "You can only process complaints in your jurisdiction");
    }
    if (complaint.strikeDecrementedAt) {
        throw new ApiError(409, "The image strike has already been decremented for this complaint");
    }

    const reporter = complaint.student;
    if (!reporter) {
        throw new ApiError(404, "Reporter not found");
    }

    complaint.strikeDecrementedAt = new Date();
    complaint.strikeDecrementedBy = user.id;
    await complaint.save({ validateModifiedOnly: true });

    const didDecrement = (reporter.invalidImageStrikes || 0) > 0;
    if (didDecrement) {
        reporter.invalidImageStrikes -= 1;
        await reporter.save({ validateModifiedOnly: true });
    }

    const managementName = complaint.assignedManagement?.name
        || complaint.assignedManagement?.email
        || "Not assigned";
    const message = didDecrement
        ? `Your invalid complaint "${complaint.title}" was rejected. One image strike was decremented (your strike count is now ${reporter.invalidImageStrikes || 0}).`
        : `Your invalid complaint "${complaint.title}" was rejected. No image strike was available to decrement (your strike count is 0).`;

    await createNotificationSafely({
        recipient: reporter._id,
        type: "complaint_rejected",
        title: "Invalid Complaint Strike Decremented",
        message,
        relatedComplaint: complaint._id,
    });

    await sendEmailSafely({
        to: reporter.email,
        subject: "Fixbee: invalid complaint rejected",
        html: `
            <p>Hello ${reporter.name || "Student"},</p>
            <p>This complaint was marked invalid and rejected:</p>
            <ul>
                <li><strong>Title:</strong> ${complaint.title}</li>
                <li><strong>Location:</strong> ${complaint.locationType}</li>
                <li><strong>Category/type:</strong> ${complaint.category}</li>
                <li><strong>Assigned management:</strong> ${managementName}</li>
            </ul>
            ${complaint.imageUrl ? `<p><strong>Complaint image:</strong></p><img src="${complaint.imageUrl}" alt="Complaint image" style="max-width:600px;width:100%;height:auto;" />` : ""}
            <p>${message}</p>
        `,
    });

    await Complaint.deleteOne({ _id: complaint._id });

    return complaint;
};

export const resolveComplaint = async (
    complaintId,
    file,
    user
) => {
    // 1. Check whether a resolution photo was uploaded
    if (!file) {
        throw new ApiError(
            400,
            "Resolution photo is required"
        );
    }

    // 2. Find the complaint
    const complaint = await Complaint.findById(complaintId);

    if (!complaint || complaint.isDeleted) {
        await fs.unlink(file.path).catch(() => { });
        throw new ApiError(404, "Complaint not found");
    }

    // 3. Check management permissions
    if (!["warden", "infrastructure_dean", "admin"].includes(user.role)) {
        await fs.unlink(file.path).catch(() => { });
        throw new ApiError(
            403,
            "You are not authorized to resolve complaints"
        );
    }

    if (!canManageComplaint(complaint, user)) {
        await fs.unlink(file.path).catch(() => { });
        throw new ApiError(
            403,
            "You can only resolve complaints in your jurisdiction"
        );
    }

    // 4. Complaint must be in progress
    if (complaint.status !== "in_progress") {
        await fs.unlink(file.path).catch(() => { });
        throw new ApiError(
            400,
            "Only complaints in progress can be resolved"
        );
    }

    try {
        // 5. Upload the resolution photo to Cloudinary
        const image = await uploadImage(
            file.path,
            "fixbee/resolutions"
        );

        // 6. Update the complaint and record resolution history
        const previousStatus = complaint.status;

        complaint.resolutionPhoto = image.url;
        complaint.status = "resolved";
        complaint.resolvedAt = new Date();

        complaint.statusHistory.push({
            fromStatus: previousStatus,
            toStatus: "resolved",
            changedBy: user.id,
            remarks: "Complaint resolved. Resolution photo uploaded.",
            changedAt: new Date(),
        });

        await complaint.save({ validateModifiedOnly: true });

        await createNotificationSafely({
            recipient: complaint.student,
            title: "Complaint Resolved",
            message: `Your complaint "${complaint.title}" has been resolved successfully. Check the complaint details to view the resolution photo.`,
            type: "complaint_resolved",
            relatedComplaint: complaint._id,
        });

        return complaint;
    } finally {
        // 7. Remove the temporary local file
        await fs.unlink(file.path).catch(() => { });
    }
};

import Complaint from "../models/complaint.model.js";
import Notification from "../models/notification.model.js";
import User from "../models/user.model.js";
import { sendEmailSafely } from "./email.service.js";
import sendPushNotification from "./pushNotification.service.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const BATCH_SIZE = 100;
const ACTIVE_STATUSES = ["submitted", "under_review", "in_progress"];
const ALERT_TITLE = "URGENT: Complaint unresolved for 7+ days";

let sweepInProgress = false;
let intervalId;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
}[character]));

const getLocationLabel = (locationType) => ({
    boys_hostel: "Boys' Hostel",
    girls_hostel: "Girls' Hostel",
    campus: "Campus",
}[locationType] || locationType);

const getResponsibleContact = (complaint) => {
    const authorityTitle = complaint.locationType === "campus"
        ? "Dean of Infrastructure"
        : `${getLocationLabel(complaint.locationType)} Warden`;
    const manager = complaint.assignedManagement;

    if (!manager?.name) {
        return `${authorityTitle}: Not assigned; contact campus administration.`;
    }

    const email = manager.email ? ` (${manager.email})` : "";
    return `${authorityTitle}: ${manager.name}${email}`;
};

const getOverdueDetails = (complaint, daysUnresolved) => {
    const location = getLocationLabel(complaint.locationType);
    const studentName = complaint.student?.name || "Unknown";
    const studentEmail = complaint.student?.email || "Unavailable";
    const responsibleContact = getResponsibleContact(complaint);
    const submittedAt = new Date(complaint.createdAt).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
    });
    return [
        `URGENT: This complaint has remained unresolved for ${daysUnresolved} days.`,
        "Immediate physical inspection and follow-up are required.",
        `Title: ${complaint.title}`,
        `Status: ${complaint.status.replace("_", " ")}`,
        `Category: ${complaint.category}`,
        `Location: ${location}`,
        `Contact: ${responsibleContact}`,
        `Severity: ${complaint.severity}`,
        `Submitted: ${submittedAt} IST`,
        `Reporting student: ${studentName} (${studentEmail})`,
        `Description: ${complaint.description}`,
        `Coordinates: ${complaint.coordinates?.latitude ?? "Unavailable"}, ${complaint.coordinates?.longitude ?? "Unavailable"}`,
        `Image: ${complaint.imageUrl}`,
    ].join("\n");
};

const getOverdueEmailHtml = (complaint, daysUnresolved) => {
    const location = getLocationLabel(complaint.locationType);
    const studentName = complaint.student?.name || "Unknown";
    const studentEmail = complaint.student?.email || "Unavailable";
    const responsibleContact = getResponsibleContact(complaint);
    const submittedAt = new Date(complaint.createdAt).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
    });
    return `
        <h2>${escapeHtml(ALERT_TITLE)}</h2>
        <p><strong>Immediate physical inspection and follow-up are required.</strong></p>
        <p>This complaint has remained unresolved for ${daysUnresolved} days.</p>
        <ul>
            <li><strong>Title:</strong> ${escapeHtml(complaint.title)}</li>
            <li><strong>Status:</strong> ${escapeHtml(complaint.status.replace("_", " "))}</li>
            <li><strong>Category:</strong> ${escapeHtml(complaint.category)}</li>
            <li><strong>Location:</strong> ${escapeHtml(location)}</li>
            <li><strong>Contact:</strong> ${escapeHtml(responsibleContact)}</li>
            <li><strong>Severity:</strong> ${escapeHtml(complaint.severity)}</li>
            <li><strong>Submitted:</strong> ${escapeHtml(submittedAt)} IST</li>
            <li><strong>Reporting student:</strong> ${escapeHtml(studentName)} (${escapeHtml(studentEmail)})</li>
            <li><strong>Coordinates:</strong> ${escapeHtml(complaint.coordinates?.latitude ?? "Unavailable")}, ${escapeHtml(complaint.coordinates?.longitude ?? "Unavailable")}</li>
        </ul>
        <p><strong>Description:</strong><br/>${escapeHtml(complaint.description)}</p>
        <p><a href="${escapeHtml(complaint.imageUrl)}">View complaint image</a></p>
        <p>Please coordinate the required on-site action and ensure the complaint is addressed.</p>
    `;
};

const getOverduePushMessage = (complaint, daysUnresolved) => (
    `Immediate physical follow-up required: "${complaint.title}" (${getLocationLabel(complaint.locationType)}) has remained ${complaint.status.replace("_", " ")} for ${daysUnresolved} days.`
);

const sendOverdueAlert = async (complaint, admin, daysUnresolved) => {
    const complaintId = complaint._id.toString();
    const deduplicationKey = `overdue-complaint:${complaintId}:${admin._id}`;
    let notification;
    try {
        notification = await Notification.create({
            recipient: admin._id,
            title: ALERT_TITLE,
            message: getOverdueDetails(complaint, daysUnresolved),
            type: "complaint_overdue",
            relatedComplaint: complaint._id,
            deduplicationKey,
        });
    } catch (error) {
        if (error?.code === 11000) {
            return false;
        }
        throw error;
    }

    const pushMessage = getOverduePushMessage(complaint, daysUnresolved);
    void sendPushNotification({
        recipient: admin._id,
        notificationId: notification._id,
        title: ALERT_TITLE,
        message: pushMessage,
        type: "complaint_overdue",
        relatedComplaint: complaint._id,
    }).catch((error) => {
        console.error("Overdue complaint push notification failed:", error.message);
    });

    void sendEmailSafely({
        to: admin.email,
        subject: `${ALERT_TITLE}: ${complaint.title.replace(/[\r\n]/g, " ")}`,
        html: getOverdueEmailHtml(complaint, daysUnresolved),
    }).catch((error) => {
        console.error("Overdue complaint email failed:", error.message);
    });

    return true;
};

const refreshLegacyOverdueNotifications = async (admins, now) => {
    const adminById = new Map(
        admins.map((admin) => [String(admin._id), admin])
    );
    const legacyMessagePattern = /\nComplaint ID: [0-9a-f]{24}(?:\r?\n|$)/i;
    const cursor = Notification.find({
        type: "complaint_overdue",
        message: legacyMessagePattern,
    })
        .select("_id recipient message relatedComplaint")
        .populate({
            path: "relatedComplaint",
            select: "title description locationType category severity status createdAt imageUrl coordinates student assignedManagement",
            populate: [
                { path: "student", select: "name email" },
                { path: "assignedManagement", select: "name email role wardenType" },
            ],
        })
        .lean()
        .cursor({ batchSize: BATCH_SIZE });

    try {
        for await (const legacyNotification of cursor) {
            const complaint = legacyNotification.relatedComplaint;
            let message;

            if (complaint) {
                const daysUnresolved = Math.floor(
                    (now.getTime() - new Date(complaint.createdAt).getTime()) / DAY_MS
                );
                message = getOverdueDetails(complaint, daysUnresolved);
            } else {
                const lines = legacyNotification.message
                    .split(/\r?\n/)
                    .filter((line) => !line.startsWith("Complaint ID:"));
                const locationIndex = lines.findIndex((line) => line.startsWith("Location:"));
                lines.splice(
                    locationIndex < 0 ? 2 : locationIndex + 1,
                    0,
                    "Contact: Not assigned; contact campus administration."
                );
                message = lines.join("\n");
            }

            const updateResult = await Notification.updateOne(
                {
                    _id: legacyNotification._id,
                    message: legacyMessagePattern,
                },
                {
                    $set: {
                        message,
                        ...(complaint && ACTIVE_STATUSES.includes(complaint.status)
                            ? { isRead: false }
                            : {}),
                    },
                }
            );
            if (!updateResult.modifiedCount || !complaint) {
                continue;
            }

            const admin = adminById.get(String(legacyNotification.recipient));
            if (!admin || !ACTIVE_STATUSES.includes(complaint.status)) {
                continue;
            }

            const daysUnresolved = Math.floor(
                (now.getTime() - new Date(complaint.createdAt).getTime()) / DAY_MS
            );
            void sendPushNotification({
                recipient: admin._id,
                notificationId: legacyNotification._id,
                title: ALERT_TITLE,
                message: `Updated contact: ${getResponsibleContact(complaint)}. ${getOverduePushMessage(complaint, daysUnresolved)}`,
                type: "complaint_overdue",
                relatedComplaint: complaint._id,
            }).catch((error) => {
                console.error("Updated overdue complaint push notification failed:", error.message);
            });

            void sendEmailSafely({
                to: admin.email,
                subject: `UPDATED: ${ALERT_TITLE}: ${complaint.title.replace(/[\r\n]/g, " ")}`,
                html: getOverdueEmailHtml(complaint, daysUnresolved),
            }).catch((error) => {
                console.error("Updated overdue complaint email failed:", error.message);
            });
        }
    } finally {
        await cursor.close();
    }
};

export const runOverdueComplaintNotificationSweep = async (now = new Date()) => {
    if (sweepInProgress) {
        return 0;
    }

    sweepInProgress = true;
    try {
        await Promise.all([Complaint.init(), Notification.init()]);

        const admins = await User.find({
            role: "admin",
            isActive: true,
        })
            .select("_id name email")
            .lean();

        await refreshLegacyOverdueNotifications(admins, now);

        if (admins.length === 0) {
            console.error("Cannot send overdue complaint alerts: no active admin accounts exist.");
            return 0;
        }

        const cutoff = new Date(now.getTime() - 7 * DAY_MS);
        const cursor = Complaint.find({
            isDeleted: false,
            status: { $in: ACTIVE_STATUSES },
            createdAt: { $lt: cutoff },
            overdueNotifiedAt: null,
        })
            .select("title description locationType category severity status createdAt imageUrl coordinates student assignedManagement")
            .populate("student", "name email")
            .populate("assignedManagement", "name email role wardenType")
            .lean()
            .cursor({ batchSize: BATCH_SIZE });

        let alertsCreated = 0;
        try {
            for await (const complaint of cursor) {
                const daysUnresolved = Math.floor(
                    (now.getTime() - new Date(complaint.createdAt).getTime()) / DAY_MS
                );

                const results = await Promise.all(
                    admins.map((admin) => sendOverdueAlert(
                        complaint,
                        admin,
                        daysUnresolved
                    ))
                );

                await Complaint.updateOne(
                    { _id: complaint._id, overdueNotifiedAt: null },
                    { $set: { overdueNotifiedAt: now } }
                );

                if (results.some(Boolean)) {
                    alertsCreated += 1;
                }
            }
        } finally {
            await cursor.close();
        }

        return alertsCreated;
    } finally {
        sweepInProgress = false;
    }
};

export const startOverdueComplaintNotificationScheduler = () => {
    if (intervalId) {
        return;
    }

    const runSweep = () => {
        void runOverdueComplaintNotificationSweep().catch((error) => {
            console.error("Overdue complaint notification sweep failed:", error);
        });
    };

    runSweep();
    intervalId = setInterval(runSweep, CHECK_INTERVAL_MS);
    intervalId.unref?.();
};

export const stopOverdueComplaintNotificationScheduler = () => {
    if (!intervalId) {
        return;
    }

    clearInterval(intervalId);
    intervalId = undefined;
};

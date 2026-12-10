import { OAuth2Client } from "google-auth-library";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import env from "../config/env.js";

const client = new OAuth2Client();

const normalizeEmailDomain = (domain) => domain
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/^\.+/, "")
    .replace(/\.+$/, "");

/**
 * Verify a Google ID token and find-or-create the matching user.
 * Enforces the college email-domain restriction.
 *
 * @param {string} idToken  - Raw Google ID token from the client
 * @returns {Promise<{ id: string, name: string, email: string, role: string }>}
 */
async function authenticateWithGoogle(idToken) {
    const acceptedAudiences = env.googleClientIds.length
        ? env.googleClientIds
        : (env.googleClientId ? [env.googleClientId] : []);

    if (acceptedAudiences.length === 0) {
        throw new ApiError(
            503,
            "Google OAuth is not configured on the server"
        );
    }

    // 1. Verify the token with Google.
    let ticket;
    try {
        ticket = await client.verifyIdToken({
            idToken,
            audience: acceptedAudiences,
        });
    } catch (error) {
        console.error(
            "Google ID token verification failed:",
            error.message
        );

        throw new ApiError(401, "Invalid Google ID token");
    }

    const payload = ticket.getPayload();
    const {
        sub: googleId,
        email,
        email_verified: emailVerified,
        name,
        picture,
    } = payload || {};

    if (!googleId || !email || !emailVerified) {
        throw new ApiError(401, "Google account must provide a verified email");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const emailDomain = normalizedEmail.split("@").pop();
    const adminEmailDomain = normalizeEmailDomain(env.adminEmailDomain);
    const studentEmailDomain = normalizeEmailDomain(env.collegeEmailDomain);
    const isAdminEmail = emailDomain === adminEmailDomain;
    const isStudentEmail = emailDomain === studentEmailDomain;

    // 2. Allow verified administrator and student email domains.
    if (!isAdminEmail && !isStudentEmail) {
        throw new ApiError(
            403,
            `Only ${adminEmailDomain} or ${studentEmailDomain} accounts are allowed`
        );
    }

    // 3. Find or create the user document.
    let user = await User.findOne({ googleId });

    if (!user) {
        user = await User.create({
            googleId,
            email: normalizedEmail,
            name,
            profilePicture: picture || "",
            role: isAdminEmail ? "admin" : "student",
        });
    } else if (isAdminEmail) {
        user.role = "admin";
    }

    if (!user.isActive) {
        throw new ApiError(403, "Your account has been deactivated");
    }

    // Update last login timestamp.
    user.lastLoginAt = new Date();
    await user.save();

    return {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        profilePicture: user.profilePicture,
        role: user.role,
        wardenType: user.wardenType || null,
    };
}

export default authenticateWithGoogle;

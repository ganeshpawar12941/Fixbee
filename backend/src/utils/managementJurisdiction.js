import ApiError from "./ApiError.js";

const getManagementLocation = (user) => {
    if (user.role === "admin") {
        return null;
    }

    if (user.role === "infrastructure_dean" || user.role === "dean") {
        return "campus";
    }

    if (
        user.role === "warden" &&
        ["boys_hostel", "girls_hostel"].includes(user.wardenType)
    ) {
        return user.wardenType;
    }

    throw new ApiError(
        403,
        "You are not authorized to access complaints in this jurisdiction"
    );
};

export const getManagementComplaintFilter = (user) => {
    const locationType = getManagementLocation(user);
    return locationType ? { locationType } : {};
};

export const canManageComplaint = (complaint, user) => {
    const locationType = getManagementLocation(user);
    return locationType === null || complaint.locationType === locationType;
};

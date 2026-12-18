import mongoose from "mongoose";

const complaintSchema = new mongoose.Schema(
    {
        // Complaint title
        title: {
            type: String,
            required: true,
            trim: true,
            minlength: 5,
            maxlength: 120,
        },

        // Complaint description
        description: {
            type: String,
            required: true,
            trim: true,
            minlength: 10,
            maxlength: 3000,
        },

        // Complaint location
        locationType: {
            type: String,
            enum: ["boys_hostel", "girls_hostel", "campus"],
            required: true,
        },

        // GPS coordinates where the complaint was reported
        coordinates: {
            latitude: {
                type: Number,
                required: true,
                min: -90,
                max: 90,
            },
            longitude: {
                type: Number,
                required: true,
                min: -180,
                max: 180,
            },
            accuracy: {
                type: Number,
                required: true,
                min: 0,
            },
        },
        // Complaint category
        category: {
            type: String,
            enum: [
                "electrical",
                "plumbing",
                "civil",
                "cleaning",
                "furniture",
                "water_supply",
                "washroom",
                "waste_management",
                "garden_outdoor",
                "safety",
                "other",
            ],
            required: true,
        },

        // Uploaded complaint image URL
        imageUrl: {
            type: String,
            required: true,
        },

        // Complaint severity
        severity: {
            type: String,
            enum: ["low", "medium", "high"],
            default: "medium",
        },

        // Complaint status
        status: {
            type: String,
            enum: [
                "submitted",
                "under_review",
                "in_progress",
                "resolved",
                "rejected",
            ],
            default: "submitted",
        },

        // Complaint status history
        statusHistory: [
            {
                fromStatus: {
                    type: String,
                    enum: [
                        "submitted",
                        "under_review",
                        "in_progress",
                        "resolved",
                        "rejected",
                        null,
                    ],
                    default: null,
                },

                toStatus: {
                    type: String,
                    enum: [
                        "submitted",
                        "under_review",
                        "in_progress",
                        "resolved",
                        "rejected",
                    ],
                    required: true,
                },

                changedBy: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "User",
                    required: true,
                },

                remarks: {
                    type: String,
                    trim: true,
                    maxlength: 1000,
                    default: null,
                },

                changedAt: {
                    type: Date,
                    default: Date.now,
                },
            },
        ],

        // Student who submitted the complaint
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },

        clientDraftId: {
            type: String,
            trim: true,
        },

        // Warden, infrastructure dean, or other assigned management
        assignedManagement: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        // Soft deletion details
        isDeleted: {
            type: Boolean,
            default: false,
        },

        overdueNotifiedAt: {
            type: Date,
            default: null,
        },

        deletedAt: {
            type: Date,
            default: null,
        },

        strikeDecrementedAt: {
            type: Date,
            default: null,
        },

        strikeDecrementedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        // Students who liked this complaint
        likedBy: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "User",
            },
        ],

        // Total number of likes
        likesCount: {
            type: Number,
            default: 0,
            min: 0,
        },

        // Additional information provided by the student or management
        additionalInfo: [
            {
                message: {
                    type: String,
                    required: true,
                    trim: true,
                    maxlength: 1000,
                },

                sender: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "User",
                    required: true,
                },

                senderRole: {
                    type: String,
                    enum: [
                        "student",
                        "warden",
                        "infrastructure_dean",
                        "admin",
                    ],
                    required: true,
                },

                createdAt: {
                    type: Date,
                    default: Date.now,
                },
            },
        ],

        // Reason for rejecting a complaint
        rejectionReason: {
            type: String,
            trim: true,
            maxlength: 1000,
            default: null,
        },

        // Cloudinary URL of the resolution image
        resolutionPhoto: {
            type: String,
            default: null,
        },

        // Date and time when the complaint was resolved
        resolvedAt: {
            type: Date,
            default: null,
        },

        imageValidation: {
            status: {
                type: String,
                enum: ["valid", "invalid", "uncertain", "pending"],
                default: "pending",
            },

            reason: {
                type: String,
                default: null,
            },

            validatedAt: {
                type: Date,
                default: null,
            },
        },

    },
    {
        timestamps: true,
    }
);

// Database indexes
complaintSchema.index({ student: 1, createdAt: -1 });
complaintSchema.index({ status: 1, category: 1, createdAt: -1 });
complaintSchema.index({ assignedManagement: 1, status: 1 });
complaintSchema.index({ locationType: 1, isDeleted: 1, createdAt: -1 });
complaintSchema.index({ locationType: 1, isDeleted: 1, status: 1 });
complaintSchema.index({
    isDeleted: 1,
    status: 1,
    overdueNotifiedAt: 1,
    createdAt: 1,
});

// Create and export the Complaint model
complaintSchema.index(
    { student: 1, clientDraftId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            clientDraftId: { $type: "string" },
        },
    }
);

const Complaint = mongoose.model("Complaint", complaintSchema);

export default Complaint;

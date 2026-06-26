const mongoose = require("mongoose");

const HrPlacementAgencyProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    companyName: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    mobile: {
      type: String,
      default: "",
    },

    numberOfEmployees: {
      type: Number,
      required: true,
      min: 0,
    },

    activities: {
      type: [String],
      enum: [
        "Payroll",
        "Recruitment",
        "Background Verification",
        "Head Hunting",
        "HR Advisory",
        "Labour Law",
        "Immigration",
      ],
      default: [],
    },

    industries: {
      type: [String],
      enum: ["IT", "ITES/BPO", "Manufacturing", "Healthcare", "Mining"],
      default: [],
    },

    operations: {
      type: [String],
      enum: ["Domestic", "International"],
      default: [],
    },

    countries: {
      type: [String],
      default: [],
    },

    hiringTypes: {
      type: [String],
      enum: ["Fresher", "Lateral Hiring"],
      default: [],
    },

    onboarding: {
      completed: {
        type: Boolean,
        default: false,
      },
      completedAt: {
        type: Date,
        default: Date.now,
      },
    },
  },
  {
    timestamps: true,
    collection: "hr_placement_agency_profiles",
  }
);

HrPlacementAgencyProfileSchema.pre("validate", function (next) {
  if (
    this.operations?.includes("International") &&
    (!this.countries || this.countries.length === 0)
  ) {
    this.invalidate(
      "countries",
      "Countries are required when international operations are selected."
    );
  }

  next();
});

module.exports =
  mongoose.models.HrPlacementAgencyProfile ||
  mongoose.model(
    "HrPlacementAgencyProfile",
    HrPlacementAgencyProfileSchema
  );



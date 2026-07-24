const mongoose = require("mongoose");
const Counter = require("./counter");

const TravelAgencyProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    companyCode: {
      type: Number,
      unique: true,
      index: true,
    },

    // Company name from registration (SharedPreferences)
    companyName: {
      type: String,
      default: "",
      trim: true,
    },

    // Agency identity
    agencyName: {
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
    businessEmail: {
      type: String,
      default: "",
      lowercase: true,
      trim: true,
    },
    mobile: {
      type: String,
      default: "",
    },
    address: {
      type: String,
      default: "",
    },
    registrationNumber: {
      type: String,
      default: "",
    },
    contactPerson: {
      type: String,
      default: "",
      trim: true,
    },
    website: {
      type: String,
      default: "",
      trim: true,
    },
    gstNumber: {
      type: String,
      default: "",
      trim: true,
    },

    // IATA approval
    approvedByIata: {
      type: Boolean,
      default: null,
    },

    // Modes of transport
    modesOfTransport: {
      type: [String],
      enum: [
        "Flight",
        "Train",
        "Bus",
        "Cruise",
        "Cab / Taxi",
        "Self Drive",
      ],
      default: [],
    },

    // Services offered
    services: {
      type: [String],
      enum: [
        "Flight Booking",
        "Hotel Booking",
        "Holiday Packages",
        "Visa Assistance",
        "Travel Insurance",
        "Corporate Travel",
        "Other",
      ],
      default: [],
    },

    // Travel Management Software
    hasTravelMgmtSoftware: {
      type: Boolean,
      default: null,
    },
    softwareName: {
      type: String,
      default: "",
      trim: true,
    },

    // Destinations
    destinations: {
      type: [String],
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

    // Size
    numberOfEmployees: {
      type: Number,
      default: null,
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
    collection: "travel_agency_profiles",
  }
);

// Pre-validate hook for requiring countries when international operations selected
TravelAgencyProfileSchema.pre("validate", function (next) {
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

// Auto-increment companyCode for new documents
TravelAgencyProfileSchema.pre("save", async function (next) {
  if (!this.isNew) return next();

  try {
    const counter = await Counter.findOneAndUpdate(
      { id: "travelAgencyCompanyCode" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    this.companyCode = counter.seq;
    next();
  } catch (err) {
    next(err);
  }
});

module.exports =
  mongoose.models.TravelAgencyProfile ||
  mongoose.model("TravelAgencyProfile", TravelAgencyProfileSchema);


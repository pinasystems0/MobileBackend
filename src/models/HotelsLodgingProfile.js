const mongoose = require("mongoose");
const Counter = require("./counter");

const HotelsLodgingProfileSchema = new mongoose.Schema(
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

    // Property identity
    propertyName: {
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
    contactPerson: {
      type: String,
      default: "",
      trim: true,
    },
    mobile: {
      type: String,
      default: "",
    },
    address: {
      type: String,
      required: true,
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

    // Property type
    propertyType: {
      type: String,
      enum: ["Hotel", "Resort", "Homestay", "Guest House", "Hostel", "Lodge", "Villa", "Apartment"],
      default: "Hotel",
    },

    starRating: {
      type: String,
      default: null,
    },

    propertySize: {
      type: Number,
      default: null,
    },

    // Number of rooms
    numberOfRooms: {
      type: Number,
      default: null,
    },

    // Check-in / Check-out times
    checkInTime: {
      type: String,
      default: "",
    },
    checkOutTime: {
      type: String,
      default: "",
    },

    // Services / amenities offered
    services: {
      type: [String],
      enum: [
        "Restaurant",
        "Room Service",
        "Housekeeping",
        "Laundry",
        "Concierge",
        "Parking",
        "Pool",
        "Gym",
        "Spa",
        "Airport Shuttle",
        "Free WiFi",
        "Breakfast Included",
        "Swimming Pool",
        "Wi-Fi",
      ],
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
    collection: "hotels_lodging_profiles",
  }
);

// Auto-increment companyCode for new documents
HotelsLodgingProfileSchema.pre("save", async function (next) {
  if (!this.isNew) return next();

  try {
    const counter = await Counter.findOneAndUpdate(
      { id: "hotelsLodgingCompanyCode" },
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
  mongoose.models.HotelsLodgingProfile ||
  mongoose.model("HotelsLodgingProfile", HotelsLodgingProfileSchema);


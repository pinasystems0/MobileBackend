const mongoose = require("mongoose");

const TouristProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    fullName: {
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

    mobileNumber: {
      type: String,
      required: true,
    },

    dateOfBirth: {
      type: Date,
      default: null,
    },

    gender: {
      type: String,
      enum: ["Male", "Female", "Other", "Prefer not to say"],
      default: null,
    },

    travelType: {
      type: String,
      enum: ["Single", "Group"],
      default: null,
    },

    nationality: {
      type: String,
      enum: ["Indian", "Non-Indian"],
      default: null,
    },

    numberOfMembers: {
      type: Number,
      default: null,
    },

    preferredLanguage: {
      type: String,
      default: null,
      trim: true,
    },

    preferredDestination: {
      type: String,
      default: null,
      trim: true,
    },

    purposeOfVisit: {
      type: String,
      default: null,
      trim: true,
    },

    preferredTransport: {
      type: String,
      default: null,
      trim: true,
    },

    preferredAccommodation: {
      type: String,
      default: null,
      trim: true,
    },

    travelStartDate: {
      type: Date,
      default: null,
    },

    travelEndDate: {
      type: Date,
      default: null,
    },

    emergencyContactName: {
      type: String,
      default: null,
      trim: true,
    },

    emergencyContactNumber: {
      type: String,
      default: null,
    },

    specialRequirements: {
      type: String,
      default: null,
      trim: true,
    },
  },
  {
    timestamps: true,
    collection: "tourist_profiles",
  }
);

module.exports = mongoose.model("TouristProfile", TouristProfileSchema);


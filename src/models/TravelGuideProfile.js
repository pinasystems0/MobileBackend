const mongoose = require("mongoose");

const TravelGuideProfileSchema = new mongoose.Schema(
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

    guideType: {
      type: String,
      enum: [
        "Private Guide",
        "Tour Guide",
        "Adventure Guide",
        "Cultural Guide",
        "Local Guide",
        "Other",
      ],
      default: null,
    },

    guideLicenseNumber: {
      type: String,
      default: "",
      trim: true,
    },

    yearsOfExperience: {
      type: Number,
      default: null,
    },

    languagesKnown: {
      type: [String],
      default: [],
    },

    preferredLanguageForGuiding: {
      type: String,
      default: null,
      trim: true,
    },

    expertiseAreas: {
      type: [String],
      default: [],
    },

    preferredLocations: {
      type: [String],
      default: [],
    },

    transportationMode: {
      type: String,
      default: null,
      trim: true,
    },

    availability: {
      type: String,
      enum: ["Full-time", "Part-time", "Weekends", "Custom"],
      default: null,
    },

    aboutYourself: {
      type: String,
      default: "",
      trim: true,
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
  },
  {
    timestamps: true,
    collection: "travel_guide_profiles",
  }
);

module.exports =
  mongoose.models.TravelGuideProfile ||
  mongoose.model("TravelGuideProfile", TravelGuideProfileSchema);


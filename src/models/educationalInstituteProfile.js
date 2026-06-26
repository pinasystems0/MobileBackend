const mongoose = require("mongoose");

const EducationalInstituteProfileSchema = new mongoose.Schema(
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
      required: true,
      unique: true,
      index: true,
    },

    // Institute identity
    instituteName: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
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

    // Academic details
    academicLevels: {
      type: [String],
      enum: ["Primary", "Secondary", "Higher", "UG", "PG"],
      default: [],
    },
    stream: {
      type: String,
      trim: true,
      default: "",
    },
    sports: {
      type: String,
      trim: true,
      default: "",
    },

    // Contact
    contact: {
      type: String,
      trim: true,
      default: "",
    },

    // Size
    noOfStudents: {
      type: Number,
      default: null,
    },
    noOfTeachers: {
      type: Number,
      default: null,
    },

    // Mode
    modeOfEducation: {
      type: String,
      enum: ["Online", "Offline", "Hybrid", ""],
      default: "",
    },

    onboarding: {
      completed: { type: Boolean, default: false },
    },
  },
  {
    timestamps: true,
    collection: "educationalinstituteprofiles",
  }
);

module.exports = mongoose.model(
  "EducationalInstituteProfile",
  EducationalInstituteProfileSchema
);
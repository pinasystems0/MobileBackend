const mongoose = require("mongoose");

const StudentProfileSchema = new mongoose.Schema(
  {
    // ✅ SAME AS JWT (Mongo _id)
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
    },

    // ===== EDUCATION =====
    board: {
      type: String,
      enum: ["CBSE", "ICSE", "ISC", "State Board"],
      required: true,
    },

    standard: {
      type: String,
      required: true,
    },

    schoolName: {
      type: String,
      required: true,
      trim: true,
    },

    medium: {
      type: String,
      default: null,
    },

    stream: {
      type: String,
      default: null,
    },

    // ===== PERSONAL =====
    dob: {
      type: Date,
      default: null,
    },

    city: {
      type: String,
      default: null,
    },

    state: {
      type: String,
      default: null,
    },

    // ===== PARENT =====
    parentName: {
      type: String,
      default: null,
    },

    parentEmail: {
      type: String,
      default: null,
    },

    parentMobile: {
      type: String,
      default: null,
    },

    relationship: {
      type: String,
      default: null,
      enum: ["Father", "Mother", "Guardian", "Other"],
    },
  },
  {
    timestamps: true,
    collection: "studentprofiles",
  }
);

module.exports = mongoose.model("StudentProfile", StudentProfileSchema);

const mongoose = require("mongoose");

const ProfessionalProfileSchema = new mongoose.Schema(
  {
    profession_id: { 
      type: Number, 
      required: true 
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    profession: {
      type: String,
      required: true,
      trim: true,
    },

    educationLevel: { 
      type: String, 
      required: true 
    },

    educationDegree: { 
      type: String, 
      required: true 
    },

    experience: { 
      type: String, 
      required: true 
    },

    industry: { 
      type: String, 
      required: true 
    },

    employeeRole: { 
      type: String, 
      required: true 
    },

    // ✅ NEW FIELD (OPTIONAL)
    careerTarget: { 
      type: String, 
      default: null,
      trim: true 
    },

    useGenerativeAI: [
      {
        model: { type: String },
      },
    ],

    registrationCompleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    collection: "professional",
  }
);

module.exports = mongoose.model(
  "ProfessionalProfile",
  ProfessionalProfileSchema
);
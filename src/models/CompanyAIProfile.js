const mongoose = require("mongoose");

const CompanyAIProfileSchema =
  new mongoose.Schema(
    {
      userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true,
        index: true,
      },

      category: {
        type: String,
        default: "",
      },

      usingGenerativeAI: {
        type: Boolean,
        default: false,
      },

      aiModelsUsed: {
        type: [String],
        default: [],
      },

      aiUsageReason: {
        type: String,
        default: "",
      },

      aiHelpExpectation: {
        type: String,
        default: "",
      },

      onboarding: {
        completed: {
          type: Boolean,
          default: false,
        },
      },
    },
    {
      timestamps: true,
      collection: "company_ai_profiles",
    }
  );

module.exports =
  mongoose.models.CompanyAIProfile ||
  mongoose.model(
    "CompanyAIProfile",
    CompanyAIProfileSchema
  );
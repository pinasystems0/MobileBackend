const mongoose = require("mongoose");
const DeepfakeScanSchema = new mongoose.Schema(
  {
    deepId: { type: Number, unique: true, index: true },

    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },

    mediaData: { type: Buffer, required: true },
    contentType: { type: String, required: true },
    originalName: { type: String },

    category: {
      type: String,
      enum: ["image", "video", "audio"],
      required: true,
    },

    // ✅ ADD THESE
    mediaType: {
      type: String,
      enum: ["image", "video", "audio"],
    },

    provider: {
      type: String,
    },

    providerError: {
      type: String,
    },

    score: { type: Number, default: null },
    verdict: { type: String, default: null },
    apiMediaId: { type: String, default: null },

    rawApiResponse: mongoose.Schema.Types.Mixed,

    analysisDetails: {
      deepfakeScore: Number,
      genaiScore: Number,
      riskLevel: String,
      detectedType: String,
      detectedSubtype: String,
      deepfakeCategory: String,
      explanation: String,
      confidencePercent: Number,
      operationsUsed: Number,
      analysisVersion: String,
    },
  },
  {
    timestamps: true,
    collection: "deepfake_scans",
  }
);
module.exports = mongoose.model(
  "DeepfakeScan",
  DeepfakeScanSchema
);
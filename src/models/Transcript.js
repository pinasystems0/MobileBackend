// const mongoose = require("mongoose");

// const TranscriptSchema = new mongoose.Schema(
// {
// providerName: { type: String, required: true, default: "assemblyai" },
// userId:       { type: String },

// // Input info — saved BEFORE the API call
// source:           { type: String, enum: ["url", "upload"], required: true },
// audioUrl:         { type: String, required: true },
// originalFileName: { type: String },

// // Provider metadata
// aaiTranscriptId: { type: String, index: true },

// // Status tracking
// status: {
//   type: String,
//   enum: ["pending", "processing", "completed", "error"],
//   default: "pending"
// },

// text:      { type: String },
// summary:   { type: String },
// confidence:{ type: Number },
// audioDuration: { type: Number },
// error:     { type: String },

// // Rich analysis
// highlights: { type: Array },
// sentiment:  { type: Array },
// chapters:   { type: Array },

// // Usage metrics
// fileSizeBytes:   { type: Number, default: 0 },
// estimatedTokens: { type: Number, default: 0 },

// // Raw provider JSON
// rawResponse: { type: mongoose.Schema.Types.Mixed }
// },
// {
// collection: "transcriptions",
// timestamps: true
// }
// );

// module.exports = mongoose.model("Transcript", TranscriptSchema);


const mongoose = require("mongoose");

const studyContentSchema = new mongoose.Schema(
  {
    userEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },

    board: String,
    standard: String,
    stream: String,

    subjectName: String,
    subjectCode: String,
    unitName: String,
    chapterName: String,

    source: {
      type: String,
      enum: ["timetable", "syllabus_fallback"],
      default: "syllabus_fallback",
    },

    dayOfWeek: String,
    slotLabel: String,

    contentType: {
      type: String,
      enum: [
        "chapter_summary",
        "mcq_test",
        "short_notes",
        "practice_questions",
      ],
      default: "chapter_summary",
    },

    title: String,

    pdfUrl: {
      type: String,
      default: "",
      trim: true,
    },

    content: {
      type: String,
      default: "",
    },

    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      default: "processing",
    },

    processingStartedAt: Date,
    completedAt: Date,
    failedAt: Date,
    retryCount: {
      type: Number,
      default: 0,
    },
    lastError: {
      type: String,
      default: "",
    },

    emailSent: { type: Boolean, default: false },
    deliveredAt: Date,
    jobDocId: String,
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: "study_content",
  }
);

studyContentSchema.index({ userEmail: 1, createdAt: -1 });
studyContentSchema.index({ userEmail: 1, status: 1, createdAt: -1 });
studyContentSchema.index({ userEmail: 1, chapterName: 1, dayOfWeek: 1 });
studyContentSchema.index(
  { userEmail: 1, chapterName: 1, contentType: 1 },
  { unique: true, name: "uniq_study_content_user_chapter_type" }
);

module.exports =
  mongoose.models.StudyContent ||
  mongoose.model("StudyContent", studyContentSchema);

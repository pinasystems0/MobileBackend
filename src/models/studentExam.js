const mongoose = require("mongoose");

const studentExamSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    examMasterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ExamMaster",
    },
    examName: { type: String, trim: true },


    subject: { type: String, trim: true },

    totalMarks: { type: Number },

    obtainedMarks: { type: Number },

    grade: { type: String, trim: true },

    semester: { type: String, trim: true },

    digilockerLink: { type: String, trim: true },

    examDate: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("StudentExam", studentExamSchema);

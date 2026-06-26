const mongoose = require("mongoose");

const InstituteStudentUploadSchema = new mongoose.Schema(
  {
    companyCode: { type: Number, required: true, index: true },
    studentCode: { type: Number, required: true, unique: true, index: true },
    supervisorCode: { type: Number, default: null, index: true },

    uploadedByInstituteId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
        index: true,
    },
    
    studentName: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    mobile: { type: String, trim: true },

    board: { type: String, default: "" },
    standard: { type: String, default: "" },
    stream: { type: String, default: "" },
    medium: { type: String, default: "" },

schoolName: { type: String, default: "" },

city: { type: String, default: "" },

state: { type: String, default: "" },

dateOfBirth: { type: String, default: "" },

    sourceExcelFile: {
      type: String,
      default: "",
    },

    rawRow: { type: Object, default: {} },
    status: { type: String, enum: ["uploaded", "error"], default: "uploaded" },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true, collection: "institute_student_uploads" }
);

module.exports =
  mongoose.models.InstituteStudentUpload ||
  mongoose.model("InstituteStudentUpload", InstituteStudentUploadSchema);
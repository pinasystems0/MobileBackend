const mongoose = require("mongoose");

const InstituteTeacherUploadSchema = new mongoose.Schema(
  {
    companyCode: { type: Number, required: true, index: true },
    supervisorCode: { type: Number, required: true, unique: true, index: true },

    uploadedByInstituteId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
        index: true,
    },

    teacherName: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    mobile: { type: String, trim: true },

    subjects: { type: [String], default: [] },
    classes: { type: [String], default: [] },
    boards: { type: [String], default: [] },
    teachingMode: { type: [String], default: [] },
    experience: { type: String, default: "" },
    teacherType: {
  type: String,
  default: "",
},

languages: {
  type: [String],
  default: [],
},

city: {
  type: String,
  default: "",
},

state: {
  type: String,
  default: "",
},

    sourceExcelFile: {
      type: String,
      default: "",
    },

    rawRow: { type: Object, default: {} },
    status: { type: String, enum: ["uploaded", "error"], default: "uploaded" },
    errorMessage: { type: String, default: "" },
  },
  { timestamps: true, collection: "institute_teacher_uploads" }
);

module.exports =
  mongoose.models.InstituteTeacherUpload ||
  mongoose.model("InstituteTeacherUpload", InstituteTeacherUploadSchema);
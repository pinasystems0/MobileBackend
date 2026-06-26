const mongoose = require('mongoose');

const employeeProfileSchema = new mongoose.Schema(
  {
    // ===============================
    // USER LINK
    // ===============================
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },

    // ===============================
    // EDUCATION DETAILS
    // ===============================
    educationLevel: {
      type: String,
      enum: ['SSC', 'HSC', 'Graduate', 'Postgraduate', 'Diploma', 'Doctorate'],
      default: null,
    },

    educationDegree: {
      type: String,
      enum: [
        'Art',
        'Science',
        'Commerce',
        'Arts',
        'Engineering',
        'Doctor',
        'MBA',
        'Chartered Accountant',
        'Company Secretary',
        'CFA',
        'IAS',
        'IPS',
        'Other',
      ],
      default: null,
    },

    otherDegree: {
      type: String,
      default: null,
    },

    experience: {
      type: String,
      enum: ['0-2 Years', '2-5 Years', '5-10 Years', '10+ Years'],
      default: null,
    },

    // ===============================
    // INDUSTRY DETAILS
    // ===============================
    industry: {
      type: String,
      enum: [
        'Diet Manufacturing',
        'Chemical',
        'Information Technology',
        'BPO',
        'Automobile',
        'Telecom',
        'Other',
      ],
      default: null,
    },

    otherIndustry: {
      type: String,
      default: null,
    },

    // ===============================
    // ROLE DETAILS
    // ===============================
    role: {
      type: String,
      enum: ['Trainee', 'Clerk', 'Officer', 'Manager', 'Director', 'Other'],
      default: null,
    },

    otherRole: {
      type: String,
      default: null,
    },

    careerTarget: {
  type: String,
  default: null,
  trim: true
},

    // ===============================
    // WORK / AI DETAILS
    // ===============================
    dailyTasks: {
      type: String,
      maxlength: 1000,
      default: null,
    },

    usesGenerativeAI: {
      type: Boolean,
      default: false,
    },

    aiTools: {
      type: [String],
      default: [],
    },

    otherAiTool: {
      type: String,
      default: null,
    },

    helpDescription: {
      type: String,
      maxlength: 1000,
      default: null,
    },

    // ===============================
    // PROFILE STATUS
    // ===============================
    registrationCompleted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('EmployeeProfile', employeeProfileSchema);

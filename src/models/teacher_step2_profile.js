const mongoose = require("mongoose");

const TeacherStep2ProfileSchema = new mongoose.Schema(
  {
    // 🔗 User reference
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },

    /* =========================
       Type of Teacher
    ========================= */
    teacherTypes: {
      type: [String],
      enum: [
        "School Teacher",
        "College Teacher",
        "Coaching Class Teacher",
        "Private Tutor",
      ],
      default: [],
    },

    /* =========================
       Teaching Mode
    ========================= */
    teachingMode: {
      type: [String],
      enum: ["Online", "Offline", "Both"],
      default: [],
    },

    /* =========================
       Languages
    ========================= */
    languages: {
      type: [String],
      default: [],
    },

    /* =========================
       Location
    ========================= */
    location: {
      state: {
        type: String,
        default: "",
      },
      city: {
        type: String,
        default: "",
      },
      pincode: {
        type: String,
        default: "",
      },
    },

    /* =========================
       Institutions (Max 3)
    ========================= */
    institutions: {
      type: [String],
      default: [],
      validate: {
        validator: function (v) {
          return v.length <= 3;
        },
        message: "Maximum 3 institutions allowed",
      },
    },

    /* =========================
       Boards
    ========================= */
    boards: {
      type: [String],
      enum: ["CBSE", "ICSE", "ISC", "State Board"],
      default: [],
    },

    stateBoard: {
      type: String,
      default: "",
    },

    stepCompleted: {
      type: Boolean,
      default: true,
    },

    isSkipped: {
      type: Boolean,
      default: false,
    },

    stepCompletedAt: {
      type: Date,
      default: null,
    },

    // ❌ REMOVE OR FIX searchTags to avoid parallel array issues
    searchTags: {
      type: [String],
      default: [],
    },

    profileCompletion: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },

    lastUpdatedBy: {
      type: String,
      enum: ["user", "admin", "system"],
      default: "user",
    },

    status: {
      type: String,
      enum: ["active", "inactive", "pending"],
      default: "active",
    },

    version: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
    collection: "teacher_step2_profiles",
  }
);

// ✅ KEEP ONLY SIMPLE INDEXES - REMOVE ALL COMPLEX ONES THAT CAUSE PARALLEL ARRAY ERRORS
TeacherStep2ProfileSchema.index({ email: 1, status: 1 });
TeacherStep2ProfileSchema.index({ "location.state": 1 });
TeacherStep2ProfileSchema.index({ "location.city": 1 });

// ✅ MODIFIED PRE-SAVE HOOK (SIMPLIFIED)
TeacherStep2ProfileSchema.pre("save", function(next) {
  let completion = 0;
  
  // Calculate based on filled fields (8 fields total)
  if (this.teacherTypes?.length > 0) completion += 12.5;
  if (this.teachingMode?.length > 0) completion += 12.5;
  if (this.languages?.length > 0) completion += 12.5;
  if (this.location?.state) completion += 12.5;
  if (this.institutions?.length > 0) completion += 12.5;
  if (this.boards?.length > 0) completion += 12.5;
  if (this.stateBoard) completion += 12.5;
  if (this.stepCompleted) completion += 12.5;
  
  this.profileCompletion = Math.round(completion);
  this.stepCompletedAt = this.stepCompleted ? new Date() : null;
  
  // Simple search tags update - NO parallel operations
  const tags = [];
  if (Array.isArray(this.teacherTypes) && this.teacherTypes.length > 0) {
    tags.push(...this.teacherTypes);
  }
  if (Array.isArray(this.boards) && this.boards.length > 0) {
    tags.push(...this.boards);
  }
  if (Array.isArray(this.languages) && this.languages.length > 0) {
    tags.push(...this.languages);
  }
  if (this.location?.state) {
    tags.push(this.location.state);
  }
  this.searchTags = [...new Set(tags)]; // Remove duplicates
  
  next();
});

// ✅ STATIC METHODS
TeacherStep2ProfileSchema.statics.findByEmail = function(email) {
  return this.findOne({ email: email.toLowerCase(), status: "active" });
};

TeacherStep2ProfileSchema.statics.findActiveProfiles = function() {
  return this.find({ 
    status: "active",
    stepCompleted: true 
  });
};

module.exports = mongoose.model(
  "TeacherStep2Profile",
  TeacherStep2ProfileSchema
);
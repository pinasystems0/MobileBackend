const mongoose = require("mongoose");

const TeacherStep3LevelsSchema = new mongoose.Schema(
  {
    // 🔗 User reference
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
      unique: true,
    },

    // ✅ ADD EMAIL FOR EASIER QUERIES
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },

    /* =========================
       Education Levels
    ========================= */
    educationLevels: {
      type: [String],
      enum: [
        "KG",
        "Primary",
        "Secondary",
        "Higher Secondary",
        "Under Graduation",
        "Post Graduation",
        "Others",
      ],
      required: true,
      default: [], // ✅ ADD DEFAULT
    },

    /* =========================
       Classes / Standards
       Structured format for better querying
    ========================= */
    classes: {
      type: [String],
      required: true,
      default: [], // ✅ ADD DEFAULT
    },

    // ✅ ADD STRUCTURED CLASSES BY LEVEL
    classesByLevel: {
      KG: [String], // ["Nursery", "Jr KG", "Sr KG"]
      Primary: [String], // ["Std 1", "Std 2", "Std 3", "Std 4", "Std 5"]
      Secondary: [String], // ["Std 6", "Std 7", "Std 8", "Std 9", "Std 10"]
      "Higher Secondary": [String], // ["Std 11", "Std 12"]
      "Under Graduation": [String], // ["FY", "SY", "TY"]
      "Post Graduation": [String], // ["PG Year 1", "PG Year 2"]
      Others: [String], // Custom classes
    },

    // ✅ ADD OTHER LEVEL DETAILS IF SELECTED
    otherLevelDetail: {
      type: String,
      default: "", // e.g., "Diploma", "Certificate Course"
    },

    stepCompleted: {
      type: Boolean,
      default: true,
    },

    // ✅ ADD SKIP STATUS
    isSkipped: {
      type: Boolean,
      default: false,
    },

    // ✅ ADD COMPLETION TIMESTAMP
    stepCompletedAt: {
      type: Date,
      default: null,
    },

    // ✅ ADD PROFILE COMPLETION PERCENTAGE
    profileCompletion: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },

    // ✅ ADD STATUS
    status: {
      type: String,
      enum: ["active", "inactive", "pending"],
      default: "active",
    },

    // ✅ ADD SEARCH TAGS FOR FILTERING
    searchTags: {
      type: [String],
      default: function() {
        const tags = [];
        if (this.educationLevels) tags.push(...this.educationLevels);
        if (this.classes) tags.push(...this.classes);
        if (this.otherLevelDetail) tags.push(this.otherLevelDetail);
        return tags;
      },
    },

    // ✅ ADD LAST UPDATED TRACKING
    lastUpdatedBy: {
      type: String,
      enum: ["user", "admin", "system"],
      default: "user",
    },

    // ✅ ADD VERSION
    version: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
    collection: "teacher_step3_levels",
    
    // ✅ ADD INDEXES FOR PERFORMANCE
    indexes: [
      { email: 1, status: 1 },
      { educationLevels: 1 },
      { classes: 1 },
      { "classesByLevel.KG": 1 },
      { "classesByLevel.Primary": 1 },
      { "classesByLevel.Secondary": 1 },
      { "classesByLevel.Higher Secondary": 1 },
    ],
  }
);

// ✅ ADD PRE-SAVE HOOK FOR AUTO-CALCULATION
TeacherStep3LevelsSchema.pre("save", function(next) {
  // Calculate profile completion
  let completion = 0;
  if (this.educationLevels?.length > 0) completion += 50;
  if (this.classes?.length > 0) completion += 50;
  
  this.profileCompletion = Math.round(completion);
  this.stepCompletedAt = this.stepCompleted ? new Date() : null;
  
  // Auto-update search tags
  this.searchTags = [];
  if (this.educationLevels) this.searchTags.push(...this.educationLevels);
  if (this.classes) this.searchTags.push(...this.classes);
  if (this.otherLevelDetail) this.searchTags.push(this.otherLevelDetail);
  
  // Auto-populate classesByLevel from flat classes array
  if (this.classes && this.classes.length > 0) {
    const levelMapping = {
      "Nursery": "KG", "Jr KG": "KG", "Sr KG": "KG",
      "Std 1": "Primary", "Std 2": "Primary", "Std 3": "Primary", 
      "Std 4": "Primary", "Std 5": "Primary",
      "Std 6": "Secondary", "Std 7": "Secondary", "Std 8": "Secondary",
      "Std 9": "Secondary", "Std 10": "Secondary",
      "Std 11": "Higher Secondary", "Std 12": "Higher Secondary",
      "FY": "Under Graduation", "SY": "Under Graduation", "TY": "Under Graduation",
      "PG Year 1": "Post Graduation", "PG Year 2": "Post Graduation"
    };
    
    // Initialize classesByLevel
    this.classesByLevel = {
      KG: [], Primary: [], Secondary: [], 
      "Higher Secondary": [], "Under Graduation": [], 
      "Post Graduation": [], Others: []
    };
    
    // Group classes by level
    this.classes.forEach(cls => {
      const level = levelMapping[cls] || "Others";
      if (!this.classesByLevel[level].includes(cls)) {
        this.classesByLevel[level].push(cls);
      }
    });
  }
  
  next();
});

// ✅ ADD STATIC METHODS FOR BUSINESS LOGIC
TeacherStep3LevelsSchema.statics.findByEmail = function(email) {
  return this.findOne({ email, status: "active" });
};

TeacherStep3LevelsSchema.statics.findByEducationLevel = function(level) {
  return this.find({ 
    educationLevels: level, 
    status: "active" 
  });
};

TeacherStep3LevelsSchema.statics.findByClass = function(className) {
  return this.find({ 
    classes: className, 
    status: "active" 
  });
};

// ✅ ADD INSTANCE METHOD FOR DISPLAY
TeacherStep3LevelsSchema.methods.getFormattedLevels = function() {
  const formatted = {};
  for (const level in this.classesByLevel) {
    if (this.classesByLevel[level].length > 0) {
      formatted[level] = this.classesByLevel[level];
    }
  }
  return formatted;
};

module.exports = mongoose.model(
  "TeacherStep3Levels",
  TeacherStep3LevelsSchema
);
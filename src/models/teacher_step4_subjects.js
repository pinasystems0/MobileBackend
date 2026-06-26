const mongoose = require("mongoose");

const TeacherStep4SubjectsSchema = new mongoose.Schema(
  {
    // 🔗 User reference
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
      unique: true,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },

    /* =========================
       Subjects (Max 20)
    ========================= */
    subjects: {
      type: [String],
      required: true,
      default: [],
      validate: {
        validator: function(v) {
          return v.length <= 20;
        },
        message: "Maximum 20 subjects allowed"
      }
    },

    // ✅ Track custom subjects separately
    customSubjects: {
      type: [String],
      default: []
    },

    // ✅ Total subjects count for quick reference
    totalSubjects: {
      type: Number,
      default: 0
    },

    registrationCompleted: {
      type: Boolean,
      default: true,
    },

    registrationCompletedAt: {
      type: Date,
      default: null,
    },

    // ✅ Track skipped step
    isSkipped: {
      type: Boolean,
      default: false,
    },

    // ✅ Track step completion
    stepCompleted: {
      type: Boolean,
      default: false,
    },

    status: {
      type: String,
      enum: ["active", "inactive", "pending"],
      default: "active",
    },

    // ✅ Store step completion date
    completedAt: {
      type: Date,
      default: null
    },

    // ✅ For admin tracking
    lastUpdatedBy: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },

    // ✅ For data migration tracking
    dataVersion: {
      type: Number,
      default: 1
    }
  },
  {
    timestamps: true,
    collection: "teacher_step4_subjects",
    
    // ✅ Optimized indexes
    indexes: [
      { email: 1, status: 1 },
      { subjects: 1 },
      { isSkipped: 1 },
      { registrationCompleted: 1 }
    ]
  }
);

// ✅ Auto-calculate total subjects
TeacherStep4SubjectsSchema.pre("save", function(next) {
  // Calculate total subjects
  this.totalSubjects = this.subjects.length;
  
  // Set completion timestamps
  if (this.subjects.length > 0 && !this.stepCompleted) {
    this.stepCompleted = true;
    this.completedAt = new Date();
  }
  
  // Auto-detect custom subjects
  if (this.subjects && this.subjects.length > 0) {
    // Define standard subjects list
    const standardSubjects = [
      "Mathematics", "Maths", "Physics", "Chemistry", "Biology", "Science",
      "English", "Hindi", "Marathi", "Computer", "Computer Science",
      "Coding", "Programming", "AI", "Artificial Intelligence", "Data Science",
      "Social Science", "History", "Geography", "Economics", "Accountancy",
      "Business Studies", "Music", "Dance", "Sports", "Yoga", "Art", "Drawing",
      "Painting", "Environmental Science", "Political Science", "Psychology",
      "Sociology", "Physical Education", "Sanskrit", "French", "German", 
      "Spanish", "Robotics", "Machine Learning", "Web Development",
      "Mobile App Development", "Database Management", "Cyber Security",
      "Cloud Computing", "Internet of Things", "Blockchain", "Digital Marketing",
      "Graphic Design", "Animation"
    ];
    
    // Find custom subjects
    this.customSubjects = this.subjects.filter(
      subject => !standardSubjects.includes(subject)
    );
  }
  
  // Set registration completion timestamp
  if (this.registrationCompleted && !this.registrationCompletedAt) {
    this.registrationCompletedAt = new Date();
  }
  
  next();
});

// ✅ Static methods for queries
TeacherStep4SubjectsSchema.statics.findByEmail = function(email) {
  return this.findOne({ email, status: "active" });
};

TeacherStep4SubjectsSchema.statics.findBySubject = function(subject) {
  return this.find({ 
    subjects: subject, 
    status: "active" 
  }).select('email userId subjects totalSubjects');
};

TeacherStep4SubjectsSchema.statics.findTeachersWithSubjects = function() {
  return this.find({ 
    subjects: { $exists: true, $not: { $size: 0 } },
    status: "active" 
  }).select('email userId subjects totalSubjects customSubjects');
};

TeacherStep4SubjectsSchema.statics.findSkippedProfiles = function() {
  return this.find({ 
    isSkipped: true,
    status: "active" 
  });
};

// ✅ Instance methods
TeacherStep4SubjectsSchema.methods.hasSubject = function(subject) {
  return this.subjects.includes(subject);
};

TeacherStep4SubjectsSchema.methods.addSubject = function(subject) {
  if (!this.subjects.includes(subject) && this.subjects.length < 20) {
    this.subjects.push(subject);
    return true;
  }
  return false;
};

TeacherStep4SubjectsSchema.methods.removeSubject = function(subject) {
  const index = this.subjects.indexOf(subject);
  if (index > -1) {
    this.subjects.splice(index, 1);
    return true;
  }
  return false;
};

TeacherStep4SubjectsSchema.methods.getSubjectsSummary = function() {
  return {
    total: this.subjects.length,
    custom: this.customSubjects.length,
    standard: this.subjects.length - this.customSubjects.length,
    subjects: this.subjects
  };
};

// ✅ Text search index for subject search
TeacherStep4SubjectsSchema.index(
  { subjects: "text" },
  {
    weights: {
      subjects: 1
    },
    name: "subjects_text_search"
  }
);

module.exports = mongoose.model(
  "TeacherStep4Subjects",
  TeacherStep4SubjectsSchema
);
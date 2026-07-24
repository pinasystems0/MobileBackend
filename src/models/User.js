const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Counter = require("./counter");

const UserSchema = new mongoose.Schema(
  {
    // ===============================
    // AUTO INCREMENT USER ID
    // ===============================
    userId: {
      type: Number,
      unique: true,
      index: true,
    },

    // ===============================
    // BASIC INFO (STEP 1)
    // ===============================
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 50,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/,
        "Please enter a valid email",
      ],
    },

    mobile: {
      type: String,
      required: function () {
        return this.authProvider === "local" && !this.googleId && !this.facebookId;
      },
      trim: true,
    },

    password: {
      type: String,
      required: function () {
        return this.authProvider === "local" && !this.googleId && !this.facebookId;
      },
      minlength: 8,
    },

    profilePicture: {
      type: String,
      default: null,
    },

    // ===============================
    // AUTH PROVIDERS
    // ===============================
    authProvider: {
      type: String,
      enum: ["local", "google", "facebook"],
      default: "local",
    },

    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },

    googleEmail: {
      type: String,
      lowercase: true,
      trim: true,
    },

    facebookId: {
      type: String,
      unique: true,
      sparse: true,
    },

    createdVia: {
      type: String,
      enum: ["manual", "google", "facebook"],
      default: "manual",
    },

    // ===============================
    // CATEGORY & ACCOUNT TYPE
    // ===============================
    category: {
      type: String,
      enum: [
        "Student",
        "Teacher",
        "Employee",
        "Tourist",
        "Travel Guide",
        "Professional",
        "Corporate",
        "Educational Institute",
        "HR Placement Agency",
        "Travel Agency",
        "Hotels & Lodging",
      ],
      default: null,
    },

    accountType: {
      type: String,
      enum: ["private", "company", "NGO"],
      default: "private",
    },

    userType: {
  type: String,
  enum: [
    "free",
    "paid",
    "individual",
    "academy",
    "free_trial"
  ],
  default: "free",
},

    // ===============================
    // ACCOUNT STATUS ✅ UPDATED
    // ===============================
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },

    verified: {
      type: Boolean,
      default: false,
    },
    // ✅ Send welcome email after first successful local login only
    welcomeEmailSent: {
      type: Boolean,
      default: false,
    },

    // ✅ One-time student welcome push (FCM) after first verified login
    welcomeStudentPushSent: {
      type: Boolean,
      default: false,
    },

    termsAccepted: {
      type: Boolean,
      default: false,
    },

    // ✅ NEW: Track deletion timestamp
    deletedAt: {
      type: Date,
      default: null,
    },


    // ===============================
    // TOKENS & BALANCE
    // ===============================
    tokens: {
      type: Number,
      default: 0,
    },

    balance: {
      type: Number,
      default: 0,
    },
    freeTrialUsed: {
  type: Boolean,
  default: false,
},
currentPlan: {
  type: String,
  default: "free",
},
planExpiryDate: {
  type: Date,
  default: null,
},

    // ===============================
    // REGISTRATION FLOW TRACKING
    // ===============================
    registration: {
      submittedStep1: {
        type: Boolean,
        default: false,
      },
      completedStep1: {
        type: Boolean,
        default: false,
      },
      completedStep2: {
        type: Boolean,
        default: false,
      },
      completedStep3: {
        type: Boolean,
        default: false,
      },
    },

    // ===============================
    // PASSWORD / EMAIL TOKENS
    // ===============================
    verificationToken: {
      type: String,
      default: null,
    },

    verificationExpires: {
      type: Date,
      default: null,
    },

    resetPasswordToken: {
      type: String,
      default: null,
    },

    resetPasswordExpires: {
      type: Date,
      default: null,
    },
    referralCode: {
  type: String,
  trim: true,
  default: null,
},

couponCode: {
  type: String,
  trim: true,
  default: null,
},
  },
  {
    timestamps: true,
    collection: "users",
  }
);

//
// ===============================
// 🔐 HASH PASSWORD
// ===============================
UserSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();

  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

//
// ===============================
// 🔑 COMPARE PASSWORD
// ===============================
UserSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

//
// ===============================
// 🧹 CLEAN RESPONSE (HIDE SENSITIVE)
// ===============================
UserSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.verificationToken;
  delete obj.resetPasswordToken;
  delete obj.resetPasswordExpires;
  return obj;
};

//
// ===============================
// 🔢 AUTO INCREMENT userId
// ===============================
UserSchema.pre("save", async function (next) {
  if (!this.isNew) return next();

  try {
    const counter = await Counter.findOneAndUpdate(
      { id: "userId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    this.userId = counter.seq;
    next();
  } catch (err) {
    next(err);
  }
});

module.exports = mongoose.model("User", UserSchema);

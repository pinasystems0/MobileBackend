// 📁 models/AffiliateUser.js

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Counter = require("./counter");

/*
=====================================================
 LIBRARY PROFILE SCHEMA
=====================================================
*/
const libraryProfileSchema = new mongoose.Schema(
  {
    totalSeats: {
      type: Number,
      default: 0,
    },

    occupiedSeats: {
      type: Number,
      default: 0,
    },

    vacantSeats: {
      type: Number,
      default: 0,
    },

    bookingHours: {
      type: String,
      default: "",
    },

    supportedExams: {
      type: [String],
      default: [],
    },

    libraryAddress: {
      type: String,
      default: "",
      trim: true,
    },

    seatCost: {
      type: Number,
      default: 0,
    },

    seatCostType: {
      type: String,
      enum: [
        "Per Hour",
        "Per Day",
        "Per Week",
        "Per Month",
      ],
      default: "Per Hour",
    },

    minimumBookingDuration: {
      type: Number,
      default: 0,
    },

    minimumBookingType: {
      type: String,
      enum: [
        "Hours",
        "Days",
        "Weeks",
        "Months",
      ],
      default: "Hours",
    },
  },
  { _id: false }
);

/*
=====================================================
 AFFILIATE USER SCHEMA
=====================================================
*/
const AffiliateUserSchema = new mongoose.Schema(
  {
    // ===============================
    // AUTO INCREMENT AFFILIATE ID
    // ===============================
    affiliateUserId: {
      type: Number,
      unique: true,
      index: true,
    },

    // ===============================
    // BASIC INFO
    // ===============================
    affiliateName: {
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
      required: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
      minlength: 8,
    },

    profilePicture: {
      type: String,
      default: null,
    },

    // ===============================
    // ROLE
    // ===============================
    affiliateRole: {
      type: String,
      enum: [
        "Library",
        "Stationary",
        "Photo Copy & Printer",
        "School Uniform",
      ],
      required: true,
    },

    // ===============================
    // REFERRAL / COUPON
    // ===============================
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

    // ===============================
    // TERMS
    // ===============================
    termsAccepted: {
      type: Boolean,
      default: false,
    },

    // ===============================
    // ACCOUNT STATUS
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

    // ✅ Send welcome email after first successful affiliate login only
    welcomeEmailSent: {
      type: Boolean,
      default: false,
    },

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

    // ===============================
    // REMUNERATION
    // ===============================
    remunerationType: {
      type: String,
      enum: [
        "Fixed",
        "Commission",
        "Other",
      ],
      default: "Fixed",
    },

    otherRemuneration: {
      type: String,
      default: "",
      trim: true,
    },

    // ===============================
    // LINKED COMPANY IDS
    // ===============================
    linkedCompanyIds: {
      type: [String],
      default: [],
      validate: {
        validator: function (v) {
          return v.length <= 15;
        },
        message:
          "Maximum 15 company IDs allowed",
      },
    },

    // ===============================
    // LIBRARY PROFILE
    // ===============================
    libraryProfile: {
      type: libraryProfileSchema,
      default: () => ({}),
    },

    // ===============================
    // REGISTRATION FLOW
    // ===============================
    onboarding: {
      step1Completed: {
        type: Boolean,
        default: false,
      },

      libraryProfileCompleted: {
        type: Boolean,
        default: false,
      },

      finalProfileCompleted: {
        type: Boolean,
        default: false,
      },

      fullyCompleted: {
        type: Boolean,
        default: false,
      },
    },
  },
  {
    timestamps: true,
    collection: "affiliateusers",
  }
);

/*
=====================================================
 HASH PASSWORD
=====================================================
*/
AffiliateUserSchema.pre(
  "save",
  async function (next) {
    if (!this.isModified("password"))
      return next();

    try {
      const salt =
        await bcrypt.genSalt(12);

      this.password =
        await bcrypt.hash(
          this.password,
          salt
        );

      next();
    } catch (err) {
      next(err);
    }
  }
);

/*
=====================================================
 COMPARE PASSWORD
=====================================================
*/
AffiliateUserSchema.methods.comparePassword =
  async function (candidatePassword) {
    return bcrypt.compare(
      candidatePassword,
      this.password
    );
  };

/*
=====================================================
 CLEAN RESPONSE
=====================================================
*/
AffiliateUserSchema.methods.toJSON =
  function () {
    const obj = this.toObject();

    delete obj.password;

    return obj;
  };

/*
=====================================================
 AUTO INCREMENT AFFILIATE USER ID
=====================================================
*/
AffiliateUserSchema.pre(
  "save",
  async function (next) {
    if (!this.isNew) return next();

    try {
      const counter =
        await Counter.findOneAndUpdate(
          { id: "affiliateUserId" },
          { $inc: { seq: 1 } },
          {
            new: true,
            upsert: true,
          }
        );

      this.affiliateUserId =
        counter.seq;

      next();
    } catch (err) {
      next(err);
    }
  }
);

/*
=====================================================
 INDEXES
=====================================================
*/
AffiliateUserSchema.index({
  email: 1,
  mobile: 1,
});

/*
=====================================================
 EXPORT
=====================================================
*/
module.exports = mongoose.model(
  "AffiliateUser",
  AffiliateUserSchema
);
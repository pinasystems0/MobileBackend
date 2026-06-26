// 📁 routes/affiliateRegistrationRoute.js

const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const AffiliateUser = require("../models/AffiliateUser");
const User = require("../models/User");
const {
  generateToken,
  authenticateToken,
  generateVerificationTokenWithExpiry,
  generatePasswordResetTokenWithExpiry,
} = require("../utils/auth");

const {
  sendVerificationEmail,
  sendProfileUpdatedEmail,
} = require("../utils/emailService");

const AFFILIATE_ROLE_ALIASES = {
  "school uniform / bag / bus":
    "School Uniform",
};

const AFFILIATE_ROLES = [
  "Library",
  "Stationary",
  "Photo Copy & Printer",
  "School Uniform",
];

const REMUNERATION_TYPES = [
  "Fixed",
  "Commission",
  "Other",
];

const SEAT_COST_TYPES = [
  "Per Hour",
  "Per Day",
  "Per Week",
  "Per Month",
];

const MINIMUM_BOOKING_TYPES = [
  "Hours",
  "Days",
  "Weeks",
  "Months",
];

function cleanString(value) {
  const cleaned = String(value || "").trim();
  return cleaned || null;
}

function normalizeAffiliateRole(value) {
  const cleaned = cleanString(value);

  if (!cleaned) {
    return null;
  }

  const alias =
    AFFILIATE_ROLE_ALIASES[cleaned.toLowerCase()];

  return alias || cleaned;
}

function normalizeInteger(value, fallback = 0) {
  const parsed = Number.parseInt(value, 10);

  if (Number.isNaN(parsed)) {
    return fallback;
  }

  return parsed;
}

function normalizeStringArray(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  return [...new Set(
    values
      .map((value) => cleanString(value))
      .filter(Boolean)
  )];
}

function buildAffiliateSessionUser(affiliate) {
  return {
    _id: affiliate._id.toString(),
    id: affiliate._id.toString(),
    userId: affiliate._id.toString(),
    legacyUserId: affiliate.affiliateUserId,
    name: affiliate.affiliateName,
    affiliateName: affiliate.affiliateName,
    email: affiliate.email,
    mobile: affiliate.mobile,
    verified: Boolean(affiliate.verified),
    profilePicture: affiliate.profilePicture,
    category: affiliate.affiliateRole,
    affiliateRole: affiliate.affiliateRole,
    accountType: "affiliate",
    userType: "free",
    onboarding: affiliate.onboarding,
  };
}

async function findAffiliateFromRequest(req) {
  const tokenUserId = cleanString(req.userId);
  const requestEmail = cleanString(req.body?.email)
    ?.toLowerCase();

  let affiliate = null;

  if (
    tokenUserId &&
    mongoose.Types.ObjectId.isValid(tokenUserId)
  ) {
    affiliate =
      await AffiliateUser.findById(tokenUserId);
  }

  if (!affiliate && requestEmail) {
    affiliate = await AffiliateUser.findOne({
      email: requestEmail,
    });
  }

  if (
    affiliate &&
    requestEmail &&
    affiliate.email !== requestEmail
  ) {
    return null;
  }

  return affiliate;
}

/*
=====================================================
 AFFILIATE STEP 1 REGISTRATION
=====================================================
*/
router.post("/step1", async (req, res) => {
  try {
    const {
      name,
      email,
      mobile,
      password,
      profilePicture,
      category, // Library / Stationary etc
      referralCode,
      couponCode,
      termsAccepted,
      action,
    } = req.body;

    console.log(
      "[AFFILIATE_STEP1] Incoming body:",
      req.body
    );

    const normalizedName = cleanString(name);
    const normalizedEmail = cleanString(email)
      ?.toLowerCase();
    const normalizedMobile = cleanString(mobile);
    const normalizedPassword = cleanString(password);
    const normalizedRole =
      normalizeAffiliateRole(category);
    const normalizedAction =
      action === "submit" ? "submit" : "next";

    if (
      !normalizedName ||
      !normalizedEmail ||
      !normalizedMobile ||
      !normalizedPassword
    ) {
      return res.status(400).json({
        success: false,
        toastMessage: "Required fields missing",
      });
    }

    if (!normalizedRole) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Affiliate role is required",
      });
    }

    if (
      !AFFILIATE_ROLES.includes(normalizedRole)
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Invalid affiliate role selected",
      });
    }

    if (normalizedName.length < 2) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Name must be at least 2 characters long",
      });
    }

    if (normalizedPassword.length < 8) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Password must be at least 8 characters long",
      });
    }

    if (termsAccepted !== true) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Please accept the terms and conditions",
      });
    }

    const existingStandardUser =
      await User.findOne({
        email: normalizedEmail,
      }).select("_id email");

    if (existingStandardUser) {
      return res.status(409).json({
        success: false,
        toastMessage:
          "This email was already used earlier. Please try with another email.",
      });
    }

    let affiliate = await AffiliateUser.findOne({
      email: normalizedEmail,
    });

    if (affiliate) {
      return res.status(409).json({
        success: false,
        toastMessage:
          "This email is already registered",
      });
    }

    /*
    =====================================================
    CREATE AFFILIATE USER
    =====================================================
    */

    affiliate = new AffiliateUser({
      affiliateName: normalizedName,
      email: normalizedEmail,
      mobile: normalizedMobile,
      password: normalizedPassword,
      profilePicture:
        cleanString(profilePicture),
      affiliateRole: normalizedRole,
      referralCode:
        cleanString(referralCode),
      couponCode:
        cleanString(couponCode),
      termsAccepted: true,
      verified: false,
      status: "active",

      // Email verification tokens (generated at Step1)
      verificationToken: null,
      verificationExpires: null,
      resetPasswordToken: null,

      resetPasswordExpires: null,
      welcomeEmailSent: false,


      onboarding: {
        step1Completed: true,
        libraryProfileCompleted:
          normalizedRole !== "Library",
        finalProfileCompleted: false,
        fullyCompleted: false,
      },
    });

    await affiliate.save();

    console.log(
      "[AFFILIATE_STEP1] Affiliate saved:",
      {
        affiliateId:
          affiliate._id.toString(),
        email: affiliate.email,
        affiliateRole:
          affiliate.affiliateRole,
        onboarding: affiliate.onboarding,
      }
    );

    // ===============================
    // Email verification token + email (non-blocking)
    // ===============================
    const {
      token: verificationToken,
      expires,
    } = generateVerificationTokenWithExpiry();

    affiliate.verificationToken = verificationToken;
    affiliate.verificationExpires = expires;

    await affiliate.save();

    try {
      await sendVerificationEmail(
        affiliate.email,
        affiliate.affiliateName,
        verificationToken
      );
    } catch (emailError) {
      console.error(
        "[AFFILIATE_STEP1] Verification email failed (non-blocking):",
        emailError?.message || emailError
      );
    }


    // ✅ TOKEN (session token returned to app)
    const token = generateToken({
      _id: affiliate._id,
      email: affiliate.email,
      role: "Affiliate",
    });



    /*
    =====================================================
    RESPONSE
    =====================================================
    */

    const sessionUser =
      buildAffiliateSessionUser(affiliate);

    res.status(201).json({
      success: true,

      toastMessage:
        normalizedAction === "next"
          ? "Affiliate Step 1 completed"
          : "Affiliate registered",

      nextStep:
        affiliate.affiliateRole === "Library"
          ? 2
          : 3,
      nextRoute:
        affiliate.affiliateRole === "Library"
          ? "library-profile"
          : "final-profile",
      token,

      userId: affiliate._id.toString(),
      legacyUserId:
        affiliate.affiliateUserId,
      affiliateId:
        affiliate._id.toString(),

      user: sessionUser,
      category:
        affiliate.affiliateRole,
      onboarding: affiliate.onboarding,

      affiliate: sessionUser,
    });
  } catch (error) {
    console.error(
      "AFFILIATE STEP 1 ERROR:",
      error
    );

    res.status(500).json({
      success: false,
      toastMessage:
        "Server error during affiliate registration",
    });
  }
});

/*
=====================================================
 AFFILIATE FINAL PROFILE
(Remuneration + Company IDs)
=====================================================
*/
router.post(
  "/final-profile",
  authenticateToken,
  async (req, res) => {
  try {
    const {
      email,

      remunerationType,

      otherRemuneration,

      linkedCompanyIds,
    } = req.body;

    console.log(
      "[AFFILIATE_FINAL_PROFILE] Incoming body:",
      req.body
    );

    const affiliate =
      await findAffiliateFromRequest(req);

    if (!affiliate) {
      return res.status(404).json({
        success: false,
        toastMessage:
          "Affiliate not found",
      });
    }

    const normalizedRemunerationType =
      cleanString(remunerationType);
    const normalizedOtherRemuneration =
      cleanString(otherRemuneration);
    const normalizedCompanyIds =
      normalizeStringArray(linkedCompanyIds);

    if (!normalizedRemunerationType) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Remuneration type is required",
      });
    }

    if (
      !REMUNERATION_TYPES.includes(
        normalizedRemunerationType
      )
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Invalid remuneration type selected",
      });
    }

    if (
      normalizedRemunerationType === "Other" &&
      !normalizedOtherRemuneration
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Please describe the remuneration type",
      });
    }

    if (normalizedCompanyIds.length > 15) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Maximum 15 company IDs allowed",
      });
    }

    const invalidCompanyIds =
      normalizedCompanyIds.filter(
        (companyId) =>
          !mongoose.Types.ObjectId.isValid(
            companyId
          )
      );

    if (invalidCompanyIds.length > 0) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "One or more linked company IDs are invalid",
        invalidCompanyIds,
      });
    }

    /*
    =====================================================
    SAVE FINAL PROFILE
    =====================================================
    */

    affiliate.remunerationType =
      normalizedRemunerationType;

    affiliate.otherRemuneration =
      normalizedRemunerationType === "Other"
        ? normalizedOtherRemuneration
        : "";

    affiliate.linkedCompanyIds =
      normalizedCompanyIds;

    
    affiliate.onboarding.step1Completed =
      true;
    affiliate.onboarding.finalProfileCompleted =
      true;

    if (
      affiliate.affiliateRole !== "Library"
    ) {
      affiliate.onboarding.libraryProfileCompleted =
        true;
    }

    affiliate.onboarding
      .fullyCompleted =
      affiliate.onboarding
        .libraryProfileCompleted === true &&
      affiliate.onboarding
        .finalProfileCompleted === true;

    await affiliate.save();

    console.log(
      "[AFFILIATE_FINAL_PROFILE] Affiliate saved:",
      {
        affiliateId:
          affiliate._id.toString(),
        onboarding: affiliate.onboarding,
        linkedCompanyIds:
          affiliate.linkedCompanyIds,
      }
    );

    res.json({
      success: true,
      toastMessage:
        "Affiliate profile completed",
      userId: affiliate._id.toString(),
      user: buildAffiliateSessionUser(
        affiliate
      ),
      category:
        affiliate.affiliateRole,
      onboarding: affiliate.onboarding,
    });
  } catch (error) {
    console.error(
      "AFFILIATE FINAL PROFILE ERROR:",
      error
    );

    res.status(500).json({
      success: false,
      toastMessage:
        "Server error while saving affiliate profile",
    });
  }
}
);

/*
=====================================================
 LIBRARY PROFILE
=====================================================
*/
router.post(
  "/library-profile",
  authenticateToken,
  async (req, res) => {
  try {
    const {
      email,

      totalSeats,
      occupiedSeats,
      vacantSeats,

      bookingHours,

      supportedExams,

      libraryAddress,

      seatCost,

      seatCostType,

      minimumBookingDuration,

      minimumBookingType,
    } = req.body;

    console.log(
      "[AFFILIATE_LIBRARY_PROFILE] Incoming body:",
      req.body
    );

    const affiliate =
      await findAffiliateFromRequest(req);

    if (!affiliate) {
      return res.status(404).json({
        success: false,
        toastMessage:
          "Affiliate not found",
      });
    }

    if (
      affiliate.affiliateRole !== "Library"
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Only Library affiliates can save library details",
      });
    }

    const normalizedTotalSeats =
      normalizeInteger(totalSeats, 0);
    const normalizedOccupiedSeats =
      normalizeInteger(occupiedSeats, 0);
    const normalizedVacantSeats =
      normalizedTotalSeats -
      normalizedOccupiedSeats;
    const normalizedBookingHours =
      cleanString(bookingHours);
    const normalizedSupportedExams =
      normalizeStringArray(supportedExams);
    const normalizedLibraryAddress =
      cleanString(libraryAddress);
    const normalizedSeatCost =
      normalizeInteger(seatCost, 0);
    const normalizedSeatCostType =
      cleanString(seatCostType);
    const normalizedMinimumBookingDuration =
      normalizeInteger(
        minimumBookingDuration,
        0
      );
    const normalizedMinimumBookingType =
      cleanString(minimumBookingType);

    if (normalizedTotalSeats <= 0) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Total seats must be greater than 0",
      });
    }

    if (normalizedOccupiedSeats < 0) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Occupied seats cannot be negative",
      });
    }

    if (
      normalizedOccupiedSeats >
      normalizedTotalSeats
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Occupied seats cannot exceed total seats",
      });
    }

    if (!normalizedBookingHours) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Booking hours are required",
      });
    }

    if (!normalizedLibraryAddress) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Library address is required",
      });
    }

    if (
      !normalizedSeatCostType ||
      !SEAT_COST_TYPES.includes(
        normalizedSeatCostType
      )
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Select a valid seat cost type",
      });
    }

    if (
      normalizedMinimumBookingDuration <= 0
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Minimum booking duration must be greater than 0",
      });
    }

    if (
      !normalizedMinimumBookingType ||
      !MINIMUM_BOOKING_TYPES.includes(
        normalizedMinimumBookingType
      )
    ) {
      return res.status(400).json({
        success: false,
        toastMessage:
          "Select a valid minimum booking type",
      });
    }

    /*
    =====================================================
    SAVE LIBRARY DATA
    =====================================================
    */

    affiliate.libraryProfile = {
      totalSeats:
        normalizedTotalSeats,
      occupiedSeats:
        normalizedOccupiedSeats,
      vacantSeats:
        normalizedVacantSeats,
      bookingHours:
        normalizedBookingHours,
      supportedExams:
        normalizedSupportedExams,
      libraryAddress:
        normalizedLibraryAddress,
      seatCost:
        normalizedSeatCost,
      seatCostType:
        normalizedSeatCostType,
      minimumBookingDuration:
        normalizedMinimumBookingDuration,
      minimumBookingType:
        normalizedMinimumBookingType,
    };

    
    affiliate.onboarding.step1Completed =
      true;
    affiliate.onboarding.libraryProfileCompleted =
      true;
    affiliate.onboarding.fullyCompleted =
      affiliate.onboarding
        .finalProfileCompleted === true;

    await affiliate.save();

    console.log(
      "[AFFILIATE_LIBRARY_PROFILE] Affiliate saved:",
      {
        affiliateId:
          affiliate._id.toString(),
        libraryProfile:
          affiliate.libraryProfile,
        onboarding: affiliate.onboarding,
      }
    );

    res.json({
      success: true,
      toastMessage:
        "Library profile saved",
      userId: affiliate._id.toString(),
      user: buildAffiliateSessionUser(
        affiliate
      ),
      category:
        affiliate.affiliateRole,
      onboarding: affiliate.onboarding,
    });
  } catch (error) {
    console.error(
      "LIBRARY PROFILE ERROR:",
      error
    );

    res.status(500).json({
      success: false,
      toastMessage:
        "Server error while saving library profile",
    });
  }
}
);

module.exports = router;

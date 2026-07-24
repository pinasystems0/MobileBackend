const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../utils/auth");
const HotelsLodgingProfile = require("../models/HotelsLodgingProfile");
const { completeRegistration } = require("../services/registrationHelper");

/*
====================================================
 GET HOTELS & LODGING PROFILE
====================================================
*/
router.get("/profile", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const profile = await HotelsLodgingProfile.findOne({ userId });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Hotels & Lodging profile not found. Please complete your profile first.",
      });
    }

    return res.json({
      success: true,
      profile,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

/*
====================================================
 HOTELS & LODGING PROFILE (CREATE / UPDATE)
====================================================
*/
router.post("/profile", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const {
      // From Flutter
      companyName,
      propertyName,
      email,
      contactPerson,
      businessEmail,
      mobile,
      propertyAddress, // Flutter sends 'propertyAddress'
      website,
      gstNumber,
      propertyType,
      starRating,
      amenities, // Flutter sends 'amenities'
      numberOfRooms,
      checkInTime,
      checkOutTime,
      numberOfEmployees,
    } = req.body;

    // ==========================================
    // Validation
    // ==========================================
    if (!propertyName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "propertyName is required",
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "email is required",
      });
    }

    if (!mobile?.trim()) {
      return res.status(400).json({
        success: false,
        message: "mobile is required",
      });
    }

    if (!propertyAddress?.trim()) {
      return res.status(400).json({
        success: false,
        message: "propertyAddress is required",
      });
    }

    // ==========================================
    // Save directly with upsert (one profile per user)
    // ==========================================
    const result = await HotelsLodgingProfile.findOneAndUpdate(
      { userId },
      {
        userId,
        companyName: (companyName || "").trim(),
        propertyName: propertyName.trim(),
        email: email.trim().toLowerCase(),
        contactPerson: (contactPerson || "").trim(),
        businessEmail: (businessEmail || "").trim().toLowerCase(),
        mobile: mobile.trim(),
        address: (propertyAddress || "").trim(), // Map propertyAddress -> address
        website: (website || "").trim(),
        gstNumber: (gstNumber || "").trim(),
        propertyType: propertyType || "Hotel",
        starRating: starRating || null, // String (e.g. "3 Star", "Boutique")
        numberOfRooms: numberOfRooms ? Number(numberOfRooms) : null,
        checkInTime: (checkInTime || "").trim(),
        checkOutTime: (checkOutTime || "").trim(),
        services: Array.isArray(amenities) ? amenities : [], // Map amenities -> services
        numberOfEmployees: numberOfEmployees ? Number(numberOfEmployees) : null,
        onboarding: {
          completed: true,
          completedAt: new Date(),
        },
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    if (!result) {
      return res.status(500).json({
        success: false,
        message: "Failed to save Hotels & Lodging profile",
      });
    }

    // Complete registration: mark step3 done, assign balance
    const registrationResult = await completeRegistration(email);

    if (!registrationResult.success) {
      // Profile saved but registration not completed (e.g., email not verified)
      return res.json({
        success: true,
        profileSaved: true,
        registrationComplete: false,
        toastMessage: "Hotels & Lodging profile saved. " + registrationResult.toastMessage,
      });
    }

    return res.json({
      success: true,
      profileSaved: true,
      registrationComplete: true,
      toastMessage: "Hotels & Lodging profile saved successfully. Registration complete!",
      user: registrationResult.user,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

module.exports = router;


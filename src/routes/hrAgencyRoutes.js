const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../utils/auth");
const HrPlacementAgencyProfile = require("../models/HrPlacementAgencyProfile");

/*
====================================================
 HR AGENCY PROFILE
====================================================
*/
router.post("/profile", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const {
      companyName,
      email,
      mobile,
      numberOfEmployees,
      activities,
      industries,
      operations,
      countries,
      hiringTypes,
    } = req.body;

    // ==========================================
    // Validation (as requested)
    // ==========================================
    if (
      numberOfEmployees === undefined ||
      numberOfEmployees === null ||
      numberOfEmployees === ""
    ) {
      return res.status(400).json({
        success: false,
        message: "numberOfEmployees is required",
      });
    }

    if (!Array.isArray(activities) || activities.length === 0) {
      return res.status(400).json({
        success: false,
        message: "activities is required",
      });
    }

    if (!Array.isArray(industries) || industries.length === 0) {
      return res.status(400).json({
        success: false,
        message: "industries is required",
      });
    }

    if (!Array.isArray(operations) || operations.length === 0) {
      return res.status(400).json({
        success: false,
        message: "operations is required",
      });
    }

    const hasInternational = operations.includes("International");
    if (hasInternational) {
      if (!Array.isArray(countries) || countries.length === 0) {
        return res.status(400).json({
          success: false,
          message: "countries is required when operations contains International",
        });
      }
    }

    if (!Array.isArray(hiringTypes) || hiringTypes.length === 0) {
      return res.status(400).json({
        success: false,
        message: "hiringTypes is required",
      });
    }

    // ==========================================
    // Validation (as requested)
    // ==========================================
    if (!companyName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "companyName is required",
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "email is required",
      });
    }

    // ==========================================
    // Save directly with upsert (one profile per user)
    // ==========================================
    const result = await HrPlacementAgencyProfile.findOneAndUpdate(
      { userId },
      {
        userId,
        companyName: companyName.trim(),
        email: email.trim().toLowerCase(),
        mobile: mobile || "",
        numberOfEmployees: Number(numberOfEmployees),
        activities,
        industries,
        operations,
        countries: Array.isArray(countries) ? countries : [],
        hiringTypes,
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
        message: "Failed to save HR agency profile",
      });
    }

    return res.json({
      success: true,
      toastMessage: "HR Agency profile saved successfully",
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


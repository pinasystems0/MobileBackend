const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../utils/auth");
const TravelAgencyProfile = require("../models/TravelAgencyProfile");
const { completeRegistration } = require("../services/registrationHelper");

/*
====================================================
 TRAVEL AGENCY PROFILE
====================================================
*/
router.post("/profile", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const {
      companyName,
      email,
      // Basic Information
      agencyName,
      registrationNumber,
      contactPerson,
      businessEmail,
      mobile,
      officeAddress,
      website,
      gstNumber,
      // Business Information
      approvedByIata,
      modesOfTransport,
      hasTravelMgmtSoftware,
      softwareName,
      servicesOffered,
      operationsType,
      countriesCovered,
      numberOfEmployees,
    } = req.body;

    // ==========================================
    // Validation
    // ==========================================
    if (!agencyName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "agencyName is required",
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

    if (numberOfEmployees === undefined || numberOfEmployees === null || numberOfEmployees === "") {
      return res.status(400).json({
        success: false,
        message: "numberOfEmployees is required",
      });
    }

    if (!Array.isArray(servicesOffered) || servicesOffered.length === 0) {
      return res.status(400).json({
        success: false,
        message: "servicesOffered is required",
      });
    }

    if (!operationsType) {
      return res.status(400).json({
        success: false,
        message: "operationsType is required",
      });
    }

    // Convert operationsType -> operations array
    let operations = [];
    if (operationsType === "Both") {
      operations = ["Domestic", "International"];
    } else if (operationsType === "Domestic") {
      operations = ["Domestic"];
    } else if (operationsType === "International") {
      operations = ["International"];
    }

    const hasInternational = operations.includes("International");
    if (hasInternational) {
      if (!countriesCovered || (typeof countriesCovered === "string" && countriesCovered.trim() === "")) {
        return res.status(400).json({
          success: false,
          message: "countriesCovered is required when operations includes International",
        });
      }
    }

    // Parse countriesCovered (string) -> countries array
    let countries = [];
    if (countriesCovered && typeof countriesCovered === "string" && countriesCovered.trim() !== "") {
      countries = countriesCovered
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
    }

    // ==========================================
    // Save directly with upsert (one profile per user)
    // ==========================================
    const result = await TravelAgencyProfile.findOneAndUpdate(
      { userId },
      {
        userId,
        companyName: (companyName || "").trim(),
        email: email.trim().toLowerCase(),
        // Basic Information
        agencyName: agencyName.trim(),
        registrationNumber: (registrationNumber || "").trim(),
        contactPerson: (contactPerson || "").trim(),
        businessEmail: (businessEmail || "").trim().toLowerCase(),
        mobile: mobile.trim(),
        address: (officeAddress || "").trim(),
        website: (website || "").trim(),
        gstNumber: (gstNumber || "").trim(),
        // Business Information
        approvedByIata: approvedByIata === true || approvedByIata === false ? approvedByIata : null,
        modesOfTransport: Array.isArray(modesOfTransport) ? modesOfTransport : [],
        hasTravelMgmtSoftware: hasTravelMgmtSoftware === true || hasTravelMgmtSoftware === false ? hasTravelMgmtSoftware : null,
        softwareName: hasTravelMgmtSoftware === true ? (softwareName || "").trim() : "",
        services: Array.isArray(servicesOffered) ? servicesOffered : [],
        operations,
        countries,
        numberOfEmployees: Number(numberOfEmployees),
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
        message: "Failed to save travel agency profile",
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
        toastMessage: "Travel Agency profile saved. " + registrationResult.toastMessage,
      });
    }

    return res.json({
      success: true,
      profileSaved: true,
      registrationComplete: true,
      toastMessage: "Travel Agency profile saved successfully. Registration complete!",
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


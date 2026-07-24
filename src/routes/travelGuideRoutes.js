const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../utils/auth");
const User = require("../models/User");
const TravelGuideProfile = require("../models/TravelGuideProfile");

/*
====================================================
 CREATE / UPSERT TRAVEL GUIDE PROFILE
====================================================
*/
router.post("/profile", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    // Check user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const {
      fullName,
      email,
      mobileNumber,
      dateOfBirth,
      gender,
      guideType,
      guideLicenseNumber,
      yearsOfExperience,
      languagesKnown,
      preferredLanguageForGuiding,
      expertiseAreas,
      preferredLocations,
      transportationMode,
      availability,
      aboutYourself,
      emergencyContactName,
      emergencyContactNumber,
    } = req.body;

    // Validation
    if (!fullName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "fullName is required",
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "email is required",
      });
    }

    if (!mobileNumber?.trim()) {
      return res.status(400).json({
        success: false,
        message: "mobileNumber is required",
      });
    }

    // Find or create profile
    let profile = await TravelGuideProfile.findOne({ userId });

    if (!profile) {
      profile = new TravelGuideProfile({ userId });
    }

    // Update fields
    profile.fullName = fullName.trim();
    profile.email = email.trim().toLowerCase();
    profile.mobileNumber = mobileNumber.trim();
    profile.dateOfBirth = dateOfBirth || null;
    profile.gender = gender || null;
    profile.guideType = guideType || null;
    profile.guideLicenseNumber = (guideLicenseNumber || "").trim();
    profile.yearsOfExperience = yearsOfExperience ? Number(yearsOfExperience) : null;
    profile.languagesKnown = Array.isArray(languagesKnown) ? languagesKnown : [];
    profile.preferredLanguageForGuiding = (preferredLanguageForGuiding || "").trim() || null;
    profile.expertiseAreas = Array.isArray(expertiseAreas) ? expertiseAreas : [];
    profile.preferredLocations = Array.isArray(preferredLocations) ? preferredLocations : [];
    profile.transportationMode = transportationMode || null;
    profile.availability = availability || null;
    profile.aboutYourself = (aboutYourself || "").trim();
    profile.emergencyContactName = (emergencyContactName || "").trim() || null;
    profile.emergencyContactNumber = emergencyContactNumber || null;

    await profile.save();

    return res.json({
      success: true,
      message: "Travel guide profile saved successfully",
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
 GET TRAVEL GUIDE PROFILE
====================================================
*/
router.get("/profile/:userId", authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;

    const profile = await TravelGuideProfile.findOne({ userId });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Travel guide profile not found",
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
 UPDATE TRAVEL GUIDE PROFILE
====================================================
*/
router.put("/profile/:userId", authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;

    // Check user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const {
      fullName,
      email,
      mobileNumber,
      dateOfBirth,
      gender,
      guideType,
      guideLicenseNumber,
      yearsOfExperience,
      languagesKnown,
      preferredLanguageForGuiding,
      expertiseAreas,
      preferredLocations,
      transportationMode,
      availability,
      aboutYourself,
      emergencyContactName,
      emergencyContactNumber,
    } = req.body;

    // Validation
    if (!fullName?.trim()) {
      return res.status(400).json({
        success: false,
        message: "fullName is required",
      });
    }

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "email is required",
      });
    }

    if (!mobileNumber?.trim()) {
      return res.status(400).json({
        success: false,
        message: "mobileNumber is required",
      });
    }

    // Find existing profile
    const profile = await TravelGuideProfile.findOne({ userId });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Travel guide profile not found",
      });
    }

    // Update fields
    profile.fullName = fullName.trim();
    profile.email = email.trim().toLowerCase();
    profile.mobileNumber = mobileNumber.trim();
    profile.dateOfBirth = dateOfBirth || null;
    profile.gender = gender || null;
    profile.guideType = guideType || null;
    profile.guideLicenseNumber = (guideLicenseNumber || "").trim();
    profile.yearsOfExperience = yearsOfExperience ? Number(yearsOfExperience) : null;
    profile.languagesKnown = Array.isArray(languagesKnown) ? languagesKnown : [];
    profile.preferredLanguageForGuiding = (preferredLanguageForGuiding || "").trim() || null;
    profile.expertiseAreas = Array.isArray(expertiseAreas) ? expertiseAreas : [];
    profile.preferredLocations = Array.isArray(preferredLocations) ? preferredLocations : [];
    profile.transportationMode = transportationMode || null;
    profile.availability = availability || null;
    profile.aboutYourself = (aboutYourself || "").trim();
    profile.emergencyContactName = (emergencyContactName || "").trim() || null;
    profile.emergencyContactNumber = emergencyContactNumber || null;

    await profile.save();

    return res.json({
      success: true,
      message: "Travel guide profile updated successfully",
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

module.exports = router;


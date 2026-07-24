const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../utils/auth");
const User = require("../models/User");
const TouristProfile = require("../models/TouristProfile");

/*
====================================================
 CREATE TOURIST PROFILE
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
      travelType,
      nationality,
      numberOfMembers,
      preferredLanguage,
      preferredDestination,
      purposeOfVisit,
      preferredTransport,
      preferredAccommodation,
      travelStartDate,
      travelEndDate,
      emergencyContactName,
      emergencyContactNumber,
      specialRequirements,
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
    let profile = await TouristProfile.findOne({ userId });

    if (!profile) {
      profile = new TouristProfile({ userId });
    }

    // Update fields
    profile.fullName = fullName.trim();
    profile.email = email.trim().toLowerCase();
    profile.mobileNumber = mobileNumber.trim();
    profile.dateOfBirth = dateOfBirth || null;
    profile.gender = gender || null;
    profile.travelType = travelType || null;
    profile.nationality = nationality || null;
    profile.numberOfMembers = numberOfMembers ? Number(numberOfMembers) : null;
    profile.preferredLanguage = (preferredLanguage || "").trim();
    profile.preferredDestination = (preferredDestination || "").trim();
    profile.purposeOfVisit = (purposeOfVisit || "").trim();
    profile.preferredTransport = (preferredTransport || "").trim();
    profile.preferredAccommodation = (preferredAccommodation || "").trim();
    profile.travelStartDate = travelStartDate || null;
    profile.travelEndDate = travelEndDate || null;
    profile.emergencyContactName = (emergencyContactName || "").trim();
    profile.emergencyContactNumber = emergencyContactNumber || null;
    profile.specialRequirements = (specialRequirements || "").trim();

    await profile.save();

    return res.json({
      success: true,
      message: "Tourist profile saved successfully",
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
 GET TOURIST PROFILE
====================================================
*/
router.get("/profile/:userId", authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;

    const profile = await TouristProfile.findOne({ userId });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Tourist profile not found",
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
 UPDATE TOURIST PROFILE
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
      travelType,
      nationality,
      numberOfMembers,
      preferredLanguage,
      preferredDestination,
      purposeOfVisit,
      preferredTransport,
      preferredAccommodation,
      travelStartDate,
      travelEndDate,
      emergencyContactName,
      emergencyContactNumber,
      specialRequirements,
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
    const profile = await TouristProfile.findOne({ userId });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Tourist profile not found",
      });
    }

    // Update fields
    profile.fullName = fullName.trim();
    profile.email = email.trim().toLowerCase();
    profile.mobileNumber = mobileNumber.trim();
    profile.dateOfBirth = dateOfBirth || null;
    profile.gender = gender || null;
    profile.travelType = travelType || null;
    profile.nationality = nationality || null;
    profile.numberOfMembers = numberOfMembers ? Number(numberOfMembers) : null;
    profile.preferredLanguage = (preferredLanguage || "").trim();
    profile.preferredDestination = (preferredDestination || "").trim();
    profile.purposeOfVisit = (purposeOfVisit || "").trim();
    profile.preferredTransport = (preferredTransport || "").trim();
    profile.preferredAccommodation = (preferredAccommodation || "").trim();
    profile.travelStartDate = travelStartDate || null;
    profile.travelEndDate = travelEndDate || null;
    profile.emergencyContactName = (emergencyContactName || "").trim();
    profile.emergencyContactNumber = emergencyContactNumber || null;
    profile.specialRequirements = (specialRequirements || "").trim();

    await profile.save();

    return res.json({
      success: true,
      message: "Tourist profile updated successfully",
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


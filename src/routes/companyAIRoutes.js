const express = require("express");
const router = express.Router();

const User = require("../models/User");
const CompanyAIProfile = require("../models/CompanyAIProfile");

const { authenticateToken } = require("../utils/auth");

/*
====================================================
 STEP 4 - COMPANY AI PREFERENCES
====================================================
*/
router.post(
  "/profile",
  authenticateToken,
  async (req, res) => {
    try {
      const userId = req.userId;

      const {
        usingGenerativeAI,
        aiModelsUsed,
        aiUsageReason,
        aiHelpExpectation,
      } = req.body;

      // 🔥 CHECK USER
      const user = await User.findById(userId);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      // 🔥 ALLOWED COMPANY-TYPE USERS
      const allowedCategories = [
        "Educational Institute",
        "HR Placement Agency",
        "Travel Agency",
        "Hotels & Lodging",
      ];

      if (!allowedCategories.includes(user.category)) {
        return res.status(400).json({
          success: false,
          message:
            `Only ${allowedCategories.join(", ")} users allowed`,
        });
      }

      // 🔥 FIND EXISTING AI PROFILE
      let profile =
        await CompanyAIProfile.findOne({
          userId,
        });

      // 🔥 CREATE NEW
      if (!profile) {
        profile = new CompanyAIProfile({
          userId,
        });
      }

      // 🔥 SAVE AI DATA
      profile.usingGenerativeAI =
        usingGenerativeAI || false;

      profile.aiModelsUsed =
        aiModelsUsed || [];

      profile.aiUsageReason =
        aiUsageReason || "";

      profile.aiHelpExpectation =
        aiHelpExpectation || "";

      profile.category = user.category;

      // 🔥 MARK COMPLETE
      profile.onboarding = {
        completed: true,
      };

      await profile.save();

      // 🔥 COMPLETE STEP 4
      await User.findByIdAndUpdate(userId, {
        "registration.completedStep4": true,
      });

      res.json({
        success: true,
        message:
          "AI preferences saved successfully",
      });

    } catch (err) {
      console.error(err);

      res.status(500).json({
        success: false,
        message: "Server error",
      });
    }
  }
);

module.exports = router;
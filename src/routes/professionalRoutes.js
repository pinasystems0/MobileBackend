const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../utils/auth");

const User = require("../models/User");
const Professional = require("../models/ProfessionalProfile");

// ✅ STEP 2: ADD THIS IMPORT
const ProfessionalMaster = require("../models/ProfessionalMaster");

// ❌ STEP 1: PROFESSION MAP DELETED (removed the hardcoded professionMap)

// ================= STEP 3: UPDATED POST /details =================
router.post("/details", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const {
      profession,
      educationLevel,
      educationDegree,
      experience,
      industry,
      role,
      careerTarget 
    } = req.body;

    // VALIDATION
    if (
      !profession ||
      !educationLevel ||
      !educationDegree ||
      !experience ||
      !industry ||
      !role
    ) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    // ✅ NEW CODE: Fetch profession from database instead of map
    const professionData = await ProfessionalMaster.findOne({
      profession_name: profession,
      status: "Active"
    });

    if (!professionData) {
      return res.status(400).json({
        success: false,
        message: "Invalid profession",
      });
    }

    const profession_id = professionData.profession_master_id;

    let profile = await Professional.findOne({ userId });

    if (!profile) {
      profile = new Professional({
        userId,
        // ✅ STEP 4: NEW (SAFE + CORRECT)
        profession_id: professionData.profession_master_id,
        profession: professionData.profession_name,
        educationLevel,
        educationDegree,
        experience,
        industry,
        employeeRole: role,
        careerTarget: careerTarget,
        useGenerativeAI: []
      });
    } else {
      // ✅ STEP 4: NEW (SAFE + CORRECT)
      profile.profession_id = professionData.profession_master_id;
      profile.profession = professionData.profession_name;
      profile.educationLevel = educationLevel;
      profile.educationDegree = educationDegree;
      profile.experience = experience;
      profile.industry = industry;
      profile.employeeRole = role;
      profile.careerTarget = careerTarget; // ✅ ADD THIS
    }

    await profile.save();

    await User.findByIdAndUpdate(userId, {
      registrationStep: 3,
    });

    res.json({
      success: true,
      message: "Professional details saved",
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

// ================= GET PROFESSIONS API (ADD THIS IF NOT EXISTS) =================
router.get("/professions", async (req, res) => {
  try {
    const professions = await ProfessionalMaster.find(
      { status: "Active" },
      { profession_master_id: 1, profession_name: 1, _id: 0 }
    ).sort({ profession_name: 1 });

    res.json({
      success: true,
      data: professions
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Error fetching professions"
    });
  }
});

// ================= STEP 4: AI PREFERENCES (unchanged) =================
router.post("/ai-preferences", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;
    const { aiTools } = req.body;

    const toolsArray = (aiTools || []).map(tool => ({
      model: tool,
    }));

    const profile = await Professional.findOneAndUpdate(
      { userId },
      {
        useGenerativeAI: toolsArray,
        registrationCompleted: true,
      },
      { new: true }
    );

    await User.findByIdAndUpdate(userId, {
      registrationStep: 5,
      isProfileComplete: true,
    });

    res.json({
      success: true,
      message: "Professional onboarding complete",
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

module.exports = router;
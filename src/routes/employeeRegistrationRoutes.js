const express = require('express');
const router = express.Router();

const { authenticateToken } = require('../utils/auth');
const User = require('../models/User');
const EmployeeProfile = require('../models/EmployeeProfile');

/*
=====================================================
 STEP 3 : EMPLOYEE EDUCATION DETAILS
=====================================================
*/
router.post('/education-details', authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    // 1️⃣ Check user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // 2️⃣ Check category
    if (user.category?.toLowerCase() !== 'employee') {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Employee category required.',
      });
    }

    const {
      educationLevel,
      educationDegree,
      otherDegree,
      experience,
      industry,
      otherIndustry,
      employeeRole,
      otherRole,
      careerTarget 
    } = req.body;

    // 3️⃣ Validation
    if (
      !educationLevel ||
      !educationDegree ||
      !experience ||
      !industry ||
      !employeeRole
    ) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required',
      });
    }

    if (educationDegree === 'Other' && !otherDegree) {
      return res.status(400).json({
        success: false,
        message: 'Other degree is required',
      });
    }

    if (industry === 'Other' && !otherIndustry) {
      return res.status(400).json({
        success: false,
        message: 'Other industry is required',
      });
    }

    if (employeeRole === 'Other' && !otherRole) {
      return res.status(400).json({
        success: false,
        message: 'Other role is required',
      });
    }

    // 4️⃣ Find or create profile
    let employeeProfile = await EmployeeProfile.findOne({ userId });
    if (!employeeProfile) {
      employeeProfile = new EmployeeProfile({ userId });
    }

    // 5️⃣ Save education / role / industry details
    employeeProfile.educationLevel = educationLevel;
    employeeProfile.educationDegree = educationDegree;
    employeeProfile.otherDegree =
      educationDegree === 'Other' ? otherDegree : null;

    employeeProfile.experience = experience;

    employeeProfile.industry = industry;
    employeeProfile.otherIndustry =
      industry === 'Other' ? otherIndustry : null;

    employeeProfile.employeeRole = employeeRole;
    employeeProfile.otherRole =
      employeeRole === 'Other' ? otherRole : null;

      employeeProfile.careerTarget = careerTarget || null;



    await employeeProfile.save();

    // 6️⃣ Update user progress
    user.registrationStep = 3;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Education details saved successfully',
      employeeProfile,
    });
  } catch (error) {
    console.error('❌ Education details error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
});

/*
=====================================================
 STEP 4 : EMPLOYEE WORK / AI DETAILS
=====================================================
*/
router.post('/work-details', authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const {
      dayToDayTasks,
  useGenerativeAI,
  aiTools,
  otherAiTool,
  howCanWeHelp,
      
    } = req.body;

    // 1️⃣ Validation
    if (
      typeof useGenerativeAI !== "boolean" ||
      !howCanWeHelp
    ) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required',
      });
    }

    if (dayToDayTasks.length > 1000 || howCanWeHelp.length > 1000) {
      return res.status(400).json({
        success: false,
        message: 'Text fields exceed maximum length',
      });
    }

    if (
      useGenerativeAI &&
      aiTools?.includes('Other') &&
      !otherAiTool
    ) {
      return res.status(400).json({
        success: false,
        message: 'Other AI tool is required',
      });
    }

    // 2️⃣ Find employee profile
    const employeeProfile = await EmployeeProfile.findOne({ userId });
    if (!employeeProfile) {
      return res.status(404).json({
        success: false,
        message:
          'Employee profile not found. Complete education details first.',
      });
    }

    // 3️⃣ Save work / AI details
    employeeProfile.dayToDayTasks = dayToDayTasks;
employeeProfile.useGenerativeAI = useGenerativeAI;
employeeProfile.aiTools = useGenerativeAI ? aiTools || [] : [];
employeeProfile.otherAiTool =
  useGenerativeAI && aiTools?.includes('Other')
    ? otherAiTool
    : null;

employeeProfile.howCanWeHelp = howCanWeHelp;
    employeeProfile.registrationCompleted = true;

    await employeeProfile.save();

    // 4️⃣ Update user
    const user = await User.findById(userId);
    user.registrationStep = 5;
    user.isProfileComplete = true;
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Registration completed successfully',
      employeeProfile,
    });
  } catch (error) {
    console.error('❌ Work details error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
});

module.exports = router;

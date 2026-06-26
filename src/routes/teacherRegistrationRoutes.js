// backend/src/routes/teacherRegistrationRoutes.js
// Complete Teacher Registration Routes - All Steps (Enhanced with Debug Logs)

const express = require("express");
const router = express.Router();
const User = require("../models/User");
const TeacherStep2Profile = require("../models/teacher_step2_profile");
const TeacherStep3Levels = require("../models/teacher_step3_levels");
const TeacherStep4Subjects = require("../models/teacher_step4_subjects");
const { authenticateToken } = require("../utils/auth");

/*
=====================================================
 STEP 2 : TEACHER PROFILE (Languages, Location, etc)
=====================================================
*/
router.post("/step2/profile", authenticateToken, async (req, res) => {
  console.log('\n🔵 ========== STEP 2 PROFILE REQUEST ==========');
  console.log('📦 Raw Body:', JSON.stringify(req.body, null, 2));
  console.log('👤 User ID from Token:', req.userId);
  console.log('🔑 Auth Header Present:', !!req.headers.authorization);
  
  try {
    const {
      email,
      teacherTypes = [],
      teachingMode = [],
      languages = [],
      location = {},
      institutions = [],
      boards = [],
      stateBoard = null
    } = req.body;

    console.log('📥 Extracted Data:', {
      email,
      teacherTypes: teacherTypes,
      teachingMode: teachingMode,
      languages: languages,
      locationState: location?.state,
      institutions: institutions,
      boards: boards,
      stateBoard: stateBoard
    });

    // ✅ VALIDATION
    if (!email || typeof email !== 'string') {
      console.log('❌ Validation Failed: Email missing or invalid type');
      return res.status(400).json({
        success: false,
        message: "Email is required and must be a string"
      });
    }

    // Clean and validate arrays
    const cleanTeacherTypes = Array.isArray(teacherTypes) 
      ? teacherTypes.filter(item => item && typeof item === 'string')
      : [];
    
    const cleanTeachingMode = Array.isArray(teachingMode)
      ? teachingMode.filter(item => item && typeof item === 'string')
      : [];
    
    const cleanLanguages = Array.isArray(languages)
      ? languages.filter(item => item && typeof item === 'string')
      : [];
    
    const cleanInstitutions = Array.isArray(institutions)
      ? institutions.filter(item => item && typeof item === 'string')
      : [];
    
    const cleanBoards = Array.isArray(boards)
      ? boards.filter(item => item && typeof item === 'string')
      : [];

    console.log('🧹 Cleaned Arrays:', {
      teacherTypes: cleanTeacherTypes,
      teachingMode: cleanTeachingMode,
      languages: cleanLanguages,
      institutions: cleanInstitutions,
      boards: cleanBoards
    });

    console.log('✅ Validation Passed');
    console.log('🔍 Searching for user with email:', email);

    // Find user
    const user = await User.findOne({ email: email.toLowerCase() });
    
    if (!user) {
      console.log('❌ User NOT FOUND in database');
      return res.status(404).json({ 
        success: false, 
        message: "User not found" 
      });
    }

    console.log('✅ User Found:', {
      userId: user._id,
      userName: user.name,
      userEmail: user.email
    });

    console.log('🔍 Checking for existing teacher profile...');

    // Check if profile exists
    let teacherProfile = await TeacherStep2Profile.findOne({ 
      userId: user._id 
    });

    if (teacherProfile) {
      console.log('📝 UPDATING Existing Profile:', teacherProfile._id);
      
      // Update existing profile ONE FIELD AT A TIME
      teacherProfile.teacherTypes = cleanTeacherTypes;
      teacherProfile.teachingMode = cleanTeachingMode;
      teacherProfile.languages = cleanLanguages;
      teacherProfile.institutions = cleanInstitutions;
      teacherProfile.boards = cleanBoards;
      
      // Update location
      teacherProfile.location = {
        state: location?.state || teacherProfile.location?.state || "",
        city: location?.city || teacherProfile.location?.city || "",
        pincode: location?.pincode || teacherProfile.location?.pincode || ""
      };
      
      teacherProfile.stateBoard = stateBoard !== undefined && stateBoard !== null 
        ? String(stateBoard) 
        : teacherProfile.stateBoard || "";
      
      teacherProfile.stepCompleted = true;
      teacherProfile.isSkipped = false;
      teacherProfile.lastUpdatedBy = "user";
      
    } else {
      console.log('✨ CREATING New Profile');
      
      // Create new profile with clean arrays
      teacherProfile = new TeacherStep2Profile({
        userId: user._id,
        email: email.toLowerCase(),
        teacherTypes: cleanTeacherTypes,
        teachingMode: cleanTeachingMode,
        languages: cleanLanguages,
        location: {
          state: location?.state || "",
          city: location?.city || "",
          pincode: location?.pincode || ""
        },
        institutions: cleanInstitutions,
        boards: cleanBoards,
        stateBoard: stateBoard !== undefined && stateBoard !== null 
          ? String(stateBoard) 
          : "",
        stepCompleted: true,
        isSkipped: false,
        status: "active"
      });
    }

    console.log('💾 Saving profile to database...');
    console.log("🧪 FINAL PROFILE BEFORE SAVE:", {
      teacherTypesLength: teacherProfile.teacherTypes.length,
      teachingModeLength: teacherProfile.teachingMode.length,
      languagesLength: teacherProfile.languages.length,
      institutionsLength: teacherProfile.institutions.length,
      boardsLength: teacherProfile.boards.length,
      location: teacherProfile.location,
      stateBoard: teacherProfile.stateBoard
    });
    
    // Save the profile to database
    await teacherProfile.save();
    console.log('✅ Profile Saved Successfully!');

    console.log('📄 Profile ID:', teacherProfile._id);
    console.log('📤 Sending success response to client');

    res.status(200).json({
      success: true,
      message: "Teacher profile saved successfully",
      data: {
        stepCompleted: teacherProfile.stepCompleted,
        profileId: teacherProfile._id,
        profileCompletion: teacherProfile.profileCompletion || 0
      }
    });

    console.log('🎉 Step 2 Completed Successfully\n');

  } catch (error) {
    console.error('\n❌ ========== STEP 2 ERROR ==========');
    console.error('Error Type:', error.name);
    console.error('Error Message:', error.message);
    console.error('Error Code:', error.code);
    console.error('Stack Trace:', error.stack);
    console.error('========================================\n');
    
    res.status(500).json({ 
      success: false, 
      message: "Server error", 
      error: error.message,
      errorCode: error.code
    });
  }
});

/*
=====================================================
 STEP 2 : SKIP
=====================================================
*/
router.post("/step2/skip", authenticateToken, async (req, res) => {
  console.log('⏭️  Step 2 Skip Request');
  
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ 
        success: false, 
        message: "Email is required" 
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: "User not found" 
      });
    }

    let teacherProfile = await TeacherStep2Profile.findOne({ 
      userId: user._id 
    });

    if (teacherProfile) {
      teacherProfile.isSkipped = true;
      teacherProfile.stepCompleted = false;
    } else {
      teacherProfile = new TeacherStep2Profile({
        userId: user._id,
        email: email.toLowerCase(),
        teacherTypes: [],
        teachingMode: [],
        languages: [],
        location: { state: "", city: "", pincode: "" },
        institutions: [],
        boards: [],
        stateBoard: "",
        stepCompleted: false,
        isSkipped: true,
        status: "active"
      });
    }

    await teacherProfile.save();

    console.log('✅ Step 2 Skipped');

    res.status(200).json({
      success: true,
      message: "Step 2 skipped successfully",
      data: { isSkipped: true }
    });

  } catch (error) {
    console.error("Step 2 Skip Error:", error);
    res.status(500).json({ 
      success: false, 
      message: "Server error", 
      error: error.message 
    });
  }
});

/*
=====================================================
 STEP 3 : TEACHING LEVELS (UPDATED VERSION)
=====================================================
*/
router.post("/step3/levels", authenticateToken, async (req, res) => {
  console.log('\n🔵 ========== STEP 3 LEVELS REQUEST ==========');
  console.log('📦 Raw Body:', JSON.stringify(req.body, null, 2));
  
  try {
    const { 
      email, 
      educationLevels = [], 
      classes = [], 
      otherLevelDetail = "" 
    } = req.body;

    console.log('📥 Step 3 Data:', {
      email,
      educationLevels,
      classesCount: classes?.length,
      otherLevelDetail
    });

    // ✅ VALIDATION
    if (!email) {
      console.log('❌ Validation Failed: Email missing');
      return res.status(400).json({ 
        success: false, 
        message: "Email is required" 
      });
    }

    if (!Array.isArray(educationLevels) || educationLevels.length === 0) {
      console.log('❌ Validation Failed: educationLevels is not array or empty');
      return res.status(400).json({ 
        success: false, 
        message: "At least one education level is required" 
      });
    }

    if (!Array.isArray(classes) || classes.length === 0) {
      console.log('❌ Validation Failed: classes is not array or empty');
      return res.status(400).json({ 
        success: false, 
        message: "At least one class is required" 
      });
    }

    console.log('🔍 Searching for user with email:', email);

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      console.log('❌ User not found for email:', email);
      return res.status(404).json({ 
        success: false, 
        message: "User not found" 
      });
    }

    console.log('✅ User Found:', user._id);

    // Clean arrays
    const cleanEducationLevels = Array.isArray(educationLevels) 
      ? educationLevels.filter(level => level && typeof level === 'string')
      : [];
    
    const cleanClasses = Array.isArray(classes)
      ? classes.filter(cls => cls && typeof cls === 'string')
      : [];

    console.log('🧹 Cleaned Data:', {
      educationLevels: cleanEducationLevels,
      classes: cleanClasses,
      otherLevelDetail
    });

    let teacherLevels = await TeacherStep3Levels.findOne({ 
      userId: user._id 
    });

    if (teacherLevels) {
      console.log('📝 UPDATING Existing Levels:', teacherLevels._id);
      
      // Update existing levels
      teacherLevels.educationLevels = cleanEducationLevels;
      teacherLevels.classes = cleanClasses;
      teacherLevels.otherLevelDetail = otherLevelDetail || "";
      teacherLevels.stepCompleted = true;
      teacherLevels.isSkipped = false;
      teacherLevels.lastUpdatedBy = "user";
      
    } else {
      console.log('✨ CREATING New Levels');
      
      // Create new levels
      teacherLevels = new TeacherStep3Levels({
        userId: user._id,
        email: email.toLowerCase(),
        educationLevels: cleanEducationLevels,
        classes: cleanClasses,
        otherLevelDetail: otherLevelDetail || "",
        stepCompleted: true,
        isSkipped: false,
        status: "active"
      });
    }

    console.log('💾 Saving levels to database...');
    console.log("🧪 FINAL DATA BEFORE SAVE:", {
      educationLevels: teacherLevels.educationLevels,
      classes: teacherLevels.classes,
      otherLevelDetail: teacherLevels.otherLevelDetail
    });
    
    await teacherLevels.save();

    console.log('✅ Step 3 Levels Saved:', teacherLevels._id);
    console.log('📊 Profile Completion:', teacherLevels.profileCompletion);
    console.log('🎉 Step 3 Completed Successfully\n');

    res.status(200).json({
      success: true,
      message: "Teaching levels saved successfully",
      data: {
        stepCompleted: teacherLevels.stepCompleted,
        levelsId: teacherLevels._id,
        profileCompletion: teacherLevels.profileCompletion
      }
    });

  } catch (error) {
    console.error("\n❌ ========== STEP 3 ERROR ==========");
    console.error('Error Type:', error.name);
    console.error('Error Message:', error.message);
    console.error('Error Stack:', error.stack);
    console.error('========================================\n');
    
    res.status(500).json({ 
      success: false, 
      message: "Server error", 
      error: error.message 
    });
  }
});

/*
=====================================================
 STEP 3 : SKIP (UPDATED VERSION)
=====================================================
*/
router.post("/step3/skip", authenticateToken, async (req, res) => {
  console.log('\n⏭️  ========== STEP 3 SKIP REQUEST ==========');
  console.log('📦 Raw Body:', JSON.stringify(req.body, null, 2));
  
  try {
    const { email } = req.body;

    if (!email) {
      console.log('❌ Validation Failed: Email missing');
      return res.status(400).json({ 
        success: false, 
        message: "Email is required" 
      });
    }

    console.log('🔍 Searching for user with email:', email);

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      console.log('❌ User not found for email:', email);
      return res.status(404).json({ 
        success: false, 
        message: "User not found" 
      });
    }

    console.log('✅ User Found:', user._id);

    let teacherLevels = await TeacherStep3Levels.findOne({ 
      userId: user._id 
    });

    if (teacherLevels) {
      console.log('📝 UPDATING Existing Levels to Skipped');
      teacherLevels.isSkipped = true;
      teacherLevels.stepCompleted = false;
      teacherLevels.lastUpdatedBy = "user";
    } else {
      console.log('✨ CREATING New Skipped Levels');
      teacherLevels = new TeacherStep3Levels({
        userId: user._id,
        email: email.toLowerCase(),
        educationLevels: [],
        classes: [],
        otherLevelDetail: "",
        stepCompleted: false,
        isSkipped: true,
        status: "active"
      });
    }

    await teacherLevels.save();

    console.log('✅ Step 3 Skipped Successfully');
    console.log('📄 Levels ID:', teacherLevels._id);
    console.log('========================================\n');

    res.status(200).json({
      success: true,
      message: "Step 3 skipped successfully",
      data: { 
        isSkipped: true,
        stepCompleted: teacherLevels.stepCompleted,
        levelsId: teacherLevels._id
      }
    });

  } catch (error) {
    console.error("\n❌ ========== STEP 3 SKIP ERROR ==========");
    console.error('Error:', error);
    console.error('========================================\n');
    
    res.status(500).json({ 
      success: false, 
      message: "Server error", 
      error: error.message 
    });
  }
});

/*
=====================================================
 STEP 4 : SUBJECTS
=====================================================
*/
router.post("/step4/subjects", authenticateToken, async (req, res) => {
  console.log('\n🔵 ========== STEP 4 SUBJECTS REQUEST ==========');
  
  try {
    const { email, subjects } = req.body;

    console.log('📥 Step 4 Data:', {
      email,
      subjectsCount: subjects?.length,
      subjects: subjects
    });

    if (!email || !subjects) {
      return res.status(400).json({ 
        success: false, 
        message: "Email and subjects are required" 
      });
    }

    if (!Array.isArray(subjects) || subjects.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: "At least one subject is required" 
      });
    }

    if (subjects.length > 20) {
      return res.status(400).json({ 
        success: false, 
        message: "Maximum 20 subjects allowed" 
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      console.log('❌ User not found');
      return res.status(404).json({ 
        success: false, 
        message: "User not found" 
      });
    }

    console.log('✅ User Found:', user._id);

    // Capitalize & remove duplicates
    const formattedSubjects = subjects.map(subject => {
      return subject
        .trim()
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
    });

    const uniqueSubjects = [...new Set(formattedSubjects)];
    console.log('📚 Formatted Subjects:', uniqueSubjects);

    let teacherProfile = await TeacherStep4Subjects.findOne({ 
      userId: user._id 
    });

    if (teacherProfile) {
      console.log('📝 Updating existing subjects');
      teacherProfile.subjects = uniqueSubjects;
      teacherProfile.totalSubjects = uniqueSubjects.length;
      teacherProfile.stepCompleted = true;
      teacherProfile.completedAt = new Date();
      teacherProfile.isSkipped = false;
      teacherProfile.registrationCompleted = true;
      
      if (!teacherProfile.registrationCompletedAt) {
        teacherProfile.registrationCompletedAt = new Date();
      }
    } else {
      console.log('✨ Creating new subjects profile');
      teacherProfile = new TeacherStep4Subjects({
        userId: user._id,
        email: email.toLowerCase(),
        subjects: uniqueSubjects,
        totalSubjects: uniqueSubjects.length,
        stepCompleted: true,
        completedAt: new Date(),
        registrationCompleted: true,
        registrationCompletedAt: new Date(),
        isSkipped: false,
        status: "active"
      });
    }

    await teacherProfile.save();

    console.log('✅ Step 4 Subjects Saved:', teacherProfile._id);
    console.log('🎉 Step 4 Completed - Registration Complete!\n');

    res.status(200).json({
      success: true,
      message: "Subjects saved successfully",
      data: {
        totalSubjects: teacherProfile.totalSubjects,
        subjects: teacherProfile.subjects,
        stepCompleted: teacherProfile.stepCompleted,
        registrationCompleted: teacherProfile.registrationCompleted
      }
    });

  } catch (error) {
    console.error("❌ Step 4 Error:", error);
    res.status(500).json({ 
      success: false, 
      message: "Server error", 
      error: error.message 
    });
  }
});

/*
=====================================================
 STEP 4 : SKIP
=====================================================
*/
router.post("/step4/skip", authenticateToken, async (req, res) => {
  console.log('⏭️  Step 4 Skip Request');
  
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ 
        success: false, 
        message: "Email is required" 
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      return res.status(404).json({ 
        success: false, 
        message: "User not found" 
      });
    }

    let teacherProfile = await TeacherStep4Subjects.findOne({ 
      userId: user._id 
    });

    if (teacherProfile) {
      teacherProfile.isSkipped = true;
      teacherProfile.stepCompleted = false;
      teacherProfile.registrationCompleted = true;
      teacherProfile.registrationCompletedAt = new Date();
    } else {
      teacherProfile = new TeacherStep4Subjects({
        userId: user._id,
        email: email.toLowerCase(),
        subjects: [],
        totalSubjects: 0,
        stepCompleted: false,
        isSkipped: true,
        registrationCompleted: true,
        registrationCompletedAt: new Date(),
        status: "active"
      });
    }

    await teacherProfile.save();

    console.log('✅ Step 4 Skipped - Registration Marked Complete');

    res.status(200).json({
      success: true,
      message: "Step skipped successfully",
      data: {
        isSkipped: true,
        registrationCompleted: true
      }
    });

  } catch (error) {
    console.error("Step 4 Skip Error:", error);
    res.status(500).json({ 
      success: false, 
      message: "Server error", 
      error: error.message 
    });
  }
});

module.exports = router;
const express = require("express");
const router = express.Router();

const User = require("../models/User");
const StudentProfile = require("../models/studentProfile");
const StudentTimetable = require("../models/studentTimetable");
const StudentExam = require("../models/studentExam");

const { authenticateToken } = require("../utils/auth");

/*
====================================================
 STEP 3.1 - STUDENT PROFILE
====================================================
*/
router.post("/profile", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    console.log("-------------------------");
    console.log("REQUEST /api/registration/step3/profile");
    console.log("-------------------------");
    console.log("Authorization header:", req.headers.authorization);
    console.log("Authenticated userId:", userId);
    console.log("Request body:", req.body);

    const {
      email,
      board,
      standard,
      schoolName,
      medium,
      stream,
      dob,
      city,
      state,
      parentName,
      parentEmail,
      parentMobile,
      relationship,
    } = req.body;

    console.log("-------------------------");
    console.log("VALIDATION");
    console.log("board", board);
    console.log("standard", standard);
    console.log("schoolName", schoolName);
    console.log("-------------------------");

    let profile = await StudentProfile.findOne({ userId });
    console.log("StudentProfile.findOne result:", profile);

    let createdNewProfile = false;
    let saveAttempted = false;
    let saveSuccess = false;
    let updateCompletedStep3 = false;

    // CREATE
    if (!profile) {
      console.log("No existing StudentProfile found for userId", userId);
      if (!board || !standard || !schoolName) {
        console.log("Validation failed: Required fields missing");
        console.log("-------------------------");
        console.log("RESPONSE");
        console.log("HTTP status 400");
        console.log(JSON.stringify({ success: false, message: "Required fields missing" }));
        console.log("-------------------------");
        return res.status(400).json({
          success: false,
          message: "Required fields missing",
        });
      }

      profile = new StudentProfile({
        userId,
        email,
        board,
        standard,
        schoolName,
      });
      createdNewProfile = true;
      console.log("Created new StudentProfile instance", profile);
    }

    // UPDATE
    if (board) profile.board = board;
    if (standard) profile.standard = standard;
    if (schoolName) profile.schoolName = schoolName;

    if (email) profile.email = email;
    if (medium) profile.medium = medium;
    if (stream) profile.stream = stream;

    if (dob) profile.dob = dob;
    if (city) profile.city = city;
    if (state) profile.state = state;

    if (parentName) profile.parentName = parentName;
    if (parentEmail) profile.parentEmail = parentEmail;
    if (parentMobile) profile.parentMobile = parentMobile;
    if (relationship) profile.relationship = relationship;

    saveAttempted = true;
    try {
      await profile.save();
      saveSuccess = true;
      console.log("profile.save() succeeded");
    } catch (saveErr) {
      console.error("profile.save() failed", saveErr.stack || saveErr.message);
      throw saveErr;
    }

    try {
      await User.findByIdAndUpdate(userId, {
        "registration.completedStep3": true,
      });
      updateCompletedStep3 = true;
      console.log("User.findByIdAndUpdate completedStep3 succeeded");
    } catch (updateErr) {
      console.error("User.findByIdAndUpdate failed", updateErr.stack || updateErr.message);
      throw updateErr;
    }

    const responseBody = { success: true, message: "Profile saved" };
    console.log("-------------------------");
    console.log("RESPONSE");
    console.log("HTTP status 200");
    console.log(responseBody);
    console.log("-------------------------");

    res.json(responseBody);
  } catch (err) {
    console.error("Exception in /api/registration/step3/profile", err.stack || err.message);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

/*
====================================================
 STEP 3.2 - TIMETABLE (FINAL FIXED)
====================================================
*/
router.post("/timetable", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;
    const { allTimetables } = req.body;

    if (!allTimetables) {
      return res.status(400).json({
        success: false,
        message: "Missing timetable data",
      });
    }

    // 🔥 LOOP THROUGH ALL TYPES
    for (const type in allTimetables) {
      const timetableData = allTimetables[type];

      if (!timetableData) continue;

      let tt = await StudentTimetable.findOne({
        userId,
        timetableType: type,
      });

      if (!tt) {
        tt = new StudentTimetable({
          userId,
          timetableType: type,
        });
      }

      Object.assign(tt, timetableData);

      await tt.save();
    }

    res.json({
      success: true,
      message: "All timetables saved",
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

/*
====================================================
 STEP 3.3 - EXAM (FIXED TYPES)
====================================================
*/
router.post("/exam", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    const {
      examName,
      subject,
      board,
      totalMarks,
      obtainedMarks,
      grade,
      semester,
      examDate,
      digilockerUrl,
    } = req.body;

    if (!examName || !subject) {
      return res.status(400).json({
        success: false,
        message: "Missing exam fields",
      });
    }

    const exam = new StudentExam({
      userId,
      examName,
      subject,
      board,
      totalMarks: totalMarks ? Number(totalMarks) : null,
      obtainedMarks: obtainedMarks ? Number(obtainedMarks) : null,
      grade,
      semester,
      examDate: examDate || null,
      digilockerUrl,
    });

    await exam.save();

    res.json({ success: true, message: "Exam saved" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

module.exports = router;
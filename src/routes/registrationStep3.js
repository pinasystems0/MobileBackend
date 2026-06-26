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

    let profile = await StudentProfile.findOne({ userId });

    // CREATE
    if (!profile) {
      if (!board || !standard || !schoolName) {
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

    await profile.save();

    await User.findByIdAndUpdate(userId, {
      "registration.completedStep3": true,
    });

    res.json({ success: true, message: "Profile saved" });
  } catch (err) {
    console.error(err);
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
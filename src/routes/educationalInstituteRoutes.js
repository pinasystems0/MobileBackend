const express = require("express");
const router = express.Router();

const User = require("../models/User");

const EducationalInstituteProfile =
  require("../models/educationalInstituteProfile");
// correct
const InstituteTeacherUpload =
  require("../models/instituteTeacherUpload");

const InstituteStudentUpload =
  require("../models/instituteStudentUpload");

const {
  authenticateToken,
} = require("../utils/auth");

/*
====================================================
 STEP 3.1 - EDUCATIONAL INSTITUTE PROFILE
====================================================
*/
router.post(
  "/profile",
  authenticateToken,
  async (req, res) => {
    try {
      const userId = req.userId;

      // ==========================================
      // 🔥 REPLACED WITH teachers & students
      // ==========================================
      const {
        instituteName,
        address,
        instituteEmail,
        contact,
        academicLevels,
        stream,
        sports,
        noOfStudents,
        noOfTeachers,
        modeOfEducation,
        teachers = [],
        students = [],
      } = req.body;

      // 🔥 CHECK USER
      const user =
        await User.findById(userId);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      // 🔥 ONLY EDUCATIONAL INSTITUTE
      if (
        user.category !==
        "Educational Institute"
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Only Educational Institute users allowed",
        });
      }

      // 🔥 REQUIRED FIELDS
      if (
        !instituteName ||
        !address ||
        !instituteEmail ||
        !contact ||
        !modeOfEducation
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Required fields missing",
        });
      }

      // 🔥 ACADEMIC LEVEL REQUIRED
      if (
        !academicLevels ||
        !Array.isArray(academicLevels) ||
        academicLevels.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Academic levels required",
        });
      }

      // 🔥 FIND PROFILE
      let profile =
        await EducationalInstituteProfile.findOne(
          {
            userId,
          }
        );

      // 🔥 CREATE
      if (!profile) {
        profile =
          new EducationalInstituteProfile({
            userId,

            // temporary code
            companyCode: Date.now(),
          });
      }

      // 🔥 SAVE DATA
      profile.instituteName =
        instituteName;

      profile.address = address;

      profile.email =
        instituteEmail;

      profile.contact = contact;

      profile.academicLevels =
        academicLevels;

      profile.stream =
        stream || "";

      profile.sports =
        sports || "";

      profile.noOfStudents =
        noOfStudents
          ? Number(noOfStudents)
          : 0;

      profile.noOfTeachers =
        noOfTeachers
          ? Number(noOfTeachers)
          : 0;

      profile.modeOfEducation =
        modeOfEducation;

      // 🔥 ONBOARDING COMPLETE
      profile.onboarding = {
        completed: true,
      };

      await profile.save();

      // ==========================================
      // ✅ SAVE TEACHERS (ADDED)
      // ==========================================
      if (
        Array.isArray(teachers) &&
        teachers.length > 0
      ) {
        const teacherDocs = teachers.map(
          (teacher,index) => ({
            companyCode: profile.companyCode,

            supervisorCode:
              Date.now() +
              index +
              Math.floor(Math.random() * 100000),

            uploadedByInstituteId: userId,

            teacherName:
              teacher.name || "",

            email:
              teacher.email || "",

            mobile:
              teacher.mobile || "",

            subjects: teacher.subjects
              ? teacher.subjects
                  .split(",")
                  .map((s) => s.trim())
              : [],

            classes: teacher.classes
              ? teacher.classes
                  .split(",")
                  .map((s) => s.trim())
              : [],

            boards: teacher.boards
              ? teacher.boards
                  .split(",")
                  .map((s) => s.trim())
              : [],

            teachingMode:
              teacher.teachingMode
                ? [
                    teacher.teachingMode,
                  ]
                : [],

            experience:
              teacher.experience || "",

            rawRow: teacher,
          })
        );

        await InstituteTeacherUpload.insertMany(
          teacherDocs
        );
      }

      // ==========================================
      // ✅ SAVE STUDENTS (ADDED)
      // ==========================================
      if (
        Array.isArray(students) &&
        students.length > 0
      ) {
        const studentDocs = students.map(
          (student,index) => ({
            companyCode:
              profile.companyCode,

            studentCode:
              Date.now() +
              index +
              Math.floor(Math.random() * 100000),

            uploadedByInstituteId:
              userId,

            studentName:
              student.name || "",

            email:
              student.email || "",

            mobile:
              student.mobile || "",

            board:
              student.board || "",

            standard:
              student.standard || "",

            stream:
              student.stream || "",

            rawRow: student,
          })
        );

        await InstituteStudentUpload.insertMany(
          studentDocs
        );
      }

      // 🔥 COMPLETE STEP 3
      await User.findByIdAndUpdate(
        userId,
        {
          "registration.completedStep3":
            true,
        }
      );

      res.json({
        success: true,
        message:
          "Educational Institute profile saved successfully",
        teachersSaved: teachers?.length || 0,
        studentsSaved: students?.length || 0,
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

/*
====================================================
 UPLOAD TEACHER DETAILS
====================================================
*/
router.post(
  "/upload-teachers",
  authenticateToken,
  async (req, res) => {
    try {
      const userId = req.userId;

      const { teachers } = req.body;

      if (
        !Array.isArray(teachers) ||
        teachers.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Teacher data required",
        });
      }

      const institute =
        await EducationalInstituteProfile.findOne(
          { userId }
        );

      if (!institute) {
        return res.status(404).json({
          success: false,
          message:
            "Institute profile not found",
        });
      }

      const savedTeachers = [];

      for (const teacher of teachers) {
        const supervisorCode =
          Date.now() +
          index +
          Math.floor(Math.random() * 1000);

        const teacherDoc =
          new InstituteTeacherUpload({
            companyCode:
              institute.companyCode,

            supervisorCode,

            uploadedByInstituteId:
              userId,

            teacherName:
              teacher.teacherName || "",

            email:
              teacher.email || "",

            mobile:
              teacher.mobile || "",

            subjects:
              teacher.subjects || [],

            classes:
              teacher.classes || [],

            boards:
              teacher.boards || [],

            teachingMode:
              teacher.teachingMode || [],

            experience:
              teacher.experience || "",

            rawRow: teacher,
          });

        await teacherDoc.save();

        savedTeachers.push(
          teacherDoc
        );
      }

      res.json({
        success: true,
        message:
          "Teacher details uploaded successfully",
        total:
          savedTeachers.length,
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

/*
====================================================
 UPLOAD STUDENT DETAILS
====================================================
*/
router.post(
  "/upload-students",
  authenticateToken,
  async (req, res) => {
    try {
      const userId = req.userId;

      const { students } = req.body;

      if (
        !Array.isArray(students) ||
        students.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Student data required",
        });
      }

      const institute =
        await EducationalInstituteProfile.findOne(
          { userId }
        );

      if (!institute) {
        return res.status(404).json({
          success: false,
          message:
            "Institute profile not found",
        });
      }

      const savedStudents = [];

      for (const [index, student] of students.entries()) {
        const studentCode =
          Date.now() +
          index +
          Math.floor(Math.random() * 1000);

        const studentDoc =
          new InstituteStudentUpload({
            companyCode:
              institute.companyCode,

            studentCode,

            uploadedByInstituteId:
              userId,

            studentName:
              student.studentName || "",

            email:
              student.email || "",

            mobile:
              student.mobile || "",

            board:
              student.board || "",

            standard:
              student.standard || "",

            stream:
              student.stream || "",

            rawRow: student,
          });

        await studentDoc.save();

        savedStudents.push(
          studentDoc
        );
      }

      res.json({
        success: true,
        message:
          "Student details uploaded successfully",
        total:
          savedStudents.length,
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
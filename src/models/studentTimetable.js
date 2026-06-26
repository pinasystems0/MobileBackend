const mongoose = require("mongoose");

/*
=====================================================
 DAY SLOTS
 Lecture / Session / Practice
 (NO time dependency, simple string)
=====================================================
*/
const daySlotsSchema = new mongoose.Schema(
  {
    slot1: { type: String, default: "", trim: true },
    slot2: { type: String, default: "", trim: true },
    slot3: { type: String, default: "", trim: true },
    slot4: { type: String, default: "", trim: true },
    slot5: { type: String, default: "", trim: true },
    slot6: { type: String, default: "", trim: true },
    slot7: { type: String, default: "", trim: true },
    slot8: { type: String, default: "", trim: true },
    slot9: { type: String, default: "", trim: true },
    slot10: { type: String, default: "", trim: true },
    slot11: { type: String, default: "", trim: true },
    slot12: { type: String, default: "", trim: true },
    slot13: { type: String, default: "", trim: true },
    slot14: { type: String, default: "", trim: true },
    slot15: { type: String, default: "", trim: true },
  },
  { _id: false }
);

/*
=====================================================
 STUDENT TIMETABLE SCHEMA
=====================================================
*/
const studentTimetableSchema = new mongoose.Schema(
  {
    // 🔑 Logged-in user
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    /*
    -------------------------------------------------
    Timetable Type
    -------------------------------------------------
    class      → School / College
    hobby      → Music, Dance, Art
    sports     → Physical activity
    selfStudy  → Self study (AI critical)
    -------------------------------------------------
    */
    timetableType: {
      type: String,
      enum: ["class", "hobby", "sports", "selfStudy","privateTuition","coachingClass"],
      required: true,
      index: true,
    },
    
    

    // 📅 Weekly structure (lecture order only)
    monday: { type: daySlotsSchema, default: () => ({}) },
    tuesday: { type: daySlotsSchema, default: () => ({}) },
    wednesday: { type: daySlotsSchema, default: () => ({}) },
    thursday: { type: daySlotsSchema, default: () => ({}) },
    friday: { type: daySlotsSchema, default: () => ({}) },
    saturday: { type: daySlotsSchema, default: () => ({}) },
    sunday: { type: daySlotsSchema, default: () => ({}) },
  },
  {
    timestamps: true,
    collection: "studenttimetables",
  }
);

studentTimetableSchema.index(
  { userId: 1, timetableType: 1 },
  { unique: true }
);

module.exports = mongoose.model("StudentTimetable", studentTimetableSchema);

const mongoose = require('mongoose');

const ChapterSchema = new mongoose.Schema({
  chapter_number: { type: Number, required: true },
  chapter_name: { type: String, required: true },
  contents: [{ type: String, required: true }]
});

const UnitSchema = new mongoose.Schema({
  unit_number: { type: Number, required: true },
  unit_name: { type: String, required: true },
  marks: { type: Number },
  chapters: [ChapterSchema]
});

const SyllabusSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    board: { type: String, required: true },
    academic_year: { type: String, required: true },
    class: { type: String, required: true },
    subject_code: { type: String, required: true },
    subject_name: { type: String, required: true },
    keywords: [{ type: String, required: true }],
    units: [UnitSchema],
    qa_pairs: [{ type: mongoose.Schema.Types.Mixed }],
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

// Models for different classes
const Class11Syllabus = mongoose.model('Class11Syllabus', SyllabusSchema, 'cbse_class11_syllabuses');
const Class12Syllabus = mongoose.model('Class12Syllabus', SyllabusSchema, 'cbse_class12_syllabuses');

module.exports = { Class11Syllabus, Class12Syllabus };

const mongoose = require('mongoose');

const GenerateOutputSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    email: { type: String, lowercase: true, trim: true, index: true },
    role: { type: String, enum: ['Student', 'Teacher'], required: true, index: true },

    requestType: {
      type: String,
      enum: ['student_generate', 'teacher_generate'],
      required: true,
      index: true,
    },

    subject: { type: String, trim: true, default: 'All' },
    chapter: { type: String, trim: true, default: 'All' },
    contentType: { type: String, trim: true, required: true },

    studentContext: {
      standard: { type: String, trim: true, default: '' },
      board: { type: String, trim: true, default: '' },
      stream: { type: String, trim: true, default: '' },
      careerGoals: { type: String, trim: true, default: '' },
      timetable: { type: mongoose.Schema.Types.Mixed, default: {} },
    },

    teacherContext: {
      teacherTypes: { type: [String], default: [] },
      teachingMode: { type: [String], default: [] },
      languages: { type: [String], default: [] },
      boards: { type: [String], default: [] },
      location: {
        state: { type: String, trim: true, default: '' },
        city: { type: String, trim: true, default: '' },
        pincode: { type: String, trim: true, default: '' },
      },
      institutions: { type: [String], default: [] },
      educationLevels: { type: [String], default: [] },
      classes: { type: [String], default: [] },
      classesByLevel: { type: mongoose.Schema.Types.Mixed, default: {} },
      subjects: { type: [String], default: [] },
      selectedClass: { type: String, trim: true, default: '' },
      teachingGoal: { type: String, trim: true, default: '' },
    },

    parameters: { type: mongoose.Schema.Types.Mixed, default: {} },
    matchedSyllabusContent: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ContentMaster' }],
    matchedSyllabusSnapshot: { type: mongoose.Schema.Types.Mixed, default: [] },

    prompt: { type: String, default: '' },
    output: { type: String, default: '' },

    model: {
      modelIdentifier: { type: String, trim: true, default: '' },
      llmName: { type: String, trim: true, default: '' },
      companyName: { type: String, trim: true, default: '' },
      apiType: { type: String, trim: true, default: '' },
    },

    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      totalTokens: { type: Number, default: 0 },
    },

    status: { type: String, enum: ['completed', 'error'], default: 'completed', index: true },
    errorMessage: { type: String, default: '' },
  },
  { timestamps: true, collection: 'generate_outputs' }
);

GenerateOutputSchema.index({ userId: 1, createdAt: -1 });
GenerateOutputSchema.index({ role: 1, contentType: 1 });

module.exports = mongoose.models.GenerateOutput || mongoose.model('GenerateOutput', GenerateOutputSchema);

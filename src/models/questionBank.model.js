const mongoose = require("mongoose");

const RubricSchema = new mongoose.Schema(
  {
    full_marks: {
      type: String,
      default: "",
    },
    partial_marks: {
      type: String,
      default: "",
    },
  },
  { _id: false }
);

const TheoreticalQuestionSchema = new mongoose.Schema(
  {
    question_number: {
      type: String,
      required: true,
    },

    topic: {
      type: String,
      required: true,
    },

    question: {
      type: String,
      required: true,
    },

    marks: {
      type: Number,
      required: true,
    },

    answer: {
      type: String,
      required: true,
    },

    explanation: {
      type: String,
      required: true,
    },

    rubric: {
      type: RubricSchema,
      required: true,
    },
  },
  {
    _id: true,
  }
);

const CompetencyQuestionSchema = new mongoose.Schema(
  {
    question_number: {
      type: String,
      required: true,
    },

    question_type: {
      type: String,
      required: true,
    },

    competency: {
      type: String,
      required: true,
    },

    skill_tested: {
      type: String,
      required: true,
    },

    topic: {
      type: String,
      required: true,
    },

    marks: {
      type: Number,
      required: true,
    },

    question: {
      type: String,
      required: true,
    },

    answer: {
      type: String,
      required: true,
    },

    explanation: {
      type: String,
      required: true,
    },

    reasoning: {
      type: String,
      required: true,
    },

    rubric: {
      type: RubricSchema,
      required: true,
    },
  },
  {
    _id: true,
  }
);

const QuestionBankSchema = new mongoose.Schema(
  {
    syllabus_id: {
      type: String,
      required: true,
      index: true,
    },

    board: {
      type: String,
      required: true,
      index: true,
    },

    academic_year: {
      type: String,
      required: true,
    },

    class: {
      type: String,
      required: true,
      index: true,
    },

    subject_code: {
      type: String,
      required: true,
      index: true,
    },

    subject_name: {
      type: String,
      required: true,
      index: true,
    },

    unit_number: {
      type: Number,
      required: true,
    },

    unit_name: {
      type: String,
      required: true,
    },

    chapter_number: {
      type: Number,
      required: true,
    },

    chapter_name: {
      type: String,
      required: true,
    },

    syllabus_contents: {
      type: [String],
      default: [],
    },

    theoretical_questions: {
      type: [TheoreticalQuestionSchema],
      default: [],
    },

    competency_based_questions: {
      type: [CompetencyQuestionSchema],
      default: [],
    },

    counts: {
      theoretical: {
        type: Number,
        default: 0,
      },

      competency_based: {
        type: Number,
        default: 0,
      },

      total: {
        type: Number,
        default: 0,
      },
    },

    source_files: {
      theoretical: {
        type: String,
        default: "",
      },

      competency_based: {
        type: String,
        default: "",
      },
    },

    last_imported_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "question_bank",
    timestamps: true,
  }
);

QuestionBankSchema.pre("save", function (next) {
  this.counts.theoretical = this.theoretical_questions.length;
  this.counts.competency_based =
    this.competency_based_questions.length;

  this.counts.total =
    this.counts.theoretical +
    this.counts.competency_based;

  next();
});

QuestionBankSchema.index(
  {
    board: 1,
    class: 1,
    subject_code: 1,
    unit_number: 1,
    chapter_number: 1,
  },
  {
    unique: true,
  }
);

module.exports = mongoose.model(
  "QuestionBank",
  QuestionBankSchema
);
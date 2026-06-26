const mongoose = require("mongoose");

const UniversityMasterSchema = new mongoose.Schema(
  {
    // ==================================================
    // COUNTRY BASIC INFORMATION
    // ==================================================
    country: {
      name: { type: String, required: true }, // Germany
      region: { type: String, default: "Europe" },

      highlights: [
        { type: String }
        // Tuition-free universities, PSW visa, etc.
      ],
    },

    // ==================================================
    // STUDENT STATISTICS
    // ==================================================
    statistics: {
      academic_year: { type: String }, // 2024–25 / 2026
      indian_students: { type: Number }, // 58833
      growth_percentage: { type: Number }, // 20
      masters_percentage: { type: Number }, // 86.5
      engineering_percentage: { type: Number }, // 60
    },

    // ==================================================
    // GENERATIVE AI TOOLS (GUIDANCE FOR USERS)
    // ==================================================
    generative_ai_tools: {
      research_and_selection: [
        {
          tool_name: { type: String }, // Perplexity, Gemini, NotebookLM
          description: { type: String },
        },
      ],

      application_and_documentation: [
        {
          tool_name: { type: String }, // ChatGPT, Grammarly, DeepL
          description: { type: String },
        },
      ],

      academic_transition: [
        {
          tool_name: { type: String }, // Duolingo, ChatGPT Voice, Consensus
          description: { type: String },
        },
      ],
    },

    // ==================================================
    // APS CERTIFICATION DETAILS
    // ==================================================
    aps_certification: {
      mandatory: { type: Boolean },
      application_fee_inr: { type: Number }, // 18000
      processing_time_weeks: {
        min: { type: Number }, // 4
        max: { type: Number }, // 8
      },
      recommended_apply_before_months: { type: Number }, // 3
      validity: { type: String }, // Lifetime

      required_documents: [
        { type: String }
        // Application form, passport, transcripts
      ],
    },

    // ==================================================
    // EXAMS & PREPARATION
    // ==================================================
    exams: {
      language_tests: [
        { type: String } // IELTS, TOEFL
      ],

      entrance_exam: {
        name: { type: String }, // TestAS
        preparation_support: [
          { type: String } // AI quizzes, mock tests
        ],
      },
    },

    // ==================================================
    // VISA & FINANCIAL PLANNING
    // ==================================================
    visa_and_finance: {
      blocked_account: {
        required: { type: Boolean },
        approx_amount_eur: { type: Number }, // ~11208
      },

      student_visa: {
        post_study_work_months: { type: Number }, // 18
      },
    },

    // ==================================================
    // ACCOMMODATION SUPPORT
    // ==================================================
    accommodation_support: {
      assistance: [
        { type: String }
        // Landlord message drafting, rental contract explanation
      ],
    },

    // ==================================================
    // PRACTICAL LIFE IN GERMANY
    // ==================================================
    life_in_germany: {
      career: [
        { type: String } // Werkstudent, LinkedIn optimization
      ],

      administration: [
        { type: String } // TK vs AOK, Anmeldung
      ],

      logistics: [
        { type: String } // Cost of living, Deutschland-Ticket
      ],

      culture: [
        { type: String } // Etiquette, packing checklist
      ],
    },

    // ==================================================
    // 12-MONTH STUDY TIMELINE
    // ==================================================
    study_timeline: [
      {
        months: { type: String }, // Oct–Dec, Jan–Mar etc.
        activity: { type: String },
      },
    ],

    // ==================================================
    // CONSULTANTS & IELTS COACHING (CITY-WISE)
    // ==================================================
    consultants_and_coaching: {
      lucknow: {
        consultants: [{ type: String }],
        ielts_coaching: [{ type: String }],
      },
      noida: {
        consultants: [{ type: String }],
        ielts_coaching: [{ type: String }],
      },
    },

    // ==================================================
    // OTHER EUROPEAN DESTINATIONS (COMPARISON)
    // ==================================================
    other_european_destinations: [
      {
        country: { type: String }, // France, Ireland, etc.
        highlights: [{ type: String }],
        annual_tuition_eur: {
          min: { type: Number },
          max: { type: Number },
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "UniversityMaster",
  UniversityMasterSchema,
  "university_master"
);

const mongoose = require("mongoose");

const ProfessionalMasterSchema = new mongoose.Schema(
  {
    profession_master_id: {
      type: Number,
      required: true,
      unique: true,
    },

    profession_name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    status: {
      type: String,
      default: "Active",
    },
  },
  {
    timestamps: true,
    collection: "professional_master",
  }
);

module.exports = mongoose.model(
  "ProfessionalMaster",
  ProfessionalMasterSchema
);
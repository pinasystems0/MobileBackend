const mongoose = require("mongoose");

const NotificationTemplateSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },
    event: {
  type: String,
  required: false,
},

    body: {
      type: String,
      required: true,
      trim: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: "notification_templates",
  }
);

module.exports = mongoose.model(
  "NotificationTemplate",
  NotificationTemplateSchema
);
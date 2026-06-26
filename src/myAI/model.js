/**
 * ------------------------------------------------------------
 * 📁 File: model.js
 * 📂 Module: MyAI (Backend)
 *
 * 🧠 Purpose:
 * Mongoose schema for MyAiSchedulerJob (scheduled tasks).
 *
 * ⚙️ Responsibilities:
 * - Defines fields: userEmail/title/prompt/runAt/status/result
 * - Timestamps + collection name
 *
 * 🔗 Frontend Connection:
 * - Used via /myai/scheduler POST/GET
 * - Flutter scheduler_screen.dart via myai_api_service.scheduler
 * - Data Flow:
 *   Flutter → myaiService.schedule → create/find → Mongo
 *
 * 📦 Data Used:
 * - MyAiSchedulerJob {userEmail, prompt, status}
 *
 * 🔗 Connected Backend Files:
 * - myaiService.js → MyAiSchedulerJob.create/find
 * - myaiController.js → scheduler handler
 *
 * 🔗 Connected Frontend:
 * - scheduler_screen.dart → displays jobs list
 *
 * 🧩 Type:
 * Model (MongoDB Schema)
 *
 * ⚠️ Notes:
 * - Do NOT modify logic here
 * - Scheduler persistence
 * ------------------------------------------------------------
 */
const mongoose = require("mongoose");

const MyAiSchedulerJobSchema = new mongoose.Schema(
  {
    userEmail: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    title: {
      type: String,
      trim: true,
      default: "",
    },
    prompt: {
      type: String,
      required: true,
      trim: true,
    },
    runAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ["scheduled", "running", "completed", "failed", "cancelled"],
      default: "scheduled",
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    result: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "myai_scheduler_jobs",
  }
);

module.exports =
  mongoose.models.MyAiSchedulerJob ||
  mongoose.model("MyAiSchedulerJob", MyAiSchedulerJobSchema);

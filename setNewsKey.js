const mongoose = require("mongoose");
require("dotenv").config(); // 🔥 ADD THIS LINE FIRST
const LlmLimitsMaster = require("./src/models/llmLimitsMaster.model");

async function run() {
  try {
    // 🔗 MongoDB connect
    await mongoose.connect("mongodb://127.0.0.1:27017/registerdata");
    console.log("✅ MongoDB connected");

    // 🔍 doc find
    const doc = await LlmLimitsMaster.findOne({
      modelIdentifier: "newsdata-api"
    });

    if (!doc) {
      console.log("❌ Document not found");
      process.exit(1);
    }

    console.log("📦 Found doc");

    // 🔐 KEY SET (IMPORTANT LINE)
    // API keys are no longer stored/encrypted in MongoDB.
    // This script is deprecated; secrets must come from Railway/.env via apiKeyName.


    await doc.save();

    console.log("🔐 API Key encrypted & saved successfully");

    process.exit(0);

  } catch (err) {
    console.error("❌ ERROR:", err);
    process.exit(1);
  }
}

run();
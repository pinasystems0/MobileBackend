const express = require("express");
const axios = require("axios");

const Counter = require("../models/counter");
const PlagScan = require("../models/PlagScan");
const deductCreditsByFunctionality = require("../utils/deductCreditsByFunctionality");
const buildSessionUser = require("../utils/buildSessionUser");
const { authenticateToken } = require("../utils/auth");

const router = express.Router();

router.post("/input", authenticateToken, async (req, res) => {
  try {
    const { inputDocument } = req.body;
    const userId = req.userId;

    if (!userId || !inputDocument) {
      return res.status(400).json({
        success: false,
        message: "Missing userId or document",
      });
    }

    const counter = await Counter.findOneAndUpdate(
      { id: "plagId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    const newScan = new PlagScan({
      plagId: counter.seq,
      userId: String(userId),
      inputDocument,
    });

    await newScan.save();

    return res.json({
      success: true,
      message: "Input saved successfully",
      plagId: counter.seq,
    });
  } catch (error) {
    console.error("Error saving plagiarism input:", error);
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

router.post("/output", authenticateToken, async (req, res) => {
  try {
    const { plagId, aiProbability, humanProbability } = req.body;

    if (!plagId || aiProbability === undefined || humanProbability === undefined) {
      return res.status(400).json({ success: false, message: "Missing fields" });
    }

    const updatedScan = await PlagScan.findOneAndUpdate(
      {
        plagId: Number(plagId),
        userId: String(req.userId),
      },
      {
        $set: {
          aiProbability,
          humanProbability,
        },
      },
      { new: true }
    );

    if (!updatedScan) {
      return res.status(404).json({
        success: false,
        message: "Original scan not found",
      });
    }

    return res.json({
      success: true,
      message: "Output saved successfully",
      data: updatedScan,
    });
  } catch (error) {
    console.error("Error saving plagiarism output:", error);
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

router.post("/scan", authenticateToken, async (req, res) => {
  try {
    const { text, scanId } = req.body;
    const userId = req.userId;

    if (!text) {
      return res.status(400).json({
        success: false,
        message: "Missing text to scan",
      });
    }

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const creditResult = await deductCreditsByFunctionality(userId, "plagiarism");
    const copyleaksEmail = process.env.COPYLEAKS_EMAIL;
    const copyleaksApiKey = process.env.COPYLEAKS_API_KEY;

    if (!copyleaksEmail || !copyleaksApiKey) {
      return res.status(500).json({
        success: false,
        message: "Copyleaks not configured on server",
      });
    }

    const authResponse = await axios.post(
      "https://id.copyleaks.com/v3/account/login/api",
      { email: copyleaksEmail, key: copyleaksApiKey },
      { headers: { "Content-Type": "application/json" } }
    );

    const accessToken = authResponse.data.access_token;
    const effectiveScanId =
      scanId || `scan-${Date.now()}-${String(userId).slice(-6)}`;

    const scanResponse = await axios.post(
      `https://api.copyleaks.com/v2/writer-detector/${effectiveScanId}/check`,
      { text, sandbox: true },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    const summary = scanResponse.data.summary || {};
    const aiProb = parseFloat(summary.ai || 0.0);

    return res.json({
      success: true,
      aiProbability: aiProb,
      humanProbability: Number((1.0 - aiProb).toFixed(2)),
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user),
    });
  } catch (error) {
    if (error.code === "INSUFFICIENT_BALANCE") {
      return res.status(402).json({
        success: false,
        error: "INSUFFICIENT_BALANCE",
        message: "Insufficient balance",
        requiredCredits: error.requiredCredits,
        currentBalance: error.currentBalance,
        functionality: error.functionality,
      });
    }

    console.error("Error scanning document:", error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      message: `Scan failed: ${error.message || "Unknown error"}`,
    });
  }
});

module.exports = router;

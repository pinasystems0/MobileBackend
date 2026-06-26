const express = require("express");
const router = express.Router();
const axios = require("axios");

const Counter = require("../models/counter");
const GdprScan = require("../models/GdprScan");
const deductCreditsByFunctionality = require("../utils/deductCreditsByFunctionality");
const buildSessionUser = require("../utils/buildSessionUser");
const { authenticateToken } = require("../utils/auth");

// =========================
// SAVE ROUTE (OPTIONAL)
// =========================
router.post("/save", authenticateToken, async (req, res) => {
  try {
    const {
      url,
      score,
      sslSecure,
      privacyPolicyFound,
      cookieBannerFound,
      source
    } = req.body;

    const userId = req.userId;

    if (!userId || !url) {
      return res.status(400).json({
        success: false,
        message: "Missing userId or url"
      });
    }

    const counter = await Counter.findOneAndUpdate(
      { id: "gdprId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    const gdprId = counter.seq;

    const newScan = new GdprScan({
      gdprId,
      userId: String(userId),
      url,
      score: score || 0,
      sslSecure: sslSecure || false,
      privacyPolicyFound: privacyPolicyFound || false,
      cookieBannerFound: cookieBannerFound || false,
      source: source || "MANUAL"
    });

    await newScan.save();

    return res.json({
      success: true,
      message: "GDPR Scan saved successfully",
      data: newScan
    });

  } catch (error) {
    console.error("Save GDPR failed:", error);

    return res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
});

// =========================
// SCAN ROUTE (MAIN)
// =========================
router.post("/scan", authenticateToken, async (req, res) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    const { url } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: "URL is required"
      });
    }

    const encodedUrl = encodeURIComponent(url);

    let scannerResponse = {};

    // 🔥 API CALL FIRST
    try {
      const apiRes = await axios.get(
        `https://www.gdprvalidator.eu/api/v1/scan/check?url=${encodedUrl}`,
        { timeout: 10000 }
      );

      scannerResponse = apiRes.data;

    } catch (apiErr) {
      console.error("GDPR API failed:", apiErr.message);

      scannerResponse = {
        score: 0,
        sslSecure: false,
        privacyPolicyFound: false,
        cookieBannerFound: false
      };
    }

    // ✅ CREDIT AFTER SUCCESS
    const creditResult = await deductCreditsByFunctionality(userId, "gdpr");

    // Generate ID
    const counter = await Counter.findOneAndUpdate(
      { id: "gdprId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    const gdprId = counter.seq;

    const newScan = new GdprScan({
      gdprId,
      userId: String(userId),
      url,
      score: scannerResponse.score || 0,
      sslSecure: scannerResponse.sslSecure || false,
      privacyPolicyFound: scannerResponse.privacyPolicyFound || false,
      cookieBannerFound: scannerResponse.cookieBannerFound || false,
      source: "API",
      rawResponse: scannerResponse
    });

    const saved = await newScan.save();

    // ✅ FRONTEND FRIENDLY FORMAT
    return res.status(201).json({
      success: true,
      data: {
        url: saved.url,
        score: saved.score,
        sslSecure: saved.sslSecure,
        privacyPolicyFound: saved.privacyPolicyFound,
        cookieBannerFound: saved.cookieBannerFound
      },
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user)
    });

  } catch (err) {
    if (err.code === "INSUFFICIENT_BALANCE") {
      return res.status(402).json({
        success: false,
        error: "INSUFFICIENT_BALANCE",
        message: "Insufficient balance"
      });
    }

    console.error("GDPR scan error:", err);

    return res.status(500).json({
      success: false,
      message: "GDPR scan failed"
    });
  }
});

module.exports = router;
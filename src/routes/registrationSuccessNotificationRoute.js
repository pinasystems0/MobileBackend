const express = require("express");
const router = express.Router();

const NotificationService = require("../services/NotificationService");

router.post("/registration-success", async (req, res) => {
  try {
    const { userId, templateCode } = req.body || {};

    if (!userId || !templateCode) {
      return res.status(400).json({
        success: false,
        error: "userId and templateCode are required",
      });
    }

    console.log("🚀 TEMPLATE REQUESTED", {
      templateCode,
      userId,
    });

    await NotificationService.sendTemplate(
      templateCode,
      userId
    );

    console.log("✅ NOTIFICATION SENT", {
      templateCode,
      userId,
    });

    return res.status(200).json({
      success: true,
    });
  } catch (err) {
    console.log("❌ NOTIFICATION FAILED", {
      templateCode: req.body?.templateCode,
      userId: req.body?.userId,
      error: err?.message || err,
    });

    return res.status(500).json({
      success: false,
      error: err?.message || "Server error",
    });
  }
});

module.exports = router;
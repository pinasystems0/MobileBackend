const express = require("express");
const router = express.Router();
const multer = require("multer");
const axios = require("axios");
const FormData = require("form-data");
const path = require("path");

const Counter = require("../models/counter");
const Explicit = require("../models/Explicit");
const deductCreditsByFunctionality = require("../utils/deductCreditsByFunctionality");
const buildSessionUser = require("../utils/buildSessionUser");
const { authenticateToken } = require("../utils/auth");

// Multer config
const storage = multer.memoryStorage();

const upload = multer({
  storage: storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    const allowed = ['.jpg','.jpeg','.png','.webp','.gif','.bmp','.mp4','.mov'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowed.includes(ext)) cb(null, true);
    else cb(new Error("Image/video only"));
  }
});

// POST /api/explicit/check
router.post(
  "/check",
  authenticateToken, // ✅ AUTH FIX
  upload.single("file"),
  async (req, res) => {
    try {
      const userId = req.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized"
        });
      }

      // Validate input
      if (!req.file && !req.body.url) {
        return res.status(400).json({
          success: false,
          message: "File or URL required"
        });
      }

      // Prepare source
      const sourceType = req.file ? "file" : "url";
      const sourceUrl = req.body.url || "";
      const sourceFilename = req.file?.originalname || "";
      const mediaData = req.file?.buffer;
      const contentType = req.file?.mimetype;

      // Generate safeId
      const counter = await Counter.findOneAndUpdate(
        { id: "explicitId" },
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      );

      const safeId = counter.seq;

      // 🔥 Call Sightengine API
      let sightengineResponse;

      try {
        const form = new FormData();

        if (req.file) {
          form.append("media", mediaData, {
            filename: sourceFilename,
            contentType: contentType
          });
        } else {
          form.append("url", sourceUrl);
        }

        form.append("models", "nudity");

        // ✅ ENV FIX
        form.append("api_user", process.env.SIGHTENGINE_API_USER);
        form.append("api_secret", process.env.SIGHTENGINE_API_SECRET);



        console.log("CALLING SIGHTENGINE API...");
        const apiRes = await axios.post(
          "https://api.sightengine.com/1.0/check.json",
          form,
          {
            headers: form.getHeaders(),
            timeout: 30000
          }
        );

        sightengineResponse = apiRes.data;
        console.log("SIGHTENGINE SUCCESS");

console.log(
  "FULL RESPONSE:",
  JSON.stringify(apiRes.data, null, 2)
);

      } catch (apiErr) {
        console.error("Sightengine failed:", apiErr.response?.data || apiErr.message);

        return res.status(500).json({
          success: false,
          message: "Content analysis failed"
        });
      }

      // ✅ Safe parsing
      const nudity = sightengineResponse?.nudity || {};

      const rawPercent = Math.round((nudity.raw || 0) * 100);
      const partialPercent = Math.round((nudity.partial || 0) * 100);

      // ✅ Safe % fix
      const safePercent = Math.max(0, 100 - rawPercent - partialPercent);

      // ✅ Deduct credits AFTER success
      const creditResult = await deductCreditsByFunctionality(
        userId,
        "explicitcontent"
      );

      // Save to DB
      const newScan = new Explicit({
        safeId,
        userId,
        sourceType,
        sourceUrl,
        sourceFilename,
        mediaData,
        contentType,
        safePercent,
        partialPercent,
        rawPercent
      });

      await newScan.save();

      // Response
      return res.status(201).json({
        success: true,
        data: {
          safe: safePercent,
          partial: partialPercent,
          raw: rawPercent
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
          message: "Insufficient balance",
          requiredCredits: err.requiredCredits,
          currentBalance: err.currentBalance,
          functionality: err.functionality
        });
      }

      console.error("Explicit check error:", err);

      return res.status(500).json({
        success: false,
        message: "Scan failed"
      });
    }
  }
);

// Multer + custom error handling
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      error: error.message
    });
  }

  if (error.message === "Image/video only") {
    return res.status(400).json({
      success: false,
      error: error.message
    });
  }

  next(error);
});

module.exports = router;
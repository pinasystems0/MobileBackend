const express = require("express");
const multer = require("multer");
const axios = require("axios");
const FormData = require("form-data");
const path = require("path");

const Counter = require("../models/counter");
const DeepfakeScan = require("../models/DeepfakeScan");
const deductCreditsByFunctionality = require("../utils/deductCreditsByFunctionality");
const buildSessionUser = require("../utils/buildSessionUser");
const { authenticateToken } = require("../utils/auth");

const router = express.Router();

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExtensions = [
      ".jpg",
      ".jpeg",
      ".png",
      ".webp",
      ".heic",
      ".gif",
      ".mp4",
      ".mov",
      ".mkv",
      ".mp3",
      ".wav",
      ".m4a",
      ".aac",
      ".ogg",
      ".flac",
    ];

    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExtensions.includes(ext)) {
      cb(null, true);
      return;
    }

    cb(new Error("Invalid file type. Only image, video, and audio files are allowed."));
  },
});

const MONTHLY_LIMIT = 2000;

// ============================================
// HELPER FUNCTIONS
// ============================================

function getNextMonthTimestamp() {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return nextMonth.getTime();
}

function getRiskLevel(deepfakeScore, genaiScore) {
  const maxScore = Math.max(deepfakeScore, genaiScore);
  if (maxScore > 0.75) return "HIGH";
  if (maxScore > 0.5) return "MEDIUM";
  return "LOW";
}

function getDetectedSubtype(deepfakeScore, genaiScore, mediaType = "image") {
  if (mediaType === "audio") {
    if (deepfakeScore > 0.75) {
      return "Synthetic Audio Detected";
    }
    if (deepfakeScore > 0.5) {
      return "Suspicious Audio Manipulation";
    }
    return "Authentic Audio";
  }
  
  if (deepfakeScore > 0.75 && genaiScore > 0.7) {
    return "AI Generated Face";
  }
  if (deepfakeScore > 0.75) {
    return "Face Swap / Face Manipulation";
  }
  if (genaiScore > 0.7) {
    return "Synthetic AI Media";
  }
  if (deepfakeScore > 0.5) {
    return "Possible Facial Reenactment";
  }
  return "No Deepfake Detected";
}

function getDeepfakeCategory(detectedSubtype, mediaType = "image") {
  if (mediaType === "audio") {
    return "Audio Deepfake";
  }
  if (detectedSubtype.includes("Face") || detectedSubtype.includes("Manipulation")) {
    return "Visual Deepfake";
  }
  if (detectedSubtype.includes("Synthetic") || detectedSubtype.includes("AI")) {
    return "AI Generated Content";
  }
  return "Authentic";
}

function getExplanation(detectedSubtype, mediaType = "image") {
  if (mediaType === "audio") {
    if (detectedSubtype === "Synthetic Audio Detected") {
      return "High probability of AI-generated or manipulated audio detected. The audio shows characteristics of synthetic voice generation or deepfake technology.";
    }
    if (detectedSubtype === "Suspicious Audio Manipulation") {
      return "Moderate signs of audio manipulation detected. Some artifacts and inconsistencies suggest possible AI intervention or tampering.";
    }
    return "Audio appears authentic. No significant signs of manipulation or synthetic generation were detected.";
  }
  
  if (detectedSubtype === "AI Generated Face") {
    return "High probability of AI-generated face detected. This content shows characteristics of both deepfake manipulation and AI-generated imagery.";
  }
  if (detectedSubtype === "Face Swap / Face Manipulation") {
    return "Face swap or face manipulation detected. The facial structure shows signs of being digitally altered or swapped.";
  }
  if (detectedSubtype === "Synthetic AI Media") {
    return "AI-generated content detected. This media exhibits characteristics typical of synthetic AI generation.";
  }
  if (detectedSubtype === "Possible Facial Reenactment") {
    return "Possible facial reenactment detected. Some facial features may have been manipulated for expression or movement.";
  }
  return "Media appears likely authentic. No significant signs of manipulation were detected.";
}

// ============================================
// DIRECT SIGHTENGINE API CALL
// ============================================

async function callSightengine(fileBuffer, filename, mimetype) {
  const apiUser = process.env.SIGHTENGINE_API_USER;
  const apiSecret = process.env.SIGHTENGINE_API_SECRET;
  
  if (!apiUser || !apiSecret) {
    throw new Error("Sightengine API credentials not configured in environment variables");
  }

  const form = new FormData();
  
  // Append media file
  form.append("media", fileBuffer, {
    filename,
    contentType: mimetype,
  });
  
  // Append Sightengine credentials
  form.append("api_user", apiUser);
  form.append("api_secret", apiSecret);
  form.append("models", "genai");
  
  // Make direct API call
  const response = await axios.post(
    "https://api.sightengine.com/1.0/check.json",
    form,
    {
      headers: form.getHeaders(),
      timeout: 30000,
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    }
  );
  
  return response.data;
}

// ============================================
// MAIN CHECK ROUTE
// ============================================

router.post("/check", authenticateToken, upload.single("media"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: "No media file uploaded",
      });
    }

    const userId = req.userId;

    // STEP 1: Determine media type
    let mediaType = req.body.mediaType;
    
    if (!mediaType) {
      const mimetype = req.file.mimetype;
      if (mimetype.startsWith("image/")) {
        mediaType = "image";
      } else if (mimetype.startsWith("video/")) {
        mediaType = "video";
      } else if (mimetype.startsWith("audio/")) {
        mediaType = "audio";
      } else {
        mediaType = "image";
      }
    }

    // Credit deduction
    const creditResult = await deductCreditsByFunctionality(
      userId,
      "deepfake_check"
    );
    
    // Determine category
    let category = "image";
    if (req.file.mimetype.startsWith("video")) {
      category = "video";
    } else if (req.file.mimetype.startsWith("audio")) {
      category = "audio";
    }

    // Generate deepId
    const counter = await Counter.findOneAndUpdate(
      { id: "deepId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    const deepId = counter.seq;

    // Direct Sightengine call
    let sightengineResponse = null;
    try {
      console.log("Calling Sightengine API directly...");
      sightengineResponse = await callSightengine(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype
      );
      console.log("Sightengine API response received");
    } catch (error) {
      console.error("Sightengine API failed:", error.message);
      
      // Save failed scan
      const failedScan = new DeepfakeScan({
        deepId,
        userId: userId,
        category,
        mediaType: mediaType,
        mediaData: req.file.buffer,
        contentType: req.file.mimetype,
        originalName: req.file.originalname,
        score: null,
        verdict: "Analysis Failed",
        apiMediaId: null,
        provider: "Sightengine",
        providerError: error.message,
      });
      await failedScan.save();

      return res.status(502).json({
        success: false,
        error: "Analysis service failed. Please try again later.",
        details: error.message,
      });
    }

    // Validate Sightengine response
    if (!sightengineResponse) {
      return res.status(502).json({
        success: false,
        error: "Analysis service returned an empty response.",
      });
    }

    // Extract scores directly from Sightengine response
    let deepfakeScore = 0;
    let genaiScore = 0;
    let apiMediaId = sightengineResponse.request_id || "unknown";
    
    // Parse deepfake scores from response
    if (sightengineResponse.type && sightengineResponse.type.deepfake) {
      deepfakeScore = sightengineResponse.type.deepfake.score || 0;
    }
    
    // Parse genai scores from response
    if (sightengineResponse.type && sightengineResponse.type.genai) {
      genaiScore = sightengineResponse.type.genai.score || 0;
    }
    
    // Handle different response structures
    if (sightengineResponse.deepfake) {
      deepfakeScore = sightengineResponse.deepfake.score || deepfakeScore;
    }
    if (sightengineResponse.genai) {
      genaiScore = sightengineResponse.genai.score || genaiScore;
    }

    console.log("Extracted Scores - Deepfake:", deepfakeScore, "GenAI:", genaiScore);

    // Generate detection results
    const detectedSubtype = getDetectedSubtype(deepfakeScore, genaiScore, mediaType);
    const deepfakeCategory = getDeepfakeCategory(detectedSubtype, mediaType);
    const riskLevel = getRiskLevel(deepfakeScore, genaiScore);
    const explanation = getExplanation(detectedSubtype, mediaType);
    const probability = (Math.max(deepfakeScore, genaiScore) * 100).toFixed(1);
    
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const operationsUsed = 1; // Sightengine uses 1 operation per check

    // Monthly usage check
    const usageData = await DeepfakeScan.aggregate([
      {
        $match: {
          userId: userId,
          createdAt: { $gte: monthStart },
        },
      },
      {
        $group: {
          _id: null,
          totalUsed: { $sum: "$analysisDetails.operationsUsed" },
        },
      },
    ]);

    const totalUsed = usageData.length > 0 ? usageData[0].totalUsed : 0;
    if (totalUsed + operationsUsed > MONTHLY_LIMIT) {
      return res.status(429).json({
        success: false,
        error: "Monthly deepfake limit reached",
        usedOperations: totalUsed,
        remainingOperations: MONTHLY_LIMIT - totalUsed,
        limit: MONTHLY_LIMIT,
      });
    }

    // Save scan record
    const newScan = new DeepfakeScan({
      deepId,
      userId: userId,
      category,
      mediaType: mediaType,
      mediaData: req.file.buffer,
      contentType: req.file.mimetype,
      originalName: req.file.originalname,
      score: Math.max(deepfakeScore, genaiScore),
      verdict: detectedSubtype,
      apiMediaId,
      provider: "Sightengine",
      rawApiResponse: sightengineResponse,
      analysisDetails: {
        deepfakeScore,
        genaiScore,
        detectedType: detectedSubtype,
        detectedSubtype,
        deepfakeCategory,
        riskLevel,
        confidencePercent: parseFloat(probability),
        operationsUsed,
        analysisVersion: "v5",
        provider: "Sightengine",
        mediaType: mediaType,
      },
    });

    await newScan.save();

    const updatedUsed = totalUsed + operationsUsed;
    
    // Return response
    return res.json({
      success: true,
      deepId,
      probability,
      riskLevel,
      detectedType: detectedSubtype,
      deepfakeCategory,
      usedOperations: updatedUsed,
      remainingOperations: MONTHLY_LIMIT - updatedUsed,
      limit: MONTHLY_LIMIT,
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user),
      analysisDetails: newScan.analysisDetails,
      explanation,
      provider: "Sightengine",
    });
  } catch (error) {
    if (error.code === "INSUFFICIENT_BALANCE") {
      return res.status(402).json({
        success: false,
        error: "INSUFFICIENT_BALANCE",
        message: "Insufficient balance. Please buy credits.",
        requiredCredits: error.requiredCredits,
        currentBalance: error.currentBalance,
      });
    }

    console.error("Deepfake Check Error:", error);
    return res.status(500).json({
      success: false,
      error: "Internal server error during analysis",
    });
  }
});

// ============================================
// SAVE INPUT ROUTE
// ============================================
router.post("/save-input", authenticateToken, upload.single("media"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const userId = req.userId;
    const category = req.user.category;
    if (!userId || !category) {
      return res.status(400).json({ error: "Missing fields" });
    }

    const counter = await Counter.findOneAndUpdate(
      { id: "deepId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    const newScan = new DeepfakeScan({
      deepId: counter.seq,
      userId: userId,
      category,
      mediaData: req.file.buffer,
      contentType: req.file.mimetype,
      originalName: req.file.originalname,
    });

    await newScan.save();

    return res.json({
      success: true,
      message: "File saved",
      deepId: counter.seq,
    });
  } catch (error) {
    console.error("Deepfake Input Error:", error);
    return res.status(500).json({ error: "Server error saving input" });
  }
});

// ============================================
// SAVE OUTPUT ROUTE
// ============================================
router.post("/save-output", authenticateToken, async (req, res) => {
  try {
    const { deepId, resultScore, resultVerdict, outputId } = req.body;

    if (!deepId) {
      return res.status(400).json({ error: "Missing deepId" });
    }

    const updatedScan = await DeepfakeScan.findOneAndUpdate(
      { deepId: Number(deepId) },
      {
        $set: {
          score: resultScore,
          verdict: resultVerdict,
          apiMediaId: outputId,
        },
      },
      { new: true }
    );

    if (!updatedScan) {
      return res.status(404).json({ error: "Original scan not found" });
    }

    return res.json({
      success: true,
      message: "Results merged into scan record",
      data: updatedScan,
    });
  } catch (error) {
    console.error("Deepfake Output Error:", error);
    return res.status(500).json({ error: "Server error saving output" });
  }
});

// ============================================
// ERROR HANDLING
// ============================================
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({
        success: false,
        error: "File too large. Maximum size is 15MB.",
      });
    }

    return res.status(400).json({
      success: false,
      error: error.message,
    });
  }

  if (error) {
    return res.status(400).json({
      success: false,
      error: error.message,
    });
  }

  next();
});

module.exports = router;
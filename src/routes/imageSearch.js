const express = require("express");
const router = express.Router();
const axios = require("axios");

const Counter = require("../models/counter");
const IpScan = require("../models/IpScan");
const deductCreditsByFunctionality = require("../utils/deductCreditsByFunctionality");
const buildSessionUser = require("../utils/buildSessionUser");
const { authenticateToken } = require("../utils/auth");

// URL validation
const isValidUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
};

// POST /api/image-search
router.post("/", authenticateToken, async (req, res) => {
  try {
    const { query, imageUrl } = req.body;
    const finalImageUrl = query || imageUrl;

    if (!finalImageUrl) {
      return res.status(400).json({
        success: false,
        message: "Image URL is required"
      });
    }

    if (!isValidUrl(finalImageUrl)) {
      return res.status(400).json({
        success: false,
        message: "Invalid image URL"
      });
    }

    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    const rapidKey = process.env.RAPIDAPI_KEY;
    const rapidHost = process.env.RAPIDAPI_REVERSE_IMAGE_HOST;

    if (!rapidKey || !rapidHost) {
      return res.status(500).json({
        success: false,
        message: "RapidAPI config missing"
      });
    }

    // 🔥 Correct API call
    let apiRes;
    try {
      apiRes = await axios.get(
        "https://reverse-image-search1.p.rapidapi.com/reverse-image-search",
        {
          params: {
            image_url: finalImageUrl
          },
          headers: {
            "X-RapidAPI-Key": rapidKey,
            "X-RapidAPI-Host": rapidHost
          },
          timeout: 30000
        }
      );
    } catch (apiErr) {
      console.error("RapidAPI FULL ERROR");

console.error("STATUS:", apiErr.response?.status);

console.error("DATA:", apiErr.response?.data);

console.error("MESSAGE:", apiErr.message);
      return res.status(502).json({
        success: false,
        message: "Image search failed"
      });
    }

    // ✅ Safe parsing
    const rawList = Array.isArray(apiRes.data?.results)
      ? apiRes.data.results
      : [];

    const results = rawList.map((item) => ({
      pageUrl: item.link || item.url || "",
      imageUrl: item.image || item.thumbnail || "",
      title: item.title || "Similar Image"
    }));

    // ✅ Deduct credits AFTER success
    const creditResult = await deductCreditsByFunctionality(
      userId,
      "imagesearch"
    );

    // Save DB
    const counter = await Counter.findOneAndUpdate(
      { id: "ipId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    const ipId = counter.seq;

    const doc = new IpScan({
      ipId,
      userId: String(userId),
      image: finalImageUrl,
      apiOutput: { results }
    });

    await doc.save();

    return res.status(201).json({
      success: true,
      data: {
        ipId,
        results
      },
      deductedCredits: creditResult.deductedCredits,
      remainingBalance: creditResult.remainingBalance,
      sessionUser: buildSessionUser(creditResult.user)
    });

  } catch (err) {
    if (err.code === "INSUFFICIENT_BALANCE") {
      return res.status(402).json({
        success: false,
        message: "Insufficient balance"
      });
    }

    console.error("Image search error:", err);

    return res.status(500).json({
      success: false,
      message: "Something went wrong"
    });
  }
});

module.exports = router;
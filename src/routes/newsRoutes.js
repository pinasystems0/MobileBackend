const express = require("express");
const axios = require("axios");
const LlmLimitsMaster = require("../models/llmLimitsMaster.model");
const NewsInput = require("../models/NewsInput");
const NewsOutput = require("../models/NewsOutput");
const Counter = require("../models/counter");

const router = express.Router();

// ======================
// ✅ GET NEWS (FINAL WORKING)
// ======================
router.get("/", async (req, res) => {
  try {
    // 🔥 STEP 1: Fetch config from DB
    const config = await LlmLimitsMaster.findOne({
      modelIdentifier: "newsdata-api",
      isActive: true
    });

    console.log("CONFIG:", config);

    // ❌ Config missing
    if (!config) {
      return res.status(500).json({ error: "Config NOT FOUND in DB" });
    }

    // 🔥 STEP 2: Get API Key (DIRECT)
    const apiKey = config.apiConfig?.apiKey;

    console.log("API KEY:", apiKey);

    if (!apiKey) {
      return res.status(500).json({ error: "API KEY MISSING" });
    }

    // ❌ Endpoint missing
    if (!config.apiConfig?.endpoint) {
      return res.status(500).json({ error: "ENDPOINT MISSING" });
    }

    // 🔥 STEP 3: Params
    const {
      language = "en",
      category = "top",
      country = "in"
    } = req.query;

    // 🔥 STEP 4: Call News API
    const response = await axios.get(config.apiConfig.endpoint, {
      params: {
        apikey: apiKey, // ✅ IMPORTANT
        language,
        category,
        country
      },
      timeout: 10000
    });

    console.log("✅ NEWS API SUCCESS");

    // 🔥 SAME FORMAT for Flutter
    res.json(response.data);

  } catch (error) {
    console.error("❌ FULL ERROR:", error);
    console.error("❌ API ERROR:", error.response?.data);

    res.status(500).json({
      error: "Failed to fetch news",
      details: error.response?.data || error.message
    });
  }
});

// ======================
// ✅ SAVE NEWS (UNCHANGED)
// ======================
router.post("/save-batch", async (req, res) => {
  try {
    const { inputs, articles } = req.body;

    // 🔥 Generate Query ID
    const counter = await Counter.findOneAndUpdate(
      { id: "newsQueryId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );

    const currentQueryId = counter.seq.toString();

    // 🔥 Save Input
    const newInput = new NewsInput({
      queryId: currentQueryId,
      ...inputs
    });

    await newInput.save();

    // 🔥 Save Articles
    const outputDocs = articles.map(article => ({
      queryId: currentQueryId,
      article_id: article.articleid || "",
      title: article.title || "",
      link: article.link || "",
      description: article.description || "",
      keywords: Array.isArray(article.keywords) ? article.keywords.join(", ") : "",
      creator: Array.isArray(article.creator) ? article.creator.join(", ") : "",
      image_url: article.imageurl || "",
      pubDate: article.pubdate || "",
      pubDateTZ: article.pubdatetz || "",
      source_id: article.sourceid || "",
      source_url: article.sourceurl || "",
      source_icon: article.sourceicon || "",
      source_priority: article.sourcepriority !== undefined
        ? article.sourcepriority.toString()
        : "0",
      country: Array.isArray(article.country) ? article.country.join(", ") : "",
      category: Array.isArray(article.category) ? article.category.join(", ") : "",
      language: article.language || "",
      content: "",
      video_url: "",
      ai_tag: "",
      sentiment: "",
      ai_summary: "",
      duplicate: article.duplicate ? "true" : "false"
    }));

    if (outputDocs.length > 0) {
      await NewsOutput.insertMany(outputDocs);
    }

    res.json({
      success: true,
      count: outputDocs.length,
      queryId: currentQueryId
    });

  } catch (error) {
    console.error("❌ SAVE ERROR:", error);
    res.status(500).json({ error: "Failed to save news data" });
  }
});

// ======================
// ✅ AI GENERATE (FIXED - LLM MASTER)
// ======================
router.post("/ai/generate", async (req, res) => {
  console.log("AI ROUTE HIT: /api/news/ai/generate");
  console.log("AI ROUTE BODY:", JSON.stringify(req.body, null, 2));

  try {
    const { prompt, temperature = 0.7 } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    // 🔥 Fetch ALL models, sorted by preference
    const models = await LlmLimitsMaster
      .find({
        "conversionType.from": "text",
        "conversionType.to": "text",
        isActive: true
      })
      .select("+apiKeyEncrypted")
      .sort({ preference: -1 });

    if (!models || models.length === 0) {
      console.error("❌ No active text→text models found");
      return res.status(500).json({
        error: "No active text→text models found"
      });
    }

    // 🔥 Find first model with valid API key
    let model = null;
    for (const m of models) {
      try {
        const apiKey = m.getApiKey();
        if (apiKey) {
          model = m;
          break;
        }
      } catch (err) {
        console.log(`⚠️ Model ${m.modelIdentifier} failed to decrypt:`, err.message);
        continue;
      }
    }

    if (!model) {
      console.error("❌ No model with valid API key found");
      return res.status(500).json({
        error: "No model with valid API key found"
      });
    }

    // 🔥 Decrypt API key
    let apiKey;
    try {
      apiKey = model.getApiKey();
    } catch (err) {
      console.error("❌ Failed to decrypt API key:", err.message);
      return res.status(500).json({
        error: "Failed to decrypt API key"
      });
    }

    if (!apiKey) {
      console.error("❌ API key is empty");
      return res.status(500).json({
        error: "API key missing"
      });
    }

    // 🔥 Get provider from apiType
    const provider = (model.apiType || "").toLowerCase();

    console.log("✅ SELECTED MODEL:", model?.modelIdentifier);
    console.log("✅ PROVIDER:", provider);
    console.log("✅ Endpoint:", model.apiConfig?.endpoint);

    // 🔥 Get endpoint from model config
    const BASE_URL = model.apiConfig?.endpoint;
    if (!BASE_URL) {
      console.error("❌ Endpoint missing in model config");
      return res.status(500).json({
        error: "Endpoint missing in model configuration"
      });
    }

    // 🔥 Prepare headers with auth
    const headers = {
      "Content-Type": "application/json",
      ...(model.apiConfig?.headers || {}),
      Authorization: `Bearer ${apiKey}`
    };

    // 🔥 Prepare request body based on provider type
    let requestBody = {};

    if (provider === "ollama") {
      // Ollama format
      requestBody = {
        model: model.modelIdentifier,
        messages: [
          {
            role: "user",
            content: prompt
          }
        ],
        stream: false,
        options: {
          temperature: temperature,
          num_predict: 200
        }
      };
    } else {
      // OpenAI/Groq/OpenAI-compatible format
      requestBody = {
        model: model.modelIdentifier,
        messages: [
          {
            role: "system",
            content: "You are a helpful news analysis assistant. Provide concise, accurate responses."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        temperature: temperature,
        max_tokens: 200,
        stream: false
      };
    }

    console.log("📤 Sending request to:", BASE_URL);
    console.log("📤 Headers:", JSON.stringify(headers, null, 2));
    console.log("📤 Body:", JSON.stringify(requestBody, null, 2));

    // 🔥 Make the API call
    const response = await axios.post(BASE_URL, requestBody, {
      headers: headers,
      timeout: 60000
    });
    
    console.log("✅ AI Response received");
    console.log("📥 Response data:", JSON.stringify(response.data, null, 2));

    // 🔥 Extract content based on provider/response format
    let content = null;
    
    if (provider === "ollama") {
      content = response.data?.message?.content;
    } else {
      content = response.data?.choices?.[0]?.message?.content;
    }

    console.log("📝 Extracted content:", content);

    // 🔥 Fallback for invalid/short responses
    if (!content || content.trim().length < 20 || content === "Okay") {
      console.log("⚠️ Response too short or invalid, using fallback");
      return res.json({
        choices: [
          {
            message: {
              content: "Impact Analysis unavailable ||| Quick Action unavailable"
            }
          }
        ]
      });
    }

    // ✅ Final response in OpenAI-compatible format for Flutter
    res.json({
      choices: [
        {
          message: {
            content: content.trim()
          }
        }
      ]
    });

  } catch (error) {
    console.error("❌ AI ERROR DETAILS:");
    console.error("- Message:", error.message);
    console.error("- Response data:", error.response?.data);
    console.error("- Status:", error.response?.status);
    console.error("- Headers:", error.response?.headers);

    // Always return a graceful fallback, never crash
    res.json({
      choices: [
        {
          message: {
            content: "Impact Analysis unavailable ||| Quick Action unavailable"
          }
        }
      ]
    });
  }
});

module.exports = router;
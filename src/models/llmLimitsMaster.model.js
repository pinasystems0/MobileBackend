// src/models/llmLimitsMaster.model.js
// Master table that drives ALL AI conversions.
// Each document = one model that handles a specific from->to conversion.
// The route picks the highest-preference active document for each pair.
//
// ── Encrypted API key ─────────────────────────────────────────────────────────
// apiKeyEncrypted stores AES-256-GCM ciphertext — excluded from queries by
// default (select: false). Must .select("+apiKeyEncrypted") to read it.
//
// Write:   doc.setApiKey("sk-live-abc123");  await doc.save();
// Read:    const doc = await LlmLimitsMaster.findOne({...}).select("+apiKeyEncrypted");
//          const key = doc.getApiKey();
// Check:   doc.hasApiKey()    ← no .select needed
//
// Sightengine (two keys) — store as JSON string:
//   doc.setApiKey(JSON.stringify({ user: "643631293", secret: "fxwZ..." }));

"use strict";
const mongoose = require("mongoose");
const crypto   = require("crypto");
const { Schema } = mongoose;

// ── AES-256-GCM helpers ───────────────────────────────────────────────────────
const ALGORITHM = "aes-256-gcm";

function getEncryptionKey() {
  const hex = process.env.LLM_MASTER_ENCRYPTION_KEY || "";
  if (hex.length !== 64) {
    console.warn(
      "[llmLimitsMaster] LLM_MASTER_ENCRYPTION_KEY missing or not 64 hex chars. " +
      "setApiKey/getApiKey will not work. " +
      "Generate: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\""
    );
    return null;
  }
  return Buffer.from(hex, "hex");
}

function encrypt(plaintext) {
  const key = getEncryptionKey();
  if (!key) throw new Error("LLM_MASTER_ENCRYPTION_KEY is not configured.");
  const iv        = crypto.randomBytes(16);
  const cipher    = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag   = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

function decrypt(stored) {
  const key = getEncryptionKey();
  if (!key || !stored || typeof stored !== "string") return null;
  const parts = stored.split(":");
  if (parts.length !== 3) return null;
  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(parts[0], "hex"));
    decipher.setAuthTag(Buffer.from(parts[1], "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[2], "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

// ── Schema ────────────────────────────────────────────────────────────────────
const LlmLimitsMasterSchema = new Schema(
  {
    // ── Provider identity ─────────────────────────────────────────────────
    companyName:     { type: String, required: true, trim: true },
    llmName:         { type: String, required: true, trim: true },
    version:         { type: String, trim: true },
    modelIdentifier: { type: String, required: true, trim: true },

    // Business/access classification (NOT the protocol — that's in apiConfig.method)
    apiType: {
      type:    String,
      enum:    ["free", "paid", "freemium", "pipeline", "local"],
      default: "paid",
    },

    // Billing unit
    pricingModel: {
      type:    String,
      enum:    [
        "free", "per-token", "per-image", "per-video",
        "per-second", "per-minute", "per-request",
        "per-operation", "flat-rate", "hybrid",
      ],
      default: "per-request",
    },

    // ── Conversion type ───────────────────────────────────────────────────
    // image/video and analysis are for Sightengine deepfake/content detection
    conversionType: {
      from: {
        type:     String,
        enum:     ["text", "image", "audio", "video", "image/video", "news"],
        required: true,
      },
      to: {
        type:     String,
        enum:     ["text", "image", "audio", "video", "analysis", "news"],
        required: true,
      },
    },

    // ── Selection ─────────────────────────────────────────────────────────
    preference: { type: Number, default: 5, min: 1, max: 10 },
    isActive:   { type: Boolean, default: true },

    // ── API config ────────────────────────────────────────────────────────
    apiConfig: {
      endpoint:       { type: String, trim: true },
      method:         { type: String, default: "POST" },
      requiresApiKey: { type: Boolean, default: true },
      // Env var name(s) — comma-separated for multi-key (e.g. Sightengine)
      apiKeyName:     { type: String },
      headers:        { type: Schema.Types.Mixed, default: {} },
      apiKey: {type: String,default: null},
    },

    // ── Encrypted API key ─────────────────────────────────────────────────
    // Format: "<iv_hex>:<authTag_hex>:<ciphertext_hex>"
    // Multi-key APIs: store JSON.stringify({ user, secret })
    apiKeyEncrypted: { type: String, default: null, select: false },

    // ── Cost tracking ─────────────────────────────────────────────────────
    costInINR: {
      inputCostPer1M:     { type: Number, default: 0 },
      outputCostPer1M:    { type: Number, default: 0 },
      conversionRate:     { type: Number, default: 83 },
      flatCostPerRequest: { type: Number, default: 0 },
      costFormula:        { type: String },
    },

    // ── File / input limits ───────────────────────────────────────────────
    fileLimits: {
      maxFileSize:      { type: Number, default: 0 },   // MB
      maxImages:        { type: Number, default: 0 },
      maxAudioDuration: { type: Number, default: 0 },   // seconds
      supportedFormats: [{ type: String }],
    },

    // ── Recommended limits ────────────────────────────────────────────────
    recommended: {
      maxInputChars:   { type: Number, default: 0 },
      maxOutputTokens: { type: Number, default: 0 },
      maxImages:       { type: Number, default: 0 },
      maxFileSize:     { type: Number, default: 0 },
    },

    // ── Rate limits ───────────────────────────────────────────────────────
    rateLimits: {
      requestsPerMinute: { type: Number, default: null },
      requestsPerDay:    { type: Number, default: null },
      tokensPerMinute:   { type: Number, default: null },
    },

    // ── Model capacity ────────────────────────────────────────────────────
    contextWindow:    { type: Number, default: 0 },
    maxOutputTokens:  { type: Number, default: 0 },

    // ── Features ─────────────────────────────────────────────────────────
    features: {
      supportsStreaming:       { type: Boolean, default: false },
      supportsVision:          { type: Boolean, default: false },
      supportsAudio:           { type: Boolean, default: false },
      supportsFunctionCalling: { type: Boolean, default: false },
    },

    // ── ITERATIONS ────────────────────────────────────────────────────────
    // Max retries / fallback attempts per input modality.
    //   text=4  image=3  audio=6  video=5
    iterations: {
      text:  { type: Number, default: 4 },
      image: { type: Number, default: 3 },
      audio: { type: Number, default: 6 },
      video: { type: Number, default: 5 },
    },

    // ── CONVERSION RATIO ─────────────────────────────────────────────────
    // How input units map to tokens:
    //   4 characters  = 1 token
    //   1 image       = 511 tokens  (flat)
    //   1 audio sec   = 32 tokens
    //   1 video sec   = 263 tokens
    conversionRatio: {
      textCharsPerToken:    { type: Number, default: 4   },
      imageTokensPerImage:  { type: Number, default: 511 },
      audioTokensPerSecond: { type: Number, default: 32  },
      videoTokensPerSecond: { type: Number, default: 263 },
    },

    // ── FIXED TOKENS ──────────────────────────────────────────────────────
    // Constant overhead (system prompt, formatting) added to every request.
    fixedTokens: { type: Number, default: 85 },

    // ── RAG COST ──────────────────────────────────────────────────────────
    // Reserved — empty for now.
    ragCost: {
      costPerQuery:    { type: Number, default: 0 },
      costPerDocument: { type: Number, default: 0 },
      notes:           { type: String, default: "" },
    },

    // ── Token calculation metadata ────────────────────────────────────────
    tokenCalculation: {
      method:      { type: String },
      formula:     { type: String },
      description: { type: String },
    },

    // ── Audit ─────────────────────────────────────────────────────────────
    lastUpdatedBy: {
      userId:    { type: String, default: null },
      username:  { type: String, default: "system" },
      email:     { type: String, default: "admin@example.com" },
      updatedAt: { type: Date,   default: () => new Date() },
    },
    notes:       { type: String },
    lastUpdated: { type: Date, default: () => new Date() },
  },
  {
    timestamps: true,
    collection: "llm_limits_master",
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────
LlmLimitsMasterSchema.index(
  { "conversionType.from": 1, "conversionType.to": 1, preference: -1 },
  { name: "conversion_preference" }
);
LlmLimitsMasterSchema.index({ isActive: 1 });
LlmLimitsMasterSchema.index({ modelIdentifier: 1 });

// ── Statics ───────────────────────────────────────────────────────────────────

LlmLimitsMasterSchema.statics.findByConversion = function (from, to) {
  return this.find({ "conversionType.from": from, "conversionType.to": to, isActive: true })
    .sort({ preference: -1 });
};

LlmLimitsMasterSchema.statics.findByConversionWithKey = function (from, to) {
  return this.find({ "conversionType.from": from, "conversionType.to": to, isActive: true })
    .select("+apiKeyEncrypted")
    .sort({ preference: -1 });
};

// ── Instance methods ──────────────────────────────────────────────────────────

LlmLimitsMasterSchema.methods.setApiKey = function (plaintext) {
  if (!plaintext || typeof plaintext !== "string") {
    throw new Error("setApiKey: key must be a non-empty string.");
  }
  this.apiKeyEncrypted = encrypt(plaintext.trim());
};

LlmLimitsMasterSchema.methods.getApiKey = function () {
  return decrypt(this.apiKeyEncrypted);
};

LlmLimitsMasterSchema.methods.hasApiKey = function () {
  return Boolean(this.apiKeyEncrypted);
};

/**
 * Calculate request cost in INR.
 */
LlmLimitsMasterSchema.methods.calculateCostINR = function (inputTokens = 0, outputTokens = 0) {
  const c    = this.costInINR || {};
  const rate = c.conversionRate || 83;
  if (c.flatCostPerRequest) {
    return { totalINR: c.flatCostPerRequest, formula: c.costFormula || "flat" };
  }
  const inputCost  = (inputTokens  / 1_000_000) * (c.inputCostPer1M  || 0) * rate;
  const outputCost = (outputTokens / 1_000_000) * (c.outputCostPer1M || 0) * rate;
  return { inputCostINR: inputCost, outputCostINR: outputCost, totalINR: inputCost + outputCost };
};

/**
 * Convert raw input units → token count.
 * Uses this model's conversionRatio + fixedTokens.
 *
 * @param {{ chars?: number, images?: number, audioSecs?: number, videoSecs?: number }} opts
 * @returns {{ textTokens, imageTokens, audioTokens, videoTokens, fixedTokens, total }}
 *
 * Example:
 *   model.toTokens({ chars: 800, images: 2, audioSecs: 30 })
 *   // { textTokens:200, imageTokens:1022, audioTokens:960, videoTokens:0, fixedTokens:85, total:2267 }
 */
LlmLimitsMasterSchema.methods.toTokens = function ({
  chars = 0, images = 0, audioSecs = 0, videoSecs = 0,
} = {}) {
  const r           = this.conversionRatio || {};
  const textTokens  = Math.ceil(chars     / (r.textCharsPerToken    || 4));
  const imageTokens = Math.ceil(images    * (r.imageTokensPerImage  || 511));
  const audioTokens = Math.ceil(audioSecs * (r.audioTokensPerSecond || 32));
  const videoTokens = Math.ceil(videoSecs * (r.videoTokensPerSecond || 263));
  const fixed       = this.fixedTokens ?? 85;
  return {
    textTokens, imageTokens, audioTokens, videoTokens,
    fixedTokens: fixed,
    total: textTokens + imageTokens + audioTokens + videoTokens + fixed,
  };
};

const LlmLimitsMaster =
  mongoose.models.LlmLimitsMaster ||
  mongoose.model("LlmLimitsMaster", LlmLimitsMasterSchema);

module.exports = LlmLimitsMaster;
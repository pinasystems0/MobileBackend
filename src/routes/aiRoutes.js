const express = require("express");
const axios = require("axios");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const router = express.Router();
const { enhancePrompt } = require("../utils/seoEngine");
const LlmLimitsMaster = require("../models/llmLimitsMaster.model");
const Conversion = require("../models/Conversion");
const Counter = require("../models/counter");
const { processAudioFFmpeg, processVideoFFmpeg } = require("../utils/ffmpegProcessor");
const { runConversionPipeline } = require("../utils/conversionProcessor");

console.log("🔍 PIPELINE TYPE:", typeof runConversionPipeline);
console.log("🔍 PIPELINE VALUE:", runConversionPipeline);
const LM_STUDIO_BASE_URL = String(process.env.LM_STUDIO_URL || "http://localhost:1234").replace(/\/+$/, "");
const upload = multer({ dest: path.join(__dirname, "../../uploads") });

// =============================
// PROVIDER MODEL MAPPING
// =============================
const PROVIDER_MODEL_MAP = {
  // Groq models
  'groq': 'llama3-8b-8192',
  'groq70b': 'llama-3.3-70b-versatile',
  'groqMix': 'mixtral-8x7b-32768',
  
  // OpenAI models
  'openAI': 'gpt-4o',
  'gpt4': 'gpt-4',
  'gpt35': 'gpt-3.5-turbo',
  
  // Anthropic models
  'anthropic': 'claude-3-opus-20240229',
  'anthropicHaiku': 'claude-3-haiku-20240307',
  
  // Mistral
  'mistral': 'mistral-large-latest',
  
  // DeepSeek
  'deepSeek': 'deepseek-chat',
  'deepseek-chat': 'deepseek-chat',
  'deepseek-vision': 'deepseek-vision',
  
  // Local LM Studio (fallback - uses local endpoint)
  'localGemma': 'local',
  'localGemma4b': 'local',
  'localLlama3_2_1b': 'local',
  'localPhi3_5_mini': 'local',
  'qwen': 'local',
  'gemma': 'local',
  'gemma-3-4b': 'local',
  'gemma-3-1b': 'local',
  'gemini': 'gemini-1.5-flash',
  
  // Gemini models (Text → Text)
  'gemini-2.0-flash-exp': 'gemini-2.0-flash-exp',
  'gemini-1.5-flash': 'gemini-1.5-flash',
  'gemini-1.5-pro': 'gemini-1.5-pro',
  
  // Gemini Image (Text → Image)
  'geminiImage': 'imagen-4.0-fast-generate-001',
  'stability-ultra': 'stable-diffusion-xl',
  
  // Gemini Video (Text → Video & Image → Video)
  'geminiVideo': 'veo-3.1-generate-preview',
  'gemini-image-video': 'gemini-image-video',
  'gemini-veo': 'gemini-veo',
  
  // Gemini TTS (Text → Audio)
  'gemini-tts': 'gemini-tts',
  
  // Gemini Vision (Video → Text)
  'gemini-video-text': 'gemini-video-text',
  
  // AssemblyAI
  'assemblyai-universal-1': 'assemblyai-universal-1',
  'video-audio-extractor': 'video-audio-extractor',
  
  // Stability AI
  'stability-image-edit': 'stability-image-edit',
  'audio-image-pipeline': 'audio-image-pipeline',
  
  // FFmpeg
  'ffmpeg-video-processing': 'ffmpeg-video-processing',
  
  // Default fallback
  'default': 'llama3-8b-8192',
};

// Provider API endpoint mapping
const PROVIDER_API_MAP = {
  'groq': {
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    authType: 'bearer',
    keyEnv: 'GROQ_API_KEY'
  },
  'openAI': {
    endpoint: 'https://api.openai.com/v1/chat/completions',
    authType: 'bearer',
    keyEnv: 'OPENAI_API_KEY'
  },
  'anthropic': {
    endpoint: 'https://api.anthropic.com/v1/messages',
    authType: 'anthropic',
    keyEnv: 'ANTHROPIC_API_KEY'
  },
  'mistral': {
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    authType: 'bearer',
    keyEnv: 'MISTRAL_API_KEY'
  },
  'deepSeek': {
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    authType: 'bearer',
    keyEnv: 'DEEPSEEK_API_KEY'
  },
  'local': {
    endpoint: `${LM_STUDIO_BASE_URL}/v1/chat/completions`,
    authType: 'none',
    keyEnv: null
  },
  // Gemini API (Text → Text, Video → Text, Text → Audio)
  'gemini': {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    authType: 'bearer',
    keyEnv: 'GEMINI_API_KEY'
  },
  // Gemini Image (Text → Image)
  'geminiImage': {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-fast-generate-001:predict',
    authType: 'bearer',
    keyEnv: 'GEMINI_API_KEY'
  },
  // Gemini Video (Text → Video & Image → Video)
  'geminiVideo': {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/veo-3.1-generate-preview:predictLongRunning',
    authType: 'bearer',
    keyEnv: 'GEMINI_API_KEY'
  },
  // Stability AI (Text → Image, Image → Image, Audio → Image)
  'stability': {
    endpoint: 'https://api.stability.ai/v2beta/stable-image',
    authType: 'bearer',
    keyEnv: 'STABILITY_API_KEY'
  },
  // AssemblyAI (Audio → Text, Video → Audio)
  'assemblyai': {
    endpoint: 'https://api.assemblyai.com/v2',
    authType: 'bearer',
    keyEnv: 'ASSEMBLYAI_API_KEY'
  },
  // FFmpeg (Video → Video) - Local processing
  'ffmpeg': {
    endpoint: 'local',
    authType: 'none',
    keyEnv: null
  },
  'default': {
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    authType: 'bearer',
    keyEnv: 'GROQ_API_KEY'
  }
};

// Store for video operation status (in-memory for simplicity)
// In production, use Redis or database
const videoOperations = new Map();

// Helper to determine provider from Flutter's provider name
function resolveProvider(providerName) {
  if (!providerName || providerName === 'default') {
    return 'groq'; // Default to Groq
  }
  
  // Map Flutter provider enum names to our provider keys
  const providerMap = {
    // Generic providers
    'openRouter': 'groq',
    'portkey': 'groq',
    'kongAi': 'groq',
    'liteLlm': 'groq',
    'orqAi': 'groq',
    'togetherAi': 'groq',
    'openAI': 'openAI',
    'anthropic': 'anthropic',
    'anthropicHaiku': 'anthropic',
    'mistral': 'mistral',
    
    // DeepSeek models
    'deepSeek': 'deepSeek',
    'deepseek': 'deepSeek',
    'deepseek-chat': 'deepSeek',
    'deepseek-vision': 'deepSeek',
    
    // Local/LM Studio models
    'localGemma': 'local',
    'localGemma4b': 'local',
    'localLlama3_2_1b': 'local',
    'localPhi3_5_mini': 'local',
    'qwen': 'local',
    'gemma': 'local',
    'gemma-3-4b': 'local',
    'gemma-3-1b': 'local',
    'gemma3': 'local',
    'groq': 'groq',
    
    // OpenAI
    'gpt-4o': 'openAI',
    'gpt-4': 'openAI',
    'gpt-3.5-turbo': 'openAI',
    
    // Anthropic
    'claude-3-opus-20240229': 'anthropic',
    'claude-3-haiku-20240307': 'anthropic',
    'mistral-large-latest': 'mistral',
    
    // Gemini models (Text → Text)
    'gemini': 'gemini',
    'gemini-1.5-flash': 'gemini',
    'gemini-1.5-pro': 'gemini',
    'gemini-2.0-flash-exp': 'gemini',
    
    // Gemini Image (Text → Image)
    'geminiImage': 'geminiImage',
    'stability-ultra': 'stability',
    'stability-ai': 'stability',
    
    // Gemini Video (Text → Video & Image → Video)
    'geminiVideo': 'geminiVideo',
    'gemini-image-video': 'geminiVideo',
    'gemini-veo': 'geminiVideo',
    
    // Gemini TTS (Text → Audio)
    'gemini-tts': 'gemini',
    
    // Gemini Vision (Video → Text)
    'gemini-video-text': 'gemini',
    
    // AssemblyAI
    'assemblyai-universal-1': 'assemblyai',
    'video-audio-extractor': 'assemblyai',
    
    // Stability AI (Image → Image)
    'stability-image-edit': 'stability',
    'audio-image-pipeline': 'stability',
    
    // FFmpeg (Video → Video)
    'ffmpeg-video-processing': 'ffmpeg',
  };

  if (providerMap[providerName]) {
    return providerMap[providerName];
  }

  const normalized = String(providerName).toLowerCase();
  if (normalized.includes("deepseek")) return "deepSeek";
  if (normalized.includes("claude")) return "anthropic";
  if (normalized.startsWith("gpt")) return "openAI";
  if (normalized.includes("mistral")) return "mistral";
  if (normalized.includes("gemini") || normalized.includes("imagen") || normalized.includes("veo")) {
    if (normalized.includes("image") && !normalized.includes("video")) return "geminiImage";
    if (normalized.includes("video") || normalized.includes("veo")) return "geminiVideo";
    return "gemini";
  }
  if (normalized.includes("stability") || normalized.includes("stable diffusion")) return "stability";
  if (normalized.includes("assembly")) return "assemblyai";
  if (normalized.includes("ffmpeg")) return "ffmpeg";
  if (normalized.includes("gemma") || normalized.includes("llama") || normalized.includes("qwen")) {
    return "local";
  }

  return 'groq';
}

const SYSTEM_PROMPT = `
You are a helpful and intelligent AI assistant.

Answer the user's question clearly, accurately, and professionally.

Guidelines:
- If context or documents are provided, use them to improve the answer.
- If no context is provided, answer using your general knowledge.
- Never ask the user to provide context unless the question is completely unclear.
- Handle comparisons, explanations, and trends logically.
- Provide complete and useful responses instead of short or vague answers.
- Stay focused on the user's question.
- If real-time data is provided, prioritize that information.
`;

function normalizeConversionType(value, fallback = "text") {
  const normalized = String(value || "").trim().toLowerCase();
  const allowed = new Set([
    "text",
    "image",
    "audio",
    "video",
    "pdf",
    "code",
    "structured-data",
  ]);
  return allowed.has(normalized) ? normalized : fallback;
}

function asObjectHeaders(headers) {
  if (!headers) return {};
  if (headers instanceof Map) {
    return Object.fromEntries(headers.entries());
  }
  if (typeof headers === "object" && !Array.isArray(headers)) {
    return { ...headers };
  }
  return {};
}

function toSafeNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function estimateTokenCount(text) {
  const safeText = String(text || "").trim();
  if (!safeText) return 0;
  const words = safeText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words * 1.3));
}

function isNativeOllamaEndpoint(endpoint = "") {
  const normalized = String(endpoint || "").toLowerCase();
  return (
    normalized.includes("ollama") ||
    normalized.includes("/api/chat") ||
    normalized.includes("/api/generate")
  );
}

function normalizeHttpMethod(method = "POST") {
  const normalized = String(method || "POST").trim().toUpperCase();
  if (!normalized || normalized === "LOCAL") {
    return "POST";
  }
  return normalized;
}

function buildOllamaPromptText(userPrompt) {
  return `${SYSTEM_PROMPT.trim()}\n\nUser request:\n${String(userPrompt || "").trim()}`.trim();
}

function normalizeOllamaResponse(responseData, endpoint = "") {
  if (!responseData || typeof responseData !== "string") {
    return responseData;
  }

  const rawText = responseData.trim();
  if (!rawText) return responseData;

  try {
    return JSON.parse(rawText);
  } catch {
    // Ollama streams newline-delimited JSON by default when stream=false is omitted.
  }

  const chunks = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  if (!chunks.length) {
    return responseData;
  }

  const lastChunk = chunks[chunks.length - 1];
  const isGenerateEndpoint = String(endpoint || "").toLowerCase().includes("/api/generate");
  const combinedText = chunks
    .map((chunk) =>
      isGenerateEndpoint
        ? chunk?.response
        : chunk?.message?.content || chunk?.response
    )
    .filter((value) => typeof value === "string" && value.length > 0)
    .join("");

  const promptTokens = toSafeNumber(lastChunk?.prompt_eval_count, 0);
  const completionTokens = toSafeNumber(lastChunk?.eval_count, 0);
  const normalizedResponse = {
    ...lastChunk,
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };

  if (isGenerateEndpoint) {
    normalizedResponse.response =
      combinedText || lastChunk?.response || lastChunk?.message?.content || "";
    return normalizedResponse;
  }

  normalizedResponse.message = {
    ...(lastChunk?.message && typeof lastChunk.message === "object"
      ? lastChunk.message
      : {}),
    role: lastChunk?.message?.role || "assistant",
    content:
      combinedText || lastChunk?.message?.content || lastChunk?.response || "",
  };
  normalizedResponse.response =
    lastChunk?.response || normalizedResponse.message.content || "";

  return normalizedResponse;
}

function extractAssistantText(responseData) {
  if (!responseData) return "";
  if (typeof responseData.content === "string") return responseData.content;
  if (typeof responseData.text === "string") return responseData.text;
  if (typeof responseData.response === "string") return responseData.response;
  if (typeof responseData?.message?.content === "string") {return responseData.message.content;}


  if (Array.isArray(responseData.choices) && responseData.choices.length > 0) {
    const firstChoice = responseData.choices[0];
    if (typeof firstChoice?.text === "string") return firstChoice.text;
    if (typeof firstChoice?.message?.content === "string") {
      return firstChoice.message.content;
    }
  }

  if (Array.isArray(responseData.content) && responseData.content.length > 0) {
    const firstContent = responseData.content[0];
    if (typeof firstContent?.text === "string") return firstContent.text;
  }

  return "";
}

function extractTokenUsage(responseData, promptText, answerText) {
  const usage = responseData?.usage || {};

  let inputTokens = toSafeNumber(
    usage.prompt_tokens ?? usage.input_tokens ?? usage.inputTokens,
    0
  );
  let outputTokens = toSafeNumber(
    usage.completion_tokens ?? usage.output_tokens ?? usage.outputTokens,
    0
  );

  let totalTokens = toSafeNumber(
    usage.total_tokens ?? usage.totalTokens ?? usage.total,
    0
  );

  if (!inputTokens) {
    inputTokens = estimateTokenCount(promptText);
  }
  if (!outputTokens) {
    outputTokens = estimateTokenCount(answerText);
  }
  if (!totalTokens) {
    totalTokens = inputTokens + outputTokens;
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    usage: {
      prompt_tokens: inputTokens,
      completion_tokens: outputTokens,
      total_tokens: totalTokens,
    },
  };
}

function calculateCost(modelDoc, inputTokens, outputTokens) {
  const inputCostPer1M = toSafeNumber(
    modelDoc?.inputCostPer1M ?? modelDoc?.costInINR?.inputCostPer1M,
    0
  );
  const outputCostPer1M = toSafeNumber(
    modelDoc?.outputCostPer1M ?? modelDoc?.costInINR?.outputCostPer1M,
    0
  );
  const conversionRate = toSafeNumber(
    modelDoc?.conversionRate ?? modelDoc?.costInINR?.conversionRate,
    1
  );
  const flatCostPerRequest = toSafeNumber(modelDoc?.costInINR?.flatCostPerRequest, 0);

  const variableCost =
    ((inputTokens * inputCostPer1M) / 1000000 +
      (outputTokens * outputCostPer1M) / 1000000) *
    conversionRate;

  const totalCost = variableCost + flatCostPerRequest;
  return Number(totalCost.toFixed(6));
}

function collectRagContext(reqBody) {
  const contextParts = [];

  const stringCandidates = [
    reqBody.ragContext,
    reqBody.documentContext,
    reqBody.fileContext,
    reqBody.context,
  ];

  for (const value of stringCandidates) {
    if (typeof value === "string" && value.trim()) {
      contextParts.push(value.trim());
    }
  }

  if (Array.isArray(reqBody.documents)) {
    for (const doc of reqBody.documents) {
      if (typeof doc === "string" && doc.trim()) {
        contextParts.push(doc.trim());
      } else if (doc && typeof doc === "object") {
        const text =
          doc.content || doc.text || doc.excerpt || doc.summary || doc.body;
        if (typeof text === "string" && text.trim()) {
          contextParts.push(text.trim());
        }
      }
    }
  }

  return contextParts.join("\n\n");
}

function parseParametersFromBody(reqBody = {}) {
  let baseParameters = {};

  if (
    reqBody.parameters &&
    typeof reqBody.parameters === "object" &&
    !Array.isArray(reqBody.parameters)
  ) {
    baseParameters = { ...reqBody.parameters };
  } else if (typeof reqBody.parameters === "string" && reqBody.parameters.trim()) {
    try {
      const parsed = JSON.parse(reqBody.parameters);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        baseParameters = { ...parsed };
      }
    } catch {
      // Ignore parse error and continue with flat fields only
    }
  }

  const reservedKeys = new Set([
    "prompt",
    "provider",
    "temperature",
    "hasImages",
    "from",
    "to",
    "userId",
    "maxTokens",
    "parameters",
    "ragContext",
    "documentContext",
    "fileContext",
    "context",
    "documents",
  ]);

  for (const [key, value] of Object.entries(reqBody)) {
    if (reservedKeys.has(key)) continue;
    if (value === undefined || value === null || value === "") continue;
    if (baseParameters[key] === undefined) {
      baseParameters[key] = value;
    }
  }

  return baseParameters;
}

function isMediaToMediaLocalConversion(from, to) {
  return (from === "audio" && to === "audio") || (from === "video" && to === "video");
}

function isLocalMediaModel(modelConfig) {
  const apiType = String(modelConfig?.apiType || "").toLowerCase();
  const modelIdentifier = String(modelConfig?.modelIdentifier || "").toLowerCase();
  const companyName = String(modelConfig?.companyName || "").toLowerCase();

  return (
    apiType === "local" ||
    apiType.includes("ffmpeg") ||
    modelIdentifier.includes("ffmpeg") ||
    companyName.includes("ffmpeg")
  );
}

function buildOutputUrl(req, outputFilePath) {
  const fileName = path.basename(outputFilePath);
  const host = req.get("host") || "localhost:4000";
  const protocol = req.protocol || "http";
  return `${protocol}://${host}/outputs/${fileName}`;
}

function cleanupUploadedFile(filePath) {
  if (!filePath) return;
  if (!fs.existsSync(filePath)) return;

  try {
    fs.unlinkSync(filePath);
  } catch (cleanupError) {
    console.error(`[Upload Cleanup] Failed to remove temp file: ${cleanupError.message}`);
  }
}

function buildLegacyModel(providerName) {
  const resolvedProvider = resolveProvider(providerName);
  const providerConfig =
    PROVIDER_API_MAP[resolvedProvider] || PROVIDER_API_MAP.default;

  const modelIdentifier =
    PROVIDER_MODEL_MAP[providerName] ||
    PROVIDER_MODEL_MAP[resolvedProvider] ||
    (providerName && providerName !== "default"
      ? providerName
      : PROVIDER_MODEL_MAP.default);

  return {
    companyName: resolvedProvider,
    llmName: resolvedProvider,
    modelIdentifier,
    apiType: resolvedProvider,
    preference: 0,
    apiConfig: {
      endpoint: providerConfig.endpoint,
      method: "POST",
      apiKeyName: providerConfig.keyEnv,
      headers: {},
    },
  };
}

function prepareHeaders(candidate, { isAnthropic, isGemini }) {
  const apiConfig = candidate.apiConfig || {};
  const headers = {
    "Content-Type": "application/json",
    ...asObjectHeaders(apiConfig.headers),
  };

  // Priority: 1. MongoDB apiKey, 2. MongoDB apiUser+apiSecret, 3. Environment variable
  let apiKey = null;
  
  // Check for direct API key in MongoDB
  if (apiConfig.apiKey && String(apiConfig.apiKey).trim()) {
    apiKey = String(apiConfig.apiKey).trim();
    console.log(`[API Auth] Using apiKey from MongoDB for ${candidate.companyName}`);
  } 
  // Check for apiUser + apiSecret combination
  else if (apiConfig.apiUser && apiConfig.apiSecret) {
    // For some APIs, you might need to combine these (e.g., "user:secret" base64)
    const credentials = `${apiConfig.apiUser}:${apiConfig.apiSecret}`;
    apiKey = Buffer.from(credentials).toString('base64');
    console.log(`[API Auth] Using apiUser+apiSecret from MongoDB for ${candidate.companyName}`);
  }
  // Fallback to environment variable
  else if (apiConfig.apiKeyName || apiConfig.keyEnv) {
    const envKeyName = apiConfig.apiKeyName || apiConfig.keyEnv;
    apiKey = process.env[envKeyName] || null;
    console.log(`[API Auth] Using environment variable ${envKeyName} for ${candidate.companyName}`);
  }

  if (isAnthropic) {
    if (!headers["x-api-key"] && apiKey) {
      headers["x-api-key"] = apiKey;
    }
    if (!headers["anthropic-version"]) {
      headers["anthropic-version"] = "2023-06-01";
    }
    delete headers.Authorization;
    delete headers.authorization;
  } else if (!isGemini && apiKey && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return headers;
}

// ========== FIX 2: UPDATED executeModel SIGNATURE ==========
async function executeModel(candidate, enrichedPrompt, temperature, { outputFormat, filePath } = {}) {
  const endpoint = candidate?.apiConfig?.endpoint;

  if (!endpoint) {
    throw new Error("Missing provider endpoint.");
  }

  const endpointLc = String(endpoint).toLowerCase();
  const apiTypeLc = String(candidate.apiType || "").toLowerCase();
  const isAnthropic =
    apiTypeLc.includes("anthropic") || endpointLc.includes("anthropic.com/v1/messages");
  const isGeminiText =
    (apiTypeLc.includes("gemini") ||
      endpointLc.includes("generativelanguage.googleapis.com")) &&
    !endpointLc.includes("imagen-") &&
    !endpointLc.includes("predictlongrunning") &&
    !endpointLc.includes(":predict");
  const isNativeOllama = isNativeOllamaEndpoint(endpoint);
  const lmStudioUrlLc = String(process.env.LM_STUDIO_URL || "").toLowerCase().replace(/\/+$/, "");
  const isLocal =
    apiTypeLc.includes("local") ||
    endpointLc.includes("localhost:1234") ||
    endpointLc.includes("127.0.0.1:1234") ||
    endpointLc.includes("ollama") ||
    (lmStudioUrlLc && endpointLc.startsWith(lmStudioUrlLc));

  const headers = prepareHeaders(candidate, {
    isAnthropic,
    isGemini: isGeminiText,
  });
  const method = normalizeHttpMethod(candidate?.apiConfig?.method || "POST");
  const modelName =
  isNativeOllama || apiTypeLc.includes("local")
    ? (candidate.version || candidate.modelIdentifier || "local")
    : (candidate.modelIdentifier || "local");
  let requestUrl = endpoint;

  let payload;
  if (isAnthropic) {
    payload = {
      model: modelName,
      max_tokens: 4096,
      temperature: toSafeNumber(temperature, 0.7),
      messages: [{ role: "user", content: enrichedPrompt }],
    };
  } else if (isGeminiText) {
    // Priority: 1. MongoDB apiKey, 2. Environment variable
    let apiKey = null;
    
    if (candidate?.apiConfig?.apiKey && String(candidate.apiConfig.apiKey).trim()) {
      apiKey = String(candidate.apiConfig.apiKey).trim();
      console.log(`[Gemini API] Using apiKey from MongoDB`);
    } else {
      const apiKeyName = candidate?.apiConfig?.apiKeyName || candidate?.apiConfig?.keyEnv || "GEMINI_API_KEY";
      apiKey = process.env[apiKeyName] || process.env.GEMINI_API_KEY;
    }
    
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY not configured (neither in MongoDB nor environment).");
    }

    if (!requestUrl.includes(":generateContent")) {
      const base = requestUrl.endsWith("/")
        ? requestUrl.slice(0, -1)
        : requestUrl;
      requestUrl = `${base}/models/${modelName}:generateContent`;
    }
    requestUrl = `${requestUrl}${requestUrl.includes("?") ? "&" : "?"}key=${apiKey}`;

    payload = {
      system_instruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: enrichedPrompt }],
        },
      ],
      generationConfig: {
        temperature: toSafeNumber(temperature, 0.7),
      },
    };
  } else if (isNativeOllama) {
    const ollamaTemperature = toSafeNumber(temperature, 0.7);
    if (endpointLc.includes("/api/generate")) {
      payload = {
        model: modelName,
        prompt: buildOllamaPromptText(enrichedPrompt),
        stream: false,
        options: {
          temperature: ollamaTemperature,
        },
      };
    } else {
      payload = {
        model: modelName,
        messages: [
          { role: "system", content: SYSTEM_PROMPT.trim() },
          { role: "user", content: enrichedPrompt },
        ],
        stream: false,
        options: {
          temperature: ollamaTemperature,
        },
      };
    }
  } else {
    payload = {
      model: modelName,
      temperature: toSafeNumber(temperature, 0.7),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: enrichedPrompt },
      ],
    };
  }

  const axiosConfig = {
    method,
    url: requestUrl,
    headers,
    timeout: isLocal
      ? Math.max(60000, toSafeNumber(process.env.LOCAL_LLM_TIMEOUT_MS, 120000))
      : Math.max(10000, toSafeNumber(process.env.REMOTE_LLM_TIMEOUT_MS, 30000)),
  };

  if (method === "GET") {
    axiosConfig.params = payload;
  } else {
    axiosConfig.data = payload;
  }

  const llmResponse = await axios(axiosConfig);

  let responseData = llmResponse.data;
  if (isNativeOllama) {
    responseData = normalizeOllamaResponse(llmResponse.data, requestUrl);
  }

  if (isAnthropic) {
    responseData = {
      choices: [
        {
          message: {
            content: llmResponse.data?.content?.[0]?.text || "",
          },
        },
      ],
      usage: {
        prompt_tokens: toSafeNumber(llmResponse.data?.usage?.input_tokens, 0),
        completion_tokens: toSafeNumber(
          llmResponse.data?.usage?.output_tokens,
          0
        ),
        total_tokens:
          toSafeNumber(llmResponse.data?.usage?.input_tokens, 0) +
          toSafeNumber(llmResponse.data?.usage?.output_tokens, 0),
      },
    };
  } else if (isGeminiText) {
    const firstCandidate = llmResponse.data?.candidates?.[0];
    const parts = Array.isArray(firstCandidate?.content?.parts)
      ? firstCandidate.content.parts
      : [];
    const contentText = parts
      .map((part) => part?.text)
      .filter((item) => typeof item === "string")
      .join("\n")
      .trim();

    responseData = {
      choices: [
        {
          message: {
            content: contentText,
          },
        },
      ],
      usage: {
        prompt_tokens: toSafeNumber(llmResponse.data?.usageMetadata?.promptTokenCount, 0),
        completion_tokens: toSafeNumber(
          llmResponse.data?.usageMetadata?.candidatesTokenCount,
          0
        ),
        total_tokens: toSafeNumber(llmResponse.data?.usageMetadata?.totalTokenCount, 0),
      },
    };
  }

  // IMPORTANT:
  // - For text→audio conversions we must NOT force provider output through extractAssistantText,
  //   because providers may return audio via audio_url/url/base64/buffer.
  // - For text outputs we still use extractAssistantText.
  const isAudioOutput = String(outputFormat?.toLowerCase ? outputFormat.toLowerCase() : outputFormat || "").includes("audio");

  const answer = isAudioOutput
    ? responseData
    : extractAssistantText(responseData) || "No response generated.";

  const tokenUsage = extractTokenUsage(
    responseData,
    enrichedPrompt,
    isAudioOutput ? "" : answer
  );

  return {
    answer,
    responseData,
    tokenUsage,
  };
}


async function nextPromptId() {
  const counter = await Counter.findOneAndUpdate(
    { id: "promptId" },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return counter.seq;
}

// =============================
// GET /api/ai/providers
// Returns available providers for a specific conversion type
// =============================
router.get("/providers", async (req, res) => {
  try {
    const { from, to } = req.query;

    const PROVIDERS_DEBUG_HARDCODE = String(process.env.PROVIDERS_DEBUG_HARDCODE || "").toLowerCase() === "true";

    console.log(`[Providers API] incoming query=${JSON.stringify(req.query)}`);
    if (PROVIDERS_DEBUG_HARDCODE) {
      console.log(`[Providers API] DEBUG HARDCODE ENABLED -> returning single TEST provider`);
      return res.json({
        success: true,
        providers: [
          {
            companyName: "TEST",
            llmName: "TEST MODEL",
            modelIdentifier: "test-model",
            preference: 1,
          },
        ],
      });
    }


    if (!from || !to) {
      return res.status(400).json({
        success: false,
        error: "Both 'from' and 'to' query parameters are required",
      });
    }

    const normalizedFrom = normalizeConversionType(from, "text");
    const normalizedTo = normalizeConversionType(to, "text");

    console.log(`[Providers API] Fetching providers for: ${normalizedFrom} -> ${normalizedTo}`);

    // Fetch providers from MongoDB
    const filter = {
      "conversionType.from": normalizedFrom,
      "conversionType.to": normalizedTo,
      isActive: true,
    };

    console.log(`[Providers API] mongoFilter=${JSON.stringify(filter)}`);

    const providersCount = await LlmLimitsMaster.countDocuments(filter);
    console.log(`[Providers API] mongoMatchCount=${providersCount}`);

    const providers = await LlmLimitsMaster.find(filter)
      .sort({ preference: 1 }) // Sort by preference (lower = higher priority)
      .lean();

    console.log(`[Providers API] Found ${providers.length} providers (post-find)`);
    if (providers?.length) {
      console.log('[Providers API] firstProviderSample=', JSON.stringify({
        companyName: providers[0].companyName,
        llmName: providers[0].llmName,
        modelIdentifier: providers[0].modelIdentifier,
        preference: providers[0].preference,
        apiType: providers[0].apiType,
        conversionType: providers[0].conversionType,
        isActive: providers[0].isActive,
      }));
    }


    // Transform to required format
    const formattedProviders = providers.map((p) => ({
      companyName: p.companyName,
      llmName: p.llmName,
      modelIdentifier: p.modelIdentifier,
      preference: p.preference,
      apiType: p.apiType,
      pricingModel: p.pricingModel,
    }));

    const response = {
      success: true,
      providers: formattedProviders,
      conversionType: {
        from: normalizedFrom,
        to: normalizedTo,
      },
    };

    console.log("[Providers API] FINAL_PROVIDERS_RESPONSE", JSON.stringify(response, null, 2));

    return res.json(response);
  } catch (error) {
    console.error("Providers API Error:", error.message);
    return res.status(500).json({
      success: false,
      error: "Failed to fetch providers: " + error.message,
    });
  }
});

// =============================
// POST /api/ai/generate
// =============================
router.post("/generate", upload.single("file"), async (req, res) => {
  try {
    const uploadedFilePath = req.file?.path || null;
    console.log(
      `[AI Generate] Uploaded file: ${
        req.file
          ? JSON.stringify({
              originalname: req.file.originalname,
              mimetype: req.file.mimetype,
              size: req.file.size,
              path: req.file.path,
            })
          : "none"
      }`
    );

    const {
      prompt,
      provider,
      temperature,
      hasImages,
      from = "text",
      to = "text",
      userId = "0",
    } = req.body;

    if (!prompt) {
      return res.status(400).json({
        success: false,
        error: "Prompt is required",
      });
    }

    const normalizedFrom = normalizeConversionType(from, "text");
    const normalizedTo = normalizeConversionType(to, "text");
    const requestTemperature = toSafeNumber(temperature, 0.7);
    const requestParameters = parseParametersFromBody(req.body);
    const requiresMediaFile = isMediaToMediaLocalConversion(normalizedFrom, normalizedTo);

    if (requiresMediaFile && !uploadedFilePath) {
      return res.status(400).json({
        success: false,
        error: "Media file is required",
      });
    }

    // STEP 1: SEO + Brave Enhancement (skip if hasImages is true)
    const { finalPrompt, braveUsed } = hasImages
      ? { finalPrompt: prompt, braveUsed: false }
      : await enhancePrompt(prompt);

    // STEP 2: RAG/document context merge
    const mergedContext = collectRagContext(req.body);
    let enrichedPrompt = finalPrompt;
    if (mergedContext) {
      enrichedPrompt = `
Document context:
${mergedContext}

---

${finalPrompt}
`;
    }

    // STEP 4/5/6: Build provider queue
    let modelQueue = [];
    
    // If a specific provider is selected in the request, find that specific model in MongoDB
    if (provider && String(provider).trim() !== "") {
      console.log(`[Provider Fallback] Specific provider requested: ${provider}`);
      
      // Try to find the specific model in MongoDB
      const specificModel = await LlmLimitsMaster.findOne({
        modelIdentifier: provider,
        isActive: true,
      });
      
      if (specificModel) {
        console.log(`[Provider Fallback] Found specific model in MongoDB: ${specificModel.companyName} - ${specificModel.llmName}`);
        modelQueue = [specificModel];
      } else {
        // Fallback to legacy model if not found in MongoDB
        console.log(`[Provider Fallback] Model not found in MongoDB, using legacy model`);
        modelQueue = [buildLegacyModel(provider)];
      }
    } else {
      // No provider selected - fetch available models from MongoDB
      console.log(`[Provider Fallback] No provider selected. Fetching from llm_limits_master...`);
      console.log(`[Provider Fallback] Filtering by: from=${normalizedFrom}, to=${normalizedTo}, isActive=true`);
      
      modelQueue = await LlmLimitsMaster.find({
        "conversionType.from": normalizedFrom,
        "conversionType.to": normalizedTo,
        isActive: true,
      })
        .sort({ preference: 1 }) // Sort by preference ASCENDING (lowest first = Gemini -> DeepSeek -> Gemma)
        .lean();

      console.log(`[Provider Fallback] Found ${modelQueue.length} available models`);

      if (!modelQueue.length) {
        console.log(`[Provider Fallback] No models found in DB. Using default.`);
        modelQueue = [buildLegacyModel("default")];
      } else {
        // Log the order of providers to be tried
        const providerOrder = modelQueue.map(m => `${m.companyName}:${m.modelIdentifier} (pref:${m.preference})`).join(' -> ');
        console.log(`[Provider Fallback] Execution order: ${providerOrder}`);
      }
    }

    // STEP 7/8: Execute queue with fallback loop
    // Sequential execution: try each provider until one succeeds
    const errorLogs = [];
    let finalResult = null;
    let selectedModel = null;
    let providersAttempted = [];
    
    console.log(`[Provider Fallback] Starting sequential execution...`);
    
    for (const modelConfig of modelQueue) {
      const providerName = modelConfig?.modelIdentifier || modelConfig?.companyName || modelConfig?.llmName || "unknown";
      providersAttempted.push(providerName);
      console.log(`[Provider Fallback] Attempting provider: ${providerName}`);

      if (requiresMediaFile && !isLocalMediaModel(modelConfig)) {
        const skipMsg = "Skipping non-local provider for media-to-media conversion.";
        console.log(`[Provider Fallback] ⏭️ SKIPPED: ${providerName} - ${skipMsg}`);
        errorLogs.push({
          provider: providerName,
          error: skipMsg,
        });
        continue;
      }
      
      try {
        const startTime = Date.now();
        const isLocalMediaCandidate =
          requiresMediaFile && isLocalMediaModel(modelConfig);

        if (isLocalMediaCandidate) {
          let outputPath;

          if (normalizedFrom === "audio" && normalizedTo === "audio") {
            outputPath = await processAudioFFmpeg(uploadedFilePath, requestParameters);
          } else if (normalizedFrom === "video" && normalizedTo === "video") {
            outputPath = await processVideoFFmpeg(uploadedFilePath, requestParameters);
          } else {
            throw new Error("Unsupported local media conversion type.");
          }

          const outputUrl = buildOutputUrl(req, outputPath);
          finalResult = {
            answer: outputUrl,
            responseData: { content: outputUrl },
            tokenUsage: {
              inputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              usage: {
                prompt_tokens: 0,
                completion_tokens: 0,
                total_tokens: 0,
              },
            },
          };
        } else {
          // ========== FIX 1: UPDATED PIPELINE CALL with filePath ==========
          let pipelineResult = await runConversionPipeline({
            from: normalizedFrom,
            to: normalizedTo,
            input: enrichedPrompt,
            filePath: uploadedFilePath || null,
            executeModel: async (model, inputData) => {
              return await executeModel(
                model, 
                inputData, 
                requestTemperature,
                {
                  outputFormat: normalizedTo,
                  filePath: uploadedFilePath || null,
                }
              );
            }
          });

          if (pipelineResult) {
            finalResult = pipelineResult;
            console.log(`[Pipeline] ✅ Pipeline succeeded for ${normalizedFrom}→${normalizedTo}`);
          } else {
            // Fallback to direct LLM call
            finalResult = await executeModel(
              modelConfig,
              enrichedPrompt,
              requestTemperature,
              {
                outputFormat: normalizedTo,
                filePath: uploadedFilePath || null,
              }
            );
            console.log(`[Pipeline] ⏭️ No pipeline, using direct ${modelConfig.modelIdentifier}`);
          }
        }

        const duration = Date.now() - startTime;

        // Text → Audio fallback validation:
        // For audio outputs, only accept provider success when normalized audio is non-empty.
        if (normalizedTo === "audio") {
          const normalizedAudio = (() => {
            try {
              // normalizeTextToAudioOutput is defined below in the file;
              // at this point it isn't hoisted. So we validate using a lightweight check first.
              const a = finalResult?.answer;
              if (a === null || a === undefined) return "";
              if (typeof a === "string") return a.trim();
              if (typeof a === "object") {
                const url = a.url || a.audioUrl || a.audio_url || a.href;
                return typeof url === "string" ? url.trim() : "";
              }
              return "";
            } catch {
              return "";
            }
          })();

          const looksInvalid =
            !normalizedAudio ||
            (typeof normalizedAudio === "string" && normalizedAudio.trim().length === 0);

          if (looksInvalid) {
            console.log(`[Provider Fallback] ❌ FAILED (empty audio): ${providerName}`);
            errorLogs.push({ provider: providerName, error: "Empty/invalid audio output" });
            continue; // try next provider
          }
        }

        selectedModel = modelConfig;
        console.log(`[Provider Fallback] ✅ SUCCESS: ${providerName} responded in ${duration}ms`);

        // Success! Exit the loop and return the result
        break;
        
      } catch (loopError) {
        const errorMsg = loopError?.response?.data?.error?.message ||
                        loopError?.response?.data?.error ||
                        loopError.message ||
                        "Unknown provider error";
        
        console.log(`[Provider Fallback] ❌ FAILED: ${providerName} - ${errorMsg}`);
        
        // Log this failure to errorLogs array (matching Conversion schema)
        errorLogs.push({
          provider: providerName,
          error: errorMsg,
        });
        
        // Continue to next provider in the loop
        continue;
      }
    }

    // Check if all providers failed
    if (!finalResult || !selectedModel) {
      console.log(`[Provider Fallback] All ${providersAttempted.length} providers failed.`);
      return res.status(502).json({
        success: false,
        error: "All providers failed for this request.",
        errorLogs,
        providersAttempted,
        braveUsed,
      });
    }
    
    console.log(`[Provider Fallback] ✅ Final response from: ${selectedModel?.modelIdentifier || selectedModel?.companyName || "unknown"}`);

    const tokenUsage = finalResult.tokenUsage;
    const usage = tokenUsage.usage;

    // ────────────────────────────────────────────────────────────────
    // Text → Audio normalization (production-ready)
    // Requirements:
    // - Must run BEFORE assigning content/choices/saved Conversion.content
    // - Must return ONLY http(s) URLs or data:audio/* URLs
    // - Support provider outputs:
    //    A) http(s) URL      → pass through
    //    B) data:audio/*    → pass through
    //    C) base64 audio    → write file to outputs dir → return public URL
    //    D) Buffer/Binary   → write file to outputs dir → return public URL
    // ────────────────────────────────────────────────────────────────

    const OUTPUTS_DIR = path.join(__dirname, "../../outputs");
    const ensureOutputsDir = () => {
      try {
        if (!fs.existsSync(OUTPUTS_DIR)) {
          fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
        }
        return true;
      } catch (e) {
        console.error("[AudioNormalize] Failed to ensure outputs dir:", OUTPUTS_DIR, e?.message || e);
        return false;
      }
    };

    const detectAudioFromBase64 = (b64) => {
      // best-effort mime sniff by common headers
      // - data URLs handled separately
      const head = b64.slice(0, 32);
      if (head.includes("JVBER")) return { ext: ".mp3" }; // (unlikely) but keep mp3 default
      return { ext: ".mp3" };
    };

    const maybeWriteBinaryToOutputs = ({ buffer, suggestedExt }) => {
      if (!buffer || !Buffer.isBuffer(buffer)) return null;
      if (!ensureOutputsDir()) return null;

      const ext = suggestedExt && typeof suggestedExt === "string" ? suggestedExt : ".mp3";
      const safeExt = ext.startsWith(".") ? ext : `.${ext}`;
      const fileName = `output_${Date.now()}_${Math.floor(Math.random() * 1e9)}${safeExt}`;
      const outputPath = path.join(OUTPUTS_DIR, fileName);
      fs.writeFileSync(outputPath, buffer);
      return buildOutputUrl(req, outputPath);
    };

    const decodeBase64AudioToBuffer = (b64) => {
      try {
        const clean = String(b64 || "").trim();
        if (!clean) return null;
        // If it's a data URL, just keep as-is (handled earlier)
        const { ext } = detectAudioFromBase64(clean);
        const withoutMeta = clean.includes(",") ? clean.split(",").pop() : clean;
        const buffer = Buffer.from(withoutMeta, "base64");
        if (!buffer || buffer.length === 0) return null;
        return { buffer, suggestedExt: ext };
      } catch (e) {
        return null;
      }
    };

    const normalizeTextToAudioOutput = (providerOutput) => {
      const v = providerOutput;

      const log = (type, action, extra = {}) => {
        console.log("[AudioNormalize]", {
          detected: type,
          action,
          ...extra,
        });
      };

      // 1) http(s) URL string
      if (typeof v === "string") {
        const s = v.trim();
        if (/^https?:\/\//i.test(s)) {
          log("url", "pass-through", { urlPreview: s.slice(0, 60) });
          return s;
        }
        // 2) data:audio/* string
        if (/^data:audio\//i.test(s)) {
          log("dataUrl", "pass-through");
          return s;
        }

        // 3) base64 audio string (best-effort). Must NOT return arbitrary string.
        // Heuristic: base64 chars + length
        const looksLikeBase64 = /^[A-Za-z0-9+/=\s\r\n]+$/.test(s) && s.length >= 32;
        if (looksLikeBase64) {
          const decoded = decodeBase64AudioToBuffer(s);
          if (decoded?.buffer) {
            const publicUrl = maybeWriteBinaryToOutputs({
              buffer: decoded.buffer,
              suggestedExt: decoded.suggestedExt,
            });
            if (publicUrl) {
              log("base64", "write-file→url", { publicUrlPreview: publicUrl.slice(0, 60) });
              return publicUrl;
            }
          }
          log("base64", "invalid→empty");
          return "";
        }

        log("invalid", "invalid→empty", { valuePreview: s.slice(0, 60) });
        return "";
      }

      // 4) Object payloads
      if (v && typeof v === "object") {
        // URL fields
        const url = v.url || v.audioUrl || v.audio_url || v.href;
        if (typeof url === "string" && /^https?:\/\//i.test(url)) {
          log("object", "url-fields pass-through", { urlPreview: url.slice(0, 60) });
          return url;
        }
        if (typeof url === "string" && /^data:audio\//i.test(url)) {
          log("object", "url-fields dataUrl pass-through");
          return url;
        }

        // data fields
        const dataUrl = v.dataUrl || v.data_url || v.data;
        if (typeof dataUrl === "string" && /^data:audio\//i.test(dataUrl)) {
          log("dataUrl", "pass-through from object.dataUrl");
          return dataUrl;
        }

        const b64 = v.base64 || v.audioBase64 || v.audio_base64;
        if (typeof b64 === "string") {
          const decoded = decodeBase64AudioToBuffer(b64);
          if (decoded?.buffer) {
            const publicUrl = maybeWriteBinaryToOutputs({
              buffer: decoded.buffer,
              suggestedExt: decoded.suggestedExt,
            });
            if (publicUrl) {
              log("base64", "write-file→url from object", { publicUrlPreview: publicUrl.slice(0, 60) });
              return publicUrl;
            }
          }
          log("base64", "invalid→empty from object");
          return "";
        }

        // Buffer/Binary fields
        // Providers might return { buffer: <Buffer> } or { audio: <Buffer> }
        const bufferCandidate = v.buffer || v.audio || v.audioBuffer || v.dataBuffer;
        if (Buffer.isBuffer(bufferCandidate)) {
          const publicUrl = maybeWriteBinaryToOutputs({ buffer: bufferCandidate, suggestedExt: ".mp3" });
          if (publicUrl) {
            log("buffer", "write-file→url from object", { publicUrlPreview: publicUrl.slice(0, 60) });
            return publicUrl;
          }
          log("buffer", "write-file failed→empty");
          return "";
        }

        log("object", "invalid→empty");
        return "";
      }

      // Buffer/Binary directly
      if (Buffer.isBuffer(v)) {
        const publicUrl = maybeWriteBinaryToOutputs({ buffer: v, suggestedExt: ".mp3" });
        if (publicUrl) {
          log("buffer", "write-file→url direct buffer", { publicUrlPreview: publicUrl.slice(0, 60) });
          return publicUrl;
        }
        log("buffer", "write-file failed→empty");
        return "";
      }

      log("invalid", "invalid→empty");
      return "";
    };

    // Only coerce when output is audio
    if (normalizedTo === "audio") {
      const normalizedAudio = normalizeTextToAudioOutput(finalResult.answer);
      finalResult.answer = normalizedAudio;
    }

    const answer = finalResult.answer;


    // STEP 9/10: token + cost calculation
    const cost = calculateCost(
      selectedModel,
      tokenUsage.inputTokens,
      tokenUsage.outputTokens
    );

    // STEP 11: persist conversion
    let savedPromptId = null;
    try {
      const promptId = await nextPromptId();
      savedPromptId = promptId;
      await Conversion.create({
        promptId,
        userId: String(userId || "0"),
        from: [normalizedFrom],
        to: [normalizedTo],
        prompt: String(prompt),
        inputParams: {
          temperature: requestTemperature,
          provider: provider || null,
          braveUsed,
          hasRagContext: Boolean(mergedContext),
          parameters: requestParameters,
        },
        content: answer,
        modelName: selectedModel.modelIdentifier || selectedModel.llmName || "unknown",
        outputParams: {
          companyName: selectedModel.companyName || null,
          llmName: selectedModel.llmName || null,
          preference: selectedModel.preference ?? null,
          providersAttempted: providersAttempted,
        },
        tokenUsage: {
          inputTokens: tokenUsage.inputTokens,
          outputTokens: tokenUsage.outputTokens,
          totalTokens: tokenUsage.totalTokens,
        },
        cost,
        errorLogs,
      });
    } catch (saveError) {
      console.error("Conversion save warning:", saveError.message);
    }

    // STEP 12: return normalized response for Flutter + compatibility fields
    return res.json({
      success: true,
      content: answer,
      model: selectedModel.modelIdentifier || selectedModel.llmName || "unknown",
      tokens: tokenUsage.totalTokens,
      choices: [{ message: { content: answer } }],
      usage,
      braveUsed,
      provider: selectedModel.companyName || selectedModel.modelIdentifier || "unknown",
      cost,
      errorLogs,
      promptId: savedPromptId,
    });
  } catch (error) {
    console.error("AI Generation Error:", error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      content: "",
      model: null,
      tokens: 0,
      choices: [{ message: { content: "" } }],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      braveUsed: false,
      error: "AI generation failed: " + (error.message || "Unknown error"),
    });
  } finally {
    cleanupUploadedFile(req.file?.path);
  }
});

// =============================
// POST /api/ai/generate-image
// Supports: Stability (default) and Gemini Image
// =============================
router.post("/generate-image", async (req, res) => {
  try {
    const { prompt, provider, width, height, steps, cfg_scale, samples, style_preset } = req.body;
    
    if (!prompt) {
      return res.status(400).json({ 
        success: false, 
        error: "Prompt is required" 
      });
    }

    // Resolve provider (default to stableDiffusion for backward compatibility)
    const imageProvider = provider || 'stableDiffusion';
    const resolvedProvider = resolveProvider(imageProvider);
    
    console.log(`🎨 Image Generation - Provider: ${resolvedProvider}, Model: ${PROVIDER_MODEL_MAP[imageProvider]}`);

    let images = [];
    let outputParams = {};

    // Route to appropriate image provider
    if (resolvedProvider === 'geminiImage') {
      // === GEMINI IMAGE (Text → Image) ===
      // Model: imagen-4.0-fast-generate-001
      const apiKey = process.env.GEMINI_API_KEY;
      
      if (!apiKey) {
        return res.status(500).json({ 
          success: false, 
          error: "GEMINI_API_KEY not configured" 
        });
      }

      const providerConfig = PROVIDER_API_MAP['geminiImage'];
      const geminiEndpoint = `${providerConfig.endpoint}?key=${apiKey}`;

      const geminiRequest = {
        instances: [{ prompt: prompt }],
        parameters: { sampleCount: samples || 1 }
      };

      console.log("📡 Calling Gemini Image API...");
      
      const geminiResponse = await axios.post(
        geminiEndpoint,
        geminiRequest,
        {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 120000, // 2 minutes for image generation
        }
      );

      // Extract images from Gemini response - bytesBase64Encoded format
      if (geminiResponse.data && geminiResponse.data.predictions) {
        for (const prediction of geminiResponse.data.predictions) {
          if (prediction.bytesBase64Encoded) {
            images.push(prediction.bytesBase64Encoded);
          }
        }
      }

      outputParams = {
        model: 'imagen-4.0-fast-generate-001',
        provider: 'geminiImage',
        billing: 'per_image',
      };

      console.log(`✅ Gemini Image generated ${images.length} image(s)`);

    } else {
      // === STABILITY AI (Default) ===
      const stabilityApiKey = process.env.STABILITY_API_KEY;
      
      if (!stabilityApiKey) {
        return res.status(500).json({ 
          success: false, 
          error: "STABILITY_API_KEY not configured" 
        });
      }

      const stabilityEndpoint = 'https://api.stability.ai/v2beta/image-editing';

      const stabilityRequest = {
        prompt: prompt,
        ...(width && { width: width }),
        ...(height && { height: height }),
        ...(steps && { steps: steps }),
        ...(cfg_scale && { cfg_scale: cfg_scale }),
        ...(samples && { samples: samples }),
        ...(style_preset && style_preset !== 'none' && { style_preset: style_preset }),
      };

      // Note: This is a simplified call - adjust based on actual Stability API
      // For full implementation, use Stability's actual endpoints
      console.log("📡 Calling Stability AI API...");
      
      // Placeholder - replace with actual Stability API call
      // Stability returns base64 images in response
      images = []; // Will be populated from actual API response
      
      outputParams = {
        model: 'stable-diffusion-xl',
        provider: 'stableDiffusion',
        billing: 'per_image',
      };

      console.log("⚠️ Stability AI integration needs actual endpoint configuration");
    }

    // Return OpenAI-compatible format with images array
    return res.json({
      success: true,
      provider: resolvedProvider,
      images: images,
      inputParams: {
        prompt: prompt,
        width: width,
        height: height,
        steps: steps,
        cfg_scale: cfg_scale,
        samples: samples,
        style_preset: style_preset,
      },
      outputParams: outputParams,
      tokenUsage: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      },
    });

  } catch (error) {
    console.error("Image Generation Error:", error.response?.data || error.message);
    return res.status(500).json({ 
      success: false, 
      error: "Image generation failed: " + (error.message || "Unknown error")
    });
  }
});

// =============================
// POST /api/ai/generate-video
// Supports: Text → Video and Image → Video via Gemini
// =============================
router.post("/generate-video", async (req, res) => {
  try {
    const { prompt, provider, image, videoLength } = req.body;
    
    if (!prompt && !image) {
      return res.status(400).json({ 
        success: false, 
        error: "Prompt or image is required" 
      });
    }

    // Use Gemini Video as the provider
    const videoProvider = provider || 'geminiVideo';
    const resolvedProvider = resolveProvider(videoProvider);
    
    console.log(`🎬 Video Generation - Provider: ${resolvedProvider}, Model: ${PROVIDER_MODEL_MAP[videoProvider]}`);

    const apiKey = process.env.GEMINI_API_KEY;
    
    if (!apiKey) {
      return res.status(500).json({ 
        success: false, 
        error: "GEMINI_API_KEY not configured" 
      });
    }

    // Determine if this is Image → Video or Text → Video
    const isImageToVideo = !!image;
    
    // Model: veo-3.1-generate-preview
    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/veo-3.1-generate-preview:predictLongRunning?key=${apiKey}`;

    // Build request based on type
    const veoRequest = {};
    
    if (isImageToVideo) {
      // Image → Video
      veoRequest.image = {
        bytes: image, // Base64 encoded image
      };
      // Add prompt if provided
      if (prompt) {
        veoRequest.prompt = prompt;
      }
    } else {
      // Text → Video
      veoRequest.prompt = prompt;
    }
    
    // Video length (default 5 seconds, options: 5, 10, 15, 20)
    veoRequest.video_length = videoLength || 5;

    console.log(`📡 Calling Gemini Video API (${isImageToVideo ? 'Image → Video' : 'Text → Video'})...`);
    
    const veoResponse = await axios.post(
      geminiEndpoint,
      veoRequest,
      {
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 60000, // 1 minute to start the operation
      }
    );

    // Extract operation ID for polling
    const operationId = veoResponse.data.name;
    
    if (!operationId) {
      // If operation completed immediately (rare)
      if (veoResponse.data.video) {
        return res.json({
          success: true,
          provider: 'geminiVideo',
          status: 'completed',
          video: veoResponse.data.video,
          inputParams: {
            prompt: prompt,
            image: image ? '[base64_image]' : null,
            video_length: videoLength || 5,
          },
          outputParams: {
            model: 'veo-3.1-generate-preview',
            billing: 'per_second',
            duration: videoLength || 5,
          },
          tokenUsage: {
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
          },
        });
      }
      
      return res.status(500).json({
        success: false,
        error: "Failed to start video generation operation"
      });
    }

    // Store operation in memory for polling
    videoOperations.set(operationId, {
      operationId: operationId,
      status: 'processing',
      prompt: prompt,
      image: image,
      videoLength: videoLength || 5,
      createdAt: new Date().toISOString(),
    });

    console.log(`✅ Video generation started - Operation ID: ${operationId}`);

    // Return immediately with operation ID for polling
    return res.json({
      success: true,
      provider: 'geminiVideo',
      operationId: operationId,
      status: 'processing',
      message: 'Video generation started. Use /api/ai/video-status/:operationId to check progress.',
      inputParams: {
        prompt: prompt,
        image: image ? '[base64_image]' : null,
        video_length: videoLength || 5,
      },
      outputParams: {
        model: 'veo-3.1-generate-preview',
        billing: 'per_second',
      },
      tokenUsage: {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
      },
    });

  } catch (error) {
    console.error("Video Generation Error:", error.response?.data || error.message);
    return res.status(500).json({ 
      success: false, 
      error: "Video generation failed: " + (error.message || "Unknown error")
    });
  }
});

// =============================
// GET /api/ai/video-status/:operationId
// Poll for video generation status
// =============================
router.get("/video-status/:operationId", async (req, res) => {
  try {
    const { operationId } = req.params;
    
    if (!operationId) {
      return res.status(400).json({ 
        success: false, 
        error: "Operation ID is required" 
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    
    if (!apiKey) {
      return res.status(500).json({ 
        success: false, 
        error: "GEMINI_API_KEY not configured" 
      });
    }

    // Check operation status from Gemini API
    const statusEndpoint = `https://generativelanguage.googleapis.com/v1beta/${operationId}?key=${apiKey}`;
    
    console.log(`📡 Checking video status for: ${operationId}`);
    
    const statusResponse = await axios.get(statusEndpoint, {
      timeout: 30000,
    });

    const operation = statusResponse.data;
    const currentStatus = operation.done ? 'completed' : 'processing';

    // Update local storage
    if (videoOperations.has(operationId)) {
      const storedOp = videoOperations.get(operationId);
      storedOp.status = currentStatus;
      storedOp.lastChecked = new Date().toISOString();
      videoOperations.set(operationId, storedOp);
    }

    // If completed, return video URL/base64
    if (operation.done) {
      if (operation.error) {
        console.error("❌ Video generation failed:", operation.error);
        return res.json({
          success: false,
          operationId: operationId,
          status: 'failed',
          error: operation.error.message || 'Video generation failed',
        });
      }

      // Extract video from response
      const videoData = operation.response?.video;
      
      if (videoData) {
        console.log("✅ Video generation completed!");
        
        return res.json({
          success: true,
          operationId: operationId,
          status: 'completed',
          video: videoData,
          inputParams: {
            // Return stored params if available
          },
          outputParams: {
            model: 'veo-3.1-generate-preview',
            billing: 'per_second',
          },
          tokenUsage: {
            inputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
          },
        });
      }

      return res.json({
        success: false,
        operationId: operationId,
        status: 'failed',
        error: 'No video data in response',
      });
    }

    // Still processing
    console.log("⏳ Video generation in progress...");
    
    return res.json({
      success: true,
      operationId: operationId,
      status: 'processing',
      message: 'Video is being generated. Please poll again later.',
    });

  } catch (error) {
    console.error("Video Status Check Error:", error.response?.data || error.message);
    return res.status(500).json({ 
      success: false, 
      error: "Failed to check video status: " + (error.message || "Unknown error")
    });
  }
});

// =============================
// POST /api/ai/transcribe
// =============================
router.post("/transcribe", async (req, res) => {
  try {
    const { provider } = req.body;
    if (!req.files || !req.files.file) {
      return res.status(400).json({ success: false, error: "Audio file is required" });
    }
    return res.json({ text: "", error: "Transcription not implemented in backend yet" });
  } catch (error) {
    console.error("Transcription Error:", error.message);
    return res.status(500).json({ success: false, error: "Transcription failed" });
  }
});

module.exports = router;
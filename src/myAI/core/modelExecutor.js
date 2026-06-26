"use strict";

const axios = require("axios");
const fs = require("fs");
const FormData = require("form-data");

function asString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function toSafeNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function detectProviderType(modelDoc = {}) {
  const endpoint = asString(modelDoc.apiConfig?.endpoint).toLowerCase();
  const apiType = asString(modelDoc.apiType).toLowerCase();
  const company = asString(modelDoc.companyName).toLowerCase();
  const llm = asString(modelDoc.llmName).toLowerCase();

  if (endpoint.includes("generativelanguage.googleapis.com")) return "gemini";
  if (endpoint.includes("anthropic.com")) return "anthropic";
  if (
  endpoint.includes("ollama") ||
  company.includes("ollama") ||
  llm.includes("ollama")
) {
  return "ollama";
}
  if (apiType === "local" || endpoint.includes("localhost") || endpoint.includes("127.0.0.1")) {
    return "local";
  }
  if (company.includes("groq") || llm.includes("groq")) return "openai-compatible";
  if (company.includes("mistral") || llm.includes("mistral")) return "openai-compatible";
  if (company.includes("openai") || llm.includes("openai")) return "openai-compatible";

  // Default to OpenAI-compatible (covers Groq, OpenAI, LM Studio, Mistral, etc.)
  return "openai-compatible";
}

function buildHeaders(modelDoc = {}, providerType = "") {
  const apiConfig = modelDoc.apiConfig || {};
  const headers = {
    "Content-Type": "application/json",
    ...(apiConfig.headers || {}),
  };

  const apiKeyName = asString(apiConfig.apiKeyName);
  let apiKey = "";

  if (apiConfig.requiresApiKey === false) {
    apiKey = "";
  } else {
    if (!apiKeyName) {
      throw new Error(
        `MyAI modelExecutor: apiKeyName missing for provider=${providerType}, model=${modelDoc.modelIdentifier || modelDoc.llmName}`
      );
    }
    apiKey = asString(modelDoc.getApiKey());

if (!apiKey) {
  throw new Error(
    `MyAI modelExecutor: API key missing in encrypted DB for provider=${providerType}, model=${modelDoc.modelIdentifier || modelDoc.llmName}`
  );
}
  }

  if (providerType === "anthropic") {
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = headers["anthropic-version"] || "2023-06-01";
    delete headers.Authorization;
    delete headers.authorization;
  } else if (providerType !== "gemini" && apiKey) {
    if (!headers.Authorization && !headers.authorization) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
  }

  return { headers, apiKey };
}


function buildSystemPrompt(payload) {
  if (!payload || typeof payload !== "object") {
    return "You are a helpful assistant.";
  }

  const mode = asString(payload.mode).toLowerCase();

  // Translation: uses sourceLanguage + targetLanguage dynamically
  if (mode === "translate") {
    const sourceLanguage = asString(payload.sourceLanguage);
    const targetLanguage = asString(payload.targetLanguage);

    if (sourceLanguage && targetLanguage) {
      return `Translate all user input from ${sourceLanguage} to ${targetLanguage}. Return only the translated text unless the user explicitly requests an explanation.`;
    }

    // If translate payload is malformed, preserve fallback behavior
    return "You are a helpful assistant.";
  }

  // Generic mode support
  switch (mode) {
    case "summarize":
      return "Summarize the following text. Return a concise summary.";
    case "grammar":
      return "Correct grammar and improve clarity for the following text without changing the original meaning.";
    case "rewrite":
      return "Rewrite the following text to be clearer and more natural while preserving the original intent.";
    case "explain":
      return "Explain the following content in a clear and structured way.";
    case "code":
      return "Write and/or explain code that solves the user request. Provide the final answer with code.";
    default:
      return "You are a helpful assistant.";
  }
}

function buildTextPayload(providerType, modelName, inputData, options = {}) {
  const temperature = toSafeNumber(options.temperature, 0.7);
  const content = asString(inputData);

  // Payload is optionally passed through options (preferred) or embedded in inputData.
  // Keep it null when absent so backward compatibility remains exact.
  const payload = options?.payload !== undefined ? options.payload : null;


  const systemPrompt = buildSystemPrompt(payload);


  switch (providerType) {
    case "gemini": {
      return {
        contents: [{ role: "user", parts: [{ text: content }] }],
        generationConfig: { temperature },
      };
    }
    case "anthropic": {
      return {
        model: modelName,
        max_tokens: 4096,
        temperature,
        // Keep existing behavior: anthropic path did not have system messages.
        messages: [{ role: "user", content }],
      };
    }
    case "ollama":
    case "local": {
      // Keep existing behavior: ollama/local used `prompt: content`.
      return {
        model: modelName,
        prompt: content,
        stream: false,
      };
    }

    case "openai-compatible":
    default: {
      // Backward compatibility: if payload is absent, systemPrompt resolves to
      // the exact existing default string.
      return {
        model: modelName,
        temperature,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content },
        ],
      };
    }
  }
}


function extractTextResult(providerType, data) {
  if (!data) return "";

  switch (providerType) {
    case "gemini": {
      const parts = data?.candidates?.[0]?.content?.parts || [];
      return parts.map((p) => p?.text).filter(Boolean).join("\n").trim();
    }
    case "anthropic": {
      return asString(data?.content?.[0]?.text);
    }
    case "ollama":
    case "local": {
      return asString(data?.response || data?.message?.content || data?.message?.content || "");
    }

    case "openai-compatible":
    default: {
      return asString(
        data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text
      );
    }
  }
}

function extractTokenUsage(providerType, data) {
  let inputTokens = 0;
  let outputTokens = 0;
  let totalTokens = 0;

  if (providerType === "gemini") {
    inputTokens = toSafeNumber(data?.usageMetadata?.promptTokenCount, 0);
    outputTokens = toSafeNumber(data?.usageMetadata?.candidatesTokenCount, 0);
    totalTokens = toSafeNumber(data?.usageMetadata?.totalTokenCount, inputTokens + outputTokens);
  } else if (providerType === "anthropic") {
    inputTokens = toSafeNumber(data?.usage?.input_tokens, 0);
    outputTokens = toSafeNumber(data?.usage?.output_tokens, 0);
    totalTokens = inputTokens + outputTokens;
  } else {
    const usage = data?.usage || {};
    inputTokens = toSafeNumber(usage.prompt_tokens ?? usage.input_tokens, 0);
    outputTokens = toSafeNumber(usage.completion_tokens ?? usage.output_tokens, 0);
    totalTokens = toSafeNumber(usage.total_tokens, inputTokens + outputTokens);
  }

  return { inputTokens, outputTokens, totalTokens };
}

/**
 * Execute a model from LlmLimitsMaster.
 *
 * @param {Object} modelDoc - Document from LlmLimitsMaster
 * @param {string|Object} inputData - Text string or { filePath, mimeType, ... }
 * @param {Object} options - { temperature }
 * @returns {Promise<{result, metadata, tokenUsage, rawResponse}>}
 */
async function executeModel(modelDoc, inputData, options = {}) {
  console.log("[TRACE] modelExecutor.executeModel enter traceId=", options?.traceId || "<no-traceId>", {
    model: modelDoc?.modelIdentifier || modelDoc?.llmName,
    providerType: detectProviderType(modelDoc),
    hasFile: Boolean(inputData?.filePath || inputData?.path),
  });
  console.log(
    "EXECUTING MODEL =>",
    modelDoc.modelIdentifier || modelDoc.llmName || "unknown"
  );
  console.log(
    "PROVIDER TYPE =>",
    detectProviderType(modelDoc)
  );

  if (!modelDoc || !modelDoc.apiConfig) {
    throw new Error("Invalid model document: missing apiConfig");
  }

  const apiConfig = modelDoc.apiConfig || {};
  const endpoint = asString(apiConfig.endpoint);
  const method = asString(apiConfig.method || "POST").toUpperCase();
  const modelName = asString(modelDoc.modelIdentifier || modelDoc.llmName || "unknown");

  if (!endpoint) {
    throw new Error("Model endpoint not configured");
  }

  const providerType = detectProviderType(modelDoc);
  const isLocal = providerType === "local" || providerType === "ollama";

  // ── FILE INPUT (audio / image upload) ────────────────────────────────
  const isFileInput =
    inputData && typeof inputData === "object" && (inputData.filePath || inputData.path);

  if (isFileInput) {
    const formData = new FormData();
    const filePath = inputData.filePath || inputData.path;

    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    formData.append("file", fs.createReadStream(filePath));

    // Append optional fields from inputData
    if (inputData.language) formData.append("language", inputData.language);
    formData.append("model", modelName );

    const { headers, apiKey } = buildHeaders(modelDoc, providerType);
    const formHeaders = {
      ...headers,
      ...formData.getHeaders(),
    };

    if (apiKey && !formHeaders.Authorization && !formHeaders.authorization) {
      formHeaders.Authorization = `Bearer ${apiKey}`;
    }

    console.log("[TRACE] modelExecutor provider axios.post (file) traceId=", options?.traceId || "<no-traceId>", { endpoint });
    const response = await axios.post(endpoint, formData, {
      headers: formHeaders,
      timeout: isLocal
        ? Math.max(60000, toSafeNumber(process.env.LOCAL_LLM_TIMEOUT_MS, 120000))
        : Math.max(10000, toSafeNumber(process.env.REMOTE_LLM_TIMEOUT_MS, 30000)),
    });

    const data = response.data;
    console.log(
  "RAW PROVIDER RESPONSE =>",
  JSON.stringify(data, null, 2)
);
    const result = asString(data.text || data.transcript || data.result || data.output);

    return {
      result,
      metadata: {
        model: modelName,
        provider: modelDoc.companyName || providerType,
        endpoint,
        inputType: "file",
      },
      tokenUsage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      rawResponse: data,
    };
  }

  // ── TEXT INPUT ───────────────────────────────────────────────────────
  let requestUrl = endpoint;

  // Ollama: normalize to generation endpoint to avoid "done_reason: load" states.
  if (providerType === "ollama") {
    const base = requestUrl.includes("/api/generate")
      ? requestUrl.split("/api/generate")[0]
      : requestUrl.replace(/\/+$/g, "");
    requestUrl = `${base}/api/generate`;
  }

  const { headers, apiKey } = buildHeaders(modelDoc, providerType);

  // Gemini requires key in query string
  if (providerType === "gemini" && apiKey) {
    if (!requestUrl.includes(":generateContent")) {
      const base = requestUrl.endsWith("/") ? requestUrl.slice(0, -1) : requestUrl;
      requestUrl = `${base}/models/${modelName}:generateContent`;
    }
    requestUrl = `${requestUrl}${requestUrl.includes("?") ? "&" : "?"}key=${apiKey}`;
  }

  const payload = buildTextPayload(providerType, modelName, inputData, options);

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

  const response = await axios(axiosConfig);
  const data = response.data;
  console.log(
  "RAW PROVIDER RESPONSE =>",
  JSON.stringify(data, null, 2)
);
  const result = extractTextResult(providerType, data);
  const tokenUsage = extractTokenUsage(providerType, data);

  return {
    result,
    metadata: {
      model: modelName,
      provider: modelDoc.companyName || providerType,
      endpoint: requestUrl,
      inputType: "text",
    },
    tokenUsage,
    rawResponse: data,
  };
}

module.exports = {
  executeModel,
  detectProviderType,
};
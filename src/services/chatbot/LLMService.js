/**
 * LLMService
 * -----------
 * Single responsibility: communicate with the configured LLM provider.
 *
 * v2 — Generic provider architecture driven by LlmLimitsMaster.
 *
 * Instead of hardcoded provider switches (OPENAI / OLLAMA / LM_STUDIO / CLOUDFLARE),
 * this module dynamically resolves the highest-preference active text→text model
 * from batchjobapp.llm_limits_master.json and calls it generically.
 *
 * Future providers work automatically by adding entries to LlmLimitsMaster.
 *
 * Constraints (per Phase 7 requirements):
 * - chatbotService must remain provider-agnostic (no provider logic here)
 * - PromptBuilder / ContextRetriever / jsonParser / SearchService must not change
 * - This module must validate responses and never crash the pipeline
 */

const SYLLABUS_REJECTION = 'This information is not available in the current syllabus.';
const LlmLimitsMaster = require('../../models/llmLimitsMaster.model');

function normalizeAnswerText(s) {
  if (typeof s !== 'string') return null;
  const t = s.replace(/\r\n/g, '\n').trim();
  if (!t) return null;
  return t;
}

function isValidProviderAnswer(answerText) {
  // Contract: plain text; must be non-empty.
  // Also allow the exact syllabus rejection string.
  return typeof answerText === 'string' && answerText.trim().length > 0;
}

function timeoutPromise(ms) {
  return new Promise((_, reject) => {
    const id = setTimeout(() => {
      clearTimeout(id);
      reject({
        name: 'LLMError',
        code: 'TIMEOUT',
        message: `LLM request timed out after ${ms}ms`,
      });
    }, ms);
  });
}

async function getFetch() {
  if (globalThis.fetch) return globalThis.fetch;
  const mod = await import('node-fetch');
  return mod.default;
}

// ─────────────────────────────────────────────────────────────────────────────
// v2 generic helpers — driven by LlmLimitsMaster
// ─────────────────────────────────────────────────────────────────────────────

/**
 * resolveModel
 * ------------
 * Query LlmLimitsMaster for the exact Mistral Small model.
 * Returns the model document (Mongoose document with .getApiKey() etc.)
 * or null if not found.
 */
async function resolveModel() {
  const models = await LlmLimitsMaster.findByConversionWithKey('text', 'text');
  if (!models || models.length === 0) return null;

  // Log all resolved models for debugging
  console.log('[LLM_SERVICE] Resolved text→text models:',
    models.map(m => ({
      model: m.modelIdentifier,
      company: m.companyName,
      preference: m.preference,
      endpoint: m.apiConfig?.endpoint,
    }))
  );

  // Select ONLY the model with exact identifier "mistral-small-latest"
  const mistralModel = models.find(
    m => String(m.modelIdentifier).trim() === 'mistral-small-latest'
  );

  if (!mistralModel) {
    console.log('[LLM_SERVICE] Model "mistral-small-latest" not found in active text→text models');
    return null;
  }

  return mistralModel;
}

/**
 * detectProviderType
 * ------------------
 * Classify a model document into one of the known provider types.
 * This determines payload shape and response extraction logic.
 *
 * Returns: 'gemini' | 'ollama' | 'local' | 'openai-compatible'
 */
function detectProviderType(modelDoc) {
  const endpoint = String(modelDoc.apiConfig?.endpoint || '').toLowerCase();
  const apiType = String(modelDoc.apiType || '').toLowerCase();
  const company = String(modelDoc.companyName || '').toLowerCase();
  const llm = String(modelDoc.llmName || '').toLowerCase();

  // Gemini (Google AI Studio / Vertex)
  if (endpoint.includes('generativelanguage.googleapis.com')) return 'gemini';

  // Ollama native (not OpenAI-compatible port)
  if (endpoint.includes('/api/chat') || endpoint.includes('/api/generate')) return 'ollama';

  // Local / self-hosted (LM Studio, Ollama with OpenAI compat, localhost)
  if (apiType === 'local' || endpoint.includes('localhost') || endpoint.includes('127.0.0.1')) return 'local';

  // Ollama via company/llm name
  if (company.includes('ollama') || llm.includes('ollama')) return 'ollama';

  // Fallback: assume OpenAI-compatible (covers OpenAI, DeepSeek, Mistral, Groq, etc.)
  return 'openai-compatible';
}

/**
 * buildRequestBody
 * -----------------
 * Construct the provider-specific JSON request body for a text completion.
 *
 * @param {string}  providerType  - one of detectProviderType() return values
 * @param {string}  modelName     - model identifier string
 * @param {string}  prompt        - user prompt text
 * @param {Object}  [opts]        - optional { temperature }
 * @returns {Object} the request body
 */
function buildRequestBody(providerType, modelName, prompt, opts = {}) {
  const temperature = opts.temperature ?? 0.2;

  switch (providerType) {
    case 'gemini':
      return {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature },
      };

    case 'ollama':
      return {
        model: modelName,
        prompt,
        stream: false,
        options: { temperature },
      };

    case 'local':
    case 'openai-compatible':
    default:
      return {
        model: modelName,
        messages: [
          { role: 'system', content: 'You are an educational tutor.' },
          { role: 'user', content: prompt },
        ],
        temperature,
      };
  }
}

/**
 * buildHeaders
 * ------------
 * Construct HTTP headers for the API call, including auth.
 * Gemini gets the API key appended to the URL instead of a header.
 *
 * @param {Object}  modelDoc      - Mongoose document from LlmLimitsMaster
 * @param {string}  providerType  - one of detectProviderType() return values
 * @returns {{ headers: Object, apiKey: string|null }}
 */
function buildHeaders(modelDoc, providerType) {
  const apiConfig = modelDoc.apiConfig || {};
  const headers = {
    'Content-Type': 'application/json',
    ...(apiConfig.headers || {}),
  };

  let apiKey = null;

  if (apiConfig.requiresApiKey !== false) {
    try {
      apiKey = modelDoc.getApiKey();
    } catch {
      // getApiKey() may throw if encryption is misconfigured
    }

    if (!apiKey) {
      // Fallback: try apiConfig.apiKey (plaintext, less secure)
      apiKey = apiConfig.apiKey || null;
    }

    if (apiKey && providerType !== 'gemini' && providerType !== 'ollama') {
      headers.Authorization = `Bearer ${apiKey}`;
    }
  }

  return { headers, apiKey };
}

/**
 * extractResponse
 * ---------------
 * Normalize a provider's JSON response into plain text.
 * Handles all known provider response shapes.
 *
 * @param {string}  providerType  - one of detectProviderType() return values
 * @param {Object}  data          - parsed JSON response body
 * @returns {string|null} the extracted text, or null
 */
function extractResponse(providerType, data) {
  if (!data) return null;

  switch (providerType) {
    case 'gemini':
      return data?.candidates?.[0]?.content?.parts
        ?.map(p => p.text)
        .filter(Boolean)
        .join('\n')
        .trim() || null;

    case 'ollama':
      // Ollama /api/generate returns { response: "..." }
      // Ollama /api/chat returns { message: { content: "..." } }
      return data?.response
        || data?.message?.content
        || null;

    case 'local':
      // LM Studio OpenAI-compatible: { choices: [{ message: { content } }] }
      // Ollama OpenAI-compatible: same shape
    case 'openai-compatible':
    default:
      return data?.choices?.[0]?.message?.content
        || data?.choices?.[0]?.text
        || null;
  }
}

/**
 * callProvider
 * ------------
 * Execute the fetch to the provider's endpoint with timeout handling.
 *
 * @param {Object}  modelDoc      - Mongoose document from LlmLimitsMaster
 * @param {string}  providerType  - one of detectProviderType() return values
 * @param {string}  prompt        - user prompt text
 * @returns {string|null} raw text response, or null on failure
 */
async function callProvider(modelDoc, providerType, prompt) {
  const apiConfig = modelDoc.apiConfig || {};
  let endpoint = String(apiConfig.endpoint || '').trim();
  if (!endpoint) return null;

  const modelName = String(modelDoc.modelIdentifier || modelDoc.llmName || 'unknown').trim();

  // Build request payload
  const body = buildRequestBody(providerType, modelName, prompt);

  // Build headers
  const { headers, apiKey } = buildHeaders(modelDoc, providerType);

  // Determine timeout
  const isLocal = providerType === 'local' || providerType === 'ollama';
  const timeoutMs = isLocal
    ? Number(process.env.LOCAL_LLM_TIMEOUT_MS || 120000)
    : Number(process.env.LLM_TIMEOUT_MS || 30000);

  // Gemini: append API key to URL
  let requestUrl = endpoint;
  if (providerType === 'gemini' && apiKey) {
    const separator = endpoint.includes('?') ? '&' : '?';
    requestUrl = `${endpoint}${separator}key=${apiKey}`;
  }

  const fetch = await getFetch();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(requestUrl, {
      method: String(apiConfig.method || 'POST').toUpperCase(),
      headers,
      signal: controller.signal,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error('[LLM_SERVICE] Provider HTTP error:', {
        status: response.status,
        endpoint: requestUrl,
        model: modelName,
        provider: providerType,
        error: errorText,
      });
      return null;
    }

    const data = await response.json();
    const extracted = extractResponse(providerType, data);

    if (!extracted) {
      console.error('[LLM_SERVICE] Could not extract text from response:', {
        model: modelName,
        provider: providerType,
        responseKeys: Object.keys(data || {}),
      });
    }

    return extracted;
  } catch (err) {
    // AbortError = timeout, handled gracefully
    if (err.name === 'AbortError') {
      console.error('[LLM_SERVICE] Request timed out:', {
        model: modelName,
        provider: providerType,
        timeoutMs,
      });
    } else {
      console.error('[LLM_SERVICE] Fetch error:', {
        model: modelName,
        provider: providerType,
        error: err.message,
      });
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * generateViaMaster
 * ------------------
 * New generic execution path.
 * Resolves model from LlmLimitsMaster, calls provider generically.
 * Returns plain text answer or SYLLABUS_REJECTION.
 */
async function generateViaMaster(prompt) {
  const startTime = Date.now();

  // 1. Resolve model
  const modelDoc = await resolveModel();
  if (!modelDoc) {
    console.log('[LLM_SERVICE] No active text→text model found in LlmLimitsMaster');
    return SYLLABUS_REJECTION;
  }

  const providerType = detectProviderType(modelDoc);
  const modelName = modelDoc.modelIdentifier || modelDoc.llmName || 'unknown';
  const resolvedEndpoint = String(modelDoc.apiConfig?.endpoint || '').trim();

  console.log('[LLM_SERVICE]');
  console.log('Resolved Model:', modelName);
  console.log('Company:', modelDoc.companyName || '');
  console.log('Provider:', providerType);
  console.log('Endpoint:', resolvedEndpoint);

  // 2. Call provider
  const rawAnswer = await callProvider(modelDoc, providerType, prompt);

  const elapsed = Date.now() - startTime;
  console.log('[LLM_SERVICE]');
  console.log('Success:', rawAnswer !== null && rawAnswer !== undefined);
  console.log('Elapsed:', elapsed, 'ms');

  // 3. Normalize and validate
  const answerText = normalizeAnswerText(rawAnswer);
  if (!isValidProviderAnswer(answerText)) {
    console.log('[LLM_SERVICE] Invalid or empty response, returning syllabus rejection');
    return SYLLABUS_REJECTION;
  }

  return answerText;
}

// ─────────────────────────────────────────────────────────────────────────────
// Legacy hardcoded providers (kept for safe rollback during migration)
// ─────────────────────────────────────────────────────────────────────────────

async function tryOpenAI(prompt) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || 'gpt-4.1-mini';

  if (!apiKey) {
    throw {
      name: 'LLMError',
      code: 'API_KEY_MISSING',
      message: 'OPENAI_API_KEY is missing',
      provider: 'openai',
    };
  }

  const fetch = await getFetch();
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 30000);

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are an educational tutor.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw {
        name: 'LLMError',
        code: 'PROVIDER_UNAVAILABLE',
        message: `OpenAI error: ${resp.status}`,
        provider: 'openai',
        cause: text,
      };
    }

    const data = await resp.json();
    return data?.choices?.[0]?.message?.content;
  } finally {
    clearTimeout(t);
  }
}

async function tryOllama(prompt) {
  const baseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
  const model = process.env.OLLAMA_MODEL || 'llama3';

  const fetch = await getFetch();
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 30000);

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
        options: { temperature: 0.2 },
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw {
        name: 'LLMError',
        code: 'PROVIDER_UNAVAILABLE',
        message: `Ollama error: ${resp.status}`,
        provider: 'ollama',
        cause: text,
      };
    }

    const data = await resp.json();
    // Ollama /api/chat returns { message: { role, content }, ... }
    return data?.message?.content;
  } finally {
    clearTimeout(t);
  }
}

async function tryLMStudio(prompt) {
  const baseUrl = process.env.LM_STUDIO_BASE_URL || 'http://localhost:1234';
  const model = process.env.LM_STUDIO_MODEL || 'local-model';
  const openAICompat = String(process.env.LM_STUDIO_OPENAI_COMPAT || 'true').toLowerCase() === 'true';

  const fetch = await getFetch();
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 30000);

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (!openAICompat) {
      throw {
        name: 'LLMError',
        code: 'PROVIDER_UNAVAILABLE',
        message: 'LM_STUDIO_OPENAI_COMPAT=false but no compatible adapter is configured',
        provider: 'lm_studio',
      };
    }

    const resp = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are an educational tutor.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw {
        name: 'LLMError',
        code: 'PROVIDER_UNAVAILABLE',
        message: `LM Studio error: ${resp.status}`,
        provider: 'lm_studio',
        cause: text,
      };
    }

    const data = await resp.json();
    return data?.choices?.[0]?.message?.content;
  } finally {
    clearTimeout(t);
  }
}

async function tryCloudflare(prompt) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  const model = process.env.CLOUDFLARE_MODEL;

  if (!accountId || !token || !model) {
    throw {
      name: 'LLMError',
      code: 'API_KEY_MISSING',
      message: 'CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN, and CLOUDFLARE_MODEL must be set',
      provider: 'cloudflare',
    };
  }

  const fetch = await getFetch();

  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 30000);
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        prompt,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw {
        name: 'LLMError',
        code: 'PROVIDER_UNAVAILABLE',
        message: `Cloudflare error: ${resp.status}`,
        provider: 'cloudflare',
        cause: text,
      };
    }

    const data = await resp.json().catch(() => null);

    // Cloudflare response shape can vary; try common nested locations.
    const candidate =
      data?.result?.response ??
      data?.result?.text ??
      data?.result?.output?.text ??
      data?.result?.output ??
      data?.result;

    if (typeof candidate === 'string') return candidate;
    if (candidate && typeof candidate === 'object') {
      // Last-resort: if object contains a string field, pick the first usable one.
      const maybeText =
        candidate?.text ??
        candidate?.response ??
        candidate?.output?.text ??
        candidate?.output?.response;
      if (typeof maybeText === 'string') return maybeText;
    }

    return null;
  } finally {
    clearTimeout(t);
  }
}

async function generate(prompt) {
  // Validate input: must never throw.
  if (typeof prompt !== 'string' || !prompt.trim()) return SYLLABUS_REJECTION;

  // ── Mistral Small only path ──────────────────────────────────────────────
  // Resolve ONLY the model with exact identifier "mistral-small-latest".
  // If not found or the call fails, return syllabus rejection — no fallback.
  console.log('[LLM_SERVICE] Attempting Mistral Small via LlmLimitsMaster');

  return await generateViaMaster(prompt);
}


/**
 * Backward-compatible wrapper.
 * chatbotService calls: LLMService({ prompt })
 */
async function LLMService({ prompt }) {
  return generate(prompt);
}

module.exports = {
  LLMService,
  generate,
};


"use strict";

const { resolvePipeline } = require("./core/llmResolver");
const { executeWithFallback } = require("./core/fallbackEngine");

function asString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

/**
 * Main MyAI Processor.
 *
 * Orchestrates:
 *   1. Pipeline resolution (direct or text-bridge)
 *   2. Per-step LLM resolution + execution with fallback
 *   3. Result aggregation
 *
 * @param {Object} request
 * @param {Object} request.widget - Widget config from DB/frontend
 * @param {string|Object} request.input - Text or { filePath, path, mimeType, ... }
 * @param {string} request.mode - 'best' | 'cheap' | 'fast'
 * @param {string} request.userId
 * @param {string} request.userEmail
 * @param {Object} request.options - { temperature, ... }
 *
 * @returns {Promise<{success: boolean, data: Object}>}
 */
async function processRequest(request = {}) {
  console.log("[TRACE] myaiProcessor.processRequest enter traceId=", request?.traceId || request?.userEmail || "<no-traceId>", {
    widgetInputType: request?.widget?.inputType,
    widgetOutputType: request?.widget?.outputType,
    mode: request?.mode,
  });
  request.traceId = request.traceId || request?.userEmail || "<no-traceId>";
  const {
    widget = {},
    input = "",
    mode = "best",
    userId = "",
    userEmail = "",
    options = {},

    // optional widget payload (forwarded from frontend)
    widgetPayload,
  } = request;

  // ── Preserve unknown widget payload fields unchanged ───────────────
  // Support multiple legacy locations:
  // - request.widgetPayload
  // - request.widget.payload
  // - request.widgetPayload is sometimes a string in multipart contexts
  let resolvedWidgetPayload = widgetPayload;
  if (
    resolvedWidgetPayload === undefined &&
    widget &&
    typeof widget === 'object' &&
    widget.payload !== undefined
  ) {
    resolvedWidgetPayload = widget.payload;
  }

  if (typeof resolvedWidgetPayload === 'string') {
    const trimmed = resolvedWidgetPayload.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        resolvedWidgetPayload = JSON.parse(trimmed);
      } catch (_) {
        // keep string as-is
      }
    }
  }

  // ── Normalize widget config (do not drop payload) ───────────────────
  const widgetConfig = {
    widgetName: asString(widget.widgetName),
    visitCategory: asString(widget.visitCategory),
    inputType: asString(widget.inputType || "text"),
    outputType: asString(widget.outputType || widget.outputRenderer || "text"),
    mode: asString(mode || widget.mode || "best"),

    // keep for prompt builder / future widgets
    ...(resolvedWidgetPayload && typeof resolvedWidgetPayload === 'object'
      ? { payload: resolvedWidgetPayload }
      : {}),
  };

  if (!widgetConfig.inputType || !widgetConfig.outputType) {
    throw new Error("inputType and outputType are required");
  }

  // ── Resolve pipeline ─────────────────────────────────────────────────
  const { executionPlan } = await resolvePipeline(widgetConfig);

  if (!executionPlan || executionPlan.length === 0) {
    throw new Error("Could not resolve execution pipeline");
  }

  // ── Normalize input ──────────────────────────────────────────────────
  const normalizedInput =
    typeof input === "object"
      ? input
      : String(input || "").trim();

  // ── Execute with fallback ────────────────────────────────────────────
  const executionResult = await executeWithFallback(executionPlan, normalizedInput, {
    mode: widgetConfig.mode,
    temperature: options.temperature,
    payload: widgetConfig.payload,
  });

  // ── Aggregate metrics ────────────────────────────────────────────────
  const totalTokens = executionResult.stepResults.reduce(
    (sum, s) => sum + (s.tokenUsage?.totalTokens || 0),
    0
  );

  const finalStep = executionResult.stepResults[executionResult.stepResults.length - 1];
  const finalModel = finalStep?.modelUsed || "unknown";
  const finalProvider = finalStep?.provider || "unknown";

  // ── Build response ───────────────────────────────────────────────────
  const response = {
    success: true,
    data: {
      response: executionResult.finalResult,
      modelUsed: finalModel,
      provider: finalProvider,
      pipeline: executionPlan,
      stepResults: executionResult.stepResults,
      totalTokens,
      userId: asString(userId),
      userEmail: asString(userEmail),
      widget: widgetConfig,
      errors:
        executionResult.errors.length > 0 ? executionResult.errors : undefined,
    },
  };

  return response;
}

module.exports = {
  processRequest,
};


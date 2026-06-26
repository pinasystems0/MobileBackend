"use strict";
const axios = require("axios");
const { resolveLLM } = require("./llmResolver");
const { executeModel } = require("./modelExecutor");

/**
 * Execute a pipeline step with fallback support.
 *
 * @param {Object} step - { step: number, from: string, to: string }
 * @param {*} inputData - Current input for this step
 * @param {string} mode - 'best' | 'cheap' | 'fast'
 * @param {Object} options - Extra options (temperature, etc.)
 * @returns {Promise<{result, modelUsed, tokenUsage, errors}>}
 */
async function executeStepWithFallback(step, inputData, mode = "best", options = {}) {
  const stepWidget = { inputType: step.from, outputType: step.to };
  const { selectedModel, fallbackModels } = await resolveLLM(stepWidget, mode);

  if (!selectedModel) {
    throw new Error(`No active model found for step ${step.step} (${step.from} → ${step.to})`);
  }

  const candidates = [selectedModel, ...fallbackModels];
  const errors = [];

  for (let attempt = 0; attempt < candidates.length; attempt++) {
    const model = candidates[attempt];
    const modelName = model.modelIdentifier || model.llmName || "unknown";

    try {
    console.log("[TRACE] fallbackEngine.executeStepWithFallback calling executeModel traceId=", options?.traceId || "<no-traceId>", {
      step: step.step,
      model: modelName,
      from: step.from,
      to: step.to,
    });
    const execResult = await executeModel(model, inputData, options);
      return {
        result: execResult.result,
        modelUsed: modelName,
        provider: model.companyName || model.apiType || "unknown",
        tokenUsage: execResult.tokenUsage,
        metadata: execResult.metadata,
        errors,
      };
    } catch (err) {
      const errorMsg = err?.message || "Unknown execution error";
      errors.push({
        step: step.step,
        model: modelName,
        error: errorMsg,
      });
    }
  }

  // FINAL OLLAMA FALLBACK
try {
  const ollamaUrl = process.env.OLLAMA_BASE_URL;
  const endpoint = ollamaUrl.endsWith("/api/chat")
  ? ollamaUrl
  : `${ollamaUrl}/api/chat`;

  if (ollamaUrl && (step.from || "").toLowerCase() === "text" && step.to === "text") {
    const ollamaResponse = await axios.post(
      endpoint,
      {
        model: "gemma3n:e4b",
        messages: [
          {
            role: "user",
            content:
              typeof inputData === "string"
                ? inputData
                : JSON.stringify(inputData),
          },
        ],
        stream: false,
      },
      {
        timeout: Number(process.env.LOCAL_LLM_TIMEOUT_MS || 180000),
      }
    );

    return {
      result:
        ollamaResponse.data?.message?.content ||
        "No response from Ollama",
      modelUsed: "gemma3n:e4b",
      provider: "Ollama Fallback",
      tokenUsage: {
        totalTokens: 0,
      },
      metadata: {
        fallback: true,
      },
      errors,
    };
  }
} catch (ollamaErr) {
  errors.push({
    step: step.step,
    model: "ollama-fallback",
    error: ollamaErr.message,
  });
}

  throw new Error(
    `All models failed for step ${step.step} (${step.from} → ${step.to}). ` +
      `Errors: ${errors.map((e) => `${e.model}: ${e.error}`).join("; ")}`
  );
}

/**
 * Execute a full pipeline with per-step fallback.
 *
 * @param {Array} executionPlan - [{ step, from, to }, ...]
 * @param {*} initialInput - Starting input
 * @param {Object} options - { mode, temperature, ... }
 * @returns {Promise<{stepResults: Array, finalResult: *, errors: Array}>}
 */
async function executeWithFallback(executionPlan, initialInput, options = {}) {
  console.log("[TRACE] fallbackEngine.executeWithFallback enter traceId=", options?.traceId || "<no-traceId>", {
    steps: executionPlan?.length,
    mode: options?.mode,
  });
  options.traceId = options.traceId || "<no-traceId>";
  let currentInput = initialInput;
  const stepResults = [];
  const allErrors = [];
  const mode = options.mode || "best";

  for (const step of executionPlan) {
    try {
      const stepOutput = await executeStepWithFallback(step, currentInput, mode, options);

      stepResults.push({
        step: step.step,
        from: step.from,
        to: step.to,
        modelUsed: stepOutput.modelUsed,
        provider: stepOutput.provider,
        result: stepOutput.result,
        tokenUsage: stepOutput.tokenUsage,
      });

      allErrors.push(...stepOutput.errors);
      currentInput = stepOutput.result;
    } catch (err) {
      const errorMsg = err?.message || "Unknown step execution error";
      allErrors.push(errorMsg);
      return {
        stepResults,
        finalResult: null,
        errors: allErrors,
      };
    }
  }

  return {
    stepResults,
    finalResult: currentInput,
    errors: allErrors,
  };
}

module.exports = {
  executeWithFallback,
  executeStepWithFallback,
};


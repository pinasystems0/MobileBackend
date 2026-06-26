"use strict";

const LlmLimitsMaster = require("../../models/llmLimitsMaster.model");

function asString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function extractWidgetTypes(widgetConfig = {}) {
  const inputType = asString(widgetConfig.inputType || widgetConfig.from).toLowerCase();
  const outputType = asString(
    widgetConfig.outputType || widgetConfig.outputRenderer || widgetConfig.to
  ).toLowerCase();

  // Normalize "file" → "audio" for backward compatibility with legacy widgets
  const normalizedInput = inputType === "file" ? "audio" : inputType;

  return { inputType: normalizedInput || "text", outputType: outputType || "text" };
}

async function resolveLLM(widgetConfig, mode = "best") {
  const { inputType, outputType } = extractWidgetTypes(widgetConfig);

  const models =
  await LlmLimitsMaster.findByConversionWithKey(
    inputType,
    outputType
  );

  if (!models || models.length === 0) {
    throw new Error(
      `No active model found for ${inputType} \u2192 ${outputType}`
    );
  }

  const sorted = [...models];

  if (mode === "cheap") {
    sorted.sort((a, b) => {
      const costA = a.costInINR?.flatCostPerRequest || 0;
      const costB = b.costInINR?.flatCostPerRequest || 0;
      if (costA !== costB) return costA - costB;
      return (a.costInINR?.inputCostPer1M || 0) - (b.costInINR?.inputCostPer1M || 0);
    });
  } else if (mode === "fast") {
    sorted.sort((a, b) => {
      const isLocalA = a.apiType === "local" ? 1 : 0;
      const isLocalB = b.apiType === "local" ? 1 : 0;
      if (isLocalA !== isLocalB) return isLocalB - isLocalA;
      return (b.preference || 0) - (a.preference || 0);
    });
  } else {
    // mode === "best" (default)
    sorted.sort((a, b) => (b.preference || 0) - (a.preference || 0));

    console.log(
      "SORTED =>",
      sorted.map(x => ({
        model: x.modelIdentifier,
        pref: x.preference
      }))
    );

    // FORCE MISTRAL FIRST
    const mistral = sorted.find(
      x => x.modelIdentifier === "mistral-small-latest"
    );

    if (mistral) {
      sorted.unshift(
        sorted.splice(sorted.indexOf(mistral), 1)[0]
      );
    }

    console.log(
      "FINAL ORDER =>",
      sorted.map(x => x.modelIdentifier)
    );
  }

  return {
    selectedModel: sorted[0],
    fallbackModels: sorted.slice(1),
  };
}

async function resolvePipeline(widgetConfig) {
  console.log("[TRACE] llmResolver.resolvePipeline enter traceId=", widgetConfig?.traceId || "<no-traceId>", {
    inputType: widgetConfig?.inputType,
    outputType: widgetConfig?.outputType,
    widgetMode: widgetConfig?.mode,
  });
  widgetConfig.traceId = widgetConfig.traceId || widgetConfig?.userEmail || "<no-traceId>";
  const { inputType, outputType } = extractWidgetTypes(widgetConfig);

  // Same type → single step
  if (inputType === outputType) {
    return {
      executionPlan: [{ step: 1, from: inputType, to: outputType }],
    };
  }

  // Check direct match in DB
  const direct = await LlmLimitsMaster.findOne({
    "conversionType.from": inputType,
    "conversionType.to": outputType,
    isActive: true,
  });

  if (direct) {
    return {
      executionPlan: [{ step: 1, from: inputType, to: outputType }],
    };
  }

  // Simple TEXT bridge (max 2 steps) — validate both halves exist in DB
  if (inputType !== "text" && outputType !== "text") {
    const step1 = await LlmLimitsMaster.findOne({
      "conversionType.from": inputType,
      "conversionType.to": "text",
      isActive: true,
    });

    const step2 = await LlmLimitsMaster.findOne({
      "conversionType.from": "text",
      "conversionType.to": outputType,
      isActive: true,
    });

    if (step1 && step2) {
      return {
        executionPlan: [
          { step: 1, from: inputType, to: "text" },
          { step: 2, from: "text", to: outputType },
        ],
      };
    }

    throw new Error(
      `No valid pipeline found for ${inputType} \u2192 ${outputType}`
    );
  }

  // One side is text but no direct model found
  return {
    executionPlan: [{ step: 1, from: inputType, to: outputType }],
  };
}

module.exports = {
  resolveLLM,
  resolvePipeline,
  extractWidgetTypes,
};
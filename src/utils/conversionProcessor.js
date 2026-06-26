const LlmLimitsMaster = require("../models/llmLimitsMaster.model");

const runConversionPipeline = async ({
  from,
  to,
  input,
  filePath,
  executeModel,
}) => {
  let data = input;
  const key = `${from.toLowerCase()}-${to.toLowerCase()}`;

  const runStage = async (conversionKey, inputData) => {
    console.log("🔍 STAGE:", conversionKey);
    const [stageFrom, stageTo] = conversionKey.split("-");
    console.log("🔍 QUERY FROM/TO:", stageFrom, "→", stageTo);
    
    const models = await LlmLimitsMaster.find({
      "conversionType.from": stageFrom,
      "conversionType.to": stageTo,
      isActive: true,
    }).sort({ preference: -1 });
    
    console.log("🔍 MODELS FOUND:", models.length, "models");
    
    if (models.length === 0) {
      throw new Error(`No active models found for ${conversionKey}`);
    }
    
    console.log("🔍 FIRST MODEL:", models[0] ? models[0].modelIdentifier : "NONE");

    let lastError;

    for (const model of models) {
      try {
        const result = await executeModel(model, inputData);
        
        // Ensure result has proper format
        if (!result || typeof result !== 'object') {
          throw new Error(`Invalid result from ${model.modelIdentifier}`);
        }
        
        // Extract content based on conversion type
        let outputContent =
          result.answer ||
          result.content ||
          result.text ||
          result.response;
        
        if (!outputContent) {
          throw new Error(`No content in response from ${model.modelIdentifier}`);
        }
        
        console.log(`✅ ${model.modelIdentifier} succeeded for ${conversionKey}`);
        
        // Return standardized format with preserved responseData and tokenUsage
        return {
          success: true,
          answer: outputContent,
          content: outputContent,
          responseData: result.responseData,
          tokenUsage: result.tokenUsage,
          metadata: {
            model: model.modelIdentifier,
            from: stageFrom,
            to: stageTo,
            ...result.metadata
          }
        };
      } catch (err) {
        lastError = err;
        console.log(`❌ ${model.modelIdentifier} failed:`, err.message);
      }
    }

    throw new Error(`All models failed for ${conversionKey}. Last error: ${lastError?.message}`);
  };

  try {
    switch (key) {
      // Image conversions
      case "image-text":
        data = await runStage("image-text", data);
        return data;

      case "image-audio":
        data = await runStage("image-text", data);
        data = await runStage("text-audio", data.content);
        return data;

      case "image-video":
        data = await runStage("image-text", data);
        data = await runStage("text-video", data.content);
        return data;

      // Audio conversions
      case "audio-text":
        data = await runStage("audio-text", data);
        return data;

      case "audio-image":
        data = await runStage("audio-text", data);
        data = await runStage("text-image", data.content);
        return data;

      case "audio-video":
        data = await runStage("audio-text", data);
        data = await runStage("text-video", data.content);
        return data;

      // Video conversions
      case "video-text":
        data = await runStage("video-text", data);
        return data;

      case "video-image":
        data = await runStage("video-text", data);
        data = await runStage("text-image", data.content);
        return data;

      case "video-audio":
        data = await runStage("video-text", data);
        data = await runStage("text-audio", data.content);
        return data;

      // Text conversions (direct)
      case "text-text":
      case "text-image":
      case "text-audio":
      case "text-video":
        data = await runStage(key, data);
        return data;

      // Unknown conversion
      default:
        console.log(`⚠️ No pipeline defined for ${key}, checking for direct model`);
        
        // Try direct model for unknown conversions
        const directModels = await LlmLimitsMaster.find({
          "conversionType.from": from.toLowerCase(),
          "conversionType.to": to.toLowerCase(),
          isActive: true,
        }).sort({ preference: -1 });
        
        if (directModels.length > 0) {
          return await runStage(key, data);
        }
        
        return {
          success: false,
          error: `No pipeline or direct model found for conversion: ${from} → ${to}`,
          available: false
        };
    }
  } catch (error) {
    console.error("❌ Pipeline failed:", error);
    return {
      success: false,
      error: error.message,
      pipeline: key
    };
  }
};

module.exports = { runConversionPipeline };
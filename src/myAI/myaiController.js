/**
 * ------------------------------------------------------------
 * 📁 File: myaiController.js
 * 📂 Module: MyAI (Backend)
 *
 * 🧠 Purpose:
 * Express route controllers/handlers for MyAI API endpoints.
 *
 * ⚙️ Responsibilities:
 * - Input validation (userEmail/query/file)
 * - Error formatting with status codes
 * - Delegates to myaiService methods
 *
 * 🔗 Frontend Connection:
 * - Handled by myaiRoutes → called by Flutter service
 * - All /myai/* endpoints (widgets/history/search/etc.)
 * - Data Flow:
 *   Express req → validate → service → res.json({success, data/error})
 *
 * 📦 Data Used:
 * - req.query/body/params/file
 *
 * 🔗 Connected Backend Files:
 * - myaiRoutes.js → binds these functions
 * - myaiService.js → all service calls
 *
 * 🔗 Connected Frontend:
 * - myai_api_service.dart → HTTP to these endpoints
 *
 * 🧩 Type:
 * Controller (Route Handlers)
 *
 * ⚠️ Notes:
 * - Do NOT modify logic here
 * - Request/response layer
 * ------------------------------------------------------------
 */
const myaiService = require("./myaiService");

function getErrorMessage(error) {
  return (
    error?.response?.data?.error?.message ||
    error?.response?.data?.error ||
    error?.response?.data?.message ||
    error?.message ||
    "Unknown error"
  );
}

function getStatusCode(error, fallback = 500) {
  if (error?.statusCode && Number.isInteger(error.statusCode)) {
    return error.statusCode;
  }
  if (error?.response?.status && Number.isInteger(error.response.status)) {
    return error.response.status;
  }
  return fallback;
}

exports.getWidgets = async (req, res) => {
  try {
    const widgets = await myaiService.getWidgets(req.query || {});
    return res.json({ success: true, data: widgets });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.getUserWidgets = async (req, res) => {
  try {
    const userEmail = String(req.query.userEmail || "").trim();
    if (!userEmail) {
      return res.status(400).json({ success: false, error: "userEmail is required." });
    }

    const widgets = await myaiService.getUserWidgets(userEmail);
    return res.json({ success: true, data: widgets });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.addUserWidget = async (req, res) => {
  try {
    const { userEmail, widgetName, widgetId } = req.body || {};
    const added = await myaiService.addUserWidget(userEmail, widgetName, widgetId);
    return res.json({
      success: true,
      data: {
        added,
        widgetName: String(widgetName || ""),
      },
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.removeUserWidget = async (req, res) => {
  try {
    const { userEmail, widgetName } = req.body || {};
    await myaiService.removeUserWidget(userEmail, widgetName);
    return res.json({ success: true });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.getHistory = async (req, res) => {
  try {
    const userEmail = String(req.query.userEmail || "").trim();
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const widgetType = String(req.query.widgetType || "").trim();
    if (!userEmail) {
      return res.status(400).json({ success: false, error: "userEmail is required." });
    }

    const history = await myaiService.getHistory(userEmail, page, limit, widgetType);
    return res.json({ success: true, data: history });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.saveHistory = async (req, res) => {
  try {
    const userEmail = String(req.body?.userEmail || "").trim();
    if (!userEmail) {
      return res.status(400).json({ success: false, error: "userEmail is required." });
    }

    const result = await myaiService.saveHistory(userEmail, req.body || {});
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.deleteHistory = async (req, res) => {
  try {
    const historyId = String(req.params.historyId || "").trim();
    const userEmail = String(req.query.userEmail || req.body?.userEmail || "").trim();

    if (!historyId) {
      return res.status(400).json({ success: false, error: "historyId is required." });
    }

    const deleted = await myaiService.deleteHistory(historyId, userEmail || undefined);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "History item not found." });
    }

    return res.json({ success: true });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.search = async (req, res) => {
  try {
    const query = String(req.body?.query || req.body?.input || "").trim();
    if (!query) {
      return res.status(400).json({ success: false, error: "query is required." });
    }

    const result = await myaiService.search(query, req.body || {});
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.transcribe = async (req, res) => {
  try {
    // ── DEBUG: multipart + request inspection (audio transcription only) ─────────────
    console.log("[DEBUG] /api/myai/transcribe ENTER", {
      traceId: req.__myaiTraceId || req.headers["x-trace-id"] || undefined,
      contentType: req.headers["content-type"],
      hasFile: Boolean(req.file),
      fileFieldName: req.file?.fieldname,
      fileOriginalName: req.file?.originalname,
      fileMime: req.file?.mimetype,
      fileSize: req.file?.size,
      bodyKeys: Object.keys(req.body || {}),
      body: req.body,
    });

    if (!req.file) {
      return res.status(400).json({ success: false, error: "audio file is required." });
    }

    const result = await myaiService.transcribe(req.file, {
      language: req.body?.language,
      prompt: req.body?.prompt,
      type: req.body?.type,
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.scheduler = async (req, res) => {
  try {
    const result = await myaiService.schedule(req.body || {});
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(400).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.fetchVisitNames = async (req, res) => {
  try {
    const widgets = await myaiService.getWidgets({});
    const visitNames = widgets
      .map((item) => item.visitName || item.widgetName)
      .filter(Boolean);
    return res.json({ success: true, data: visitNames });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

// 👉 NEW: Ready Content APIs

exports.getContent = async (req, res) => {
  try {
    const userEmail = String(req.query.userEmail || "").trim();
    const status = String(req.query.status || "").trim();
    const limit = Number(req.query.limit || 20);
    const board = String(req.query.board || "").trim();
    const standard = String(req.query.standard || "").trim();
    const subjectName = String(req.query.subjectName || "").trim();
    const chapterName = String(req.query.chapterName || "").trim();
    const contentType = String(req.query.contentType || "").trim();

    if (!userEmail) {
      return res.status(400).json({
        success: false,
        error: "userEmail is required.",
      });
    }

    const data = await myaiService.getContent(userEmail, {
      status,
      limit,
      board,
      standard,
      subjectName,
      chapterName,
      contentType,
    });

    return res.json({
      success: true,
      data,
    });

  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.getContentFilters = async (req, res) => {
  try {
    const userEmail = String(req.query.userEmail || "").trim();
    const status = String(req.query.status || "").trim();

    if (!userEmail) {
      return res.status(400).json({
        success: false,
        error: "userEmail is required.",
      });
    }

    const data = await myaiService.getContentFilters(userEmail, { status });

    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.getContentById = async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const userEmail = String(req.query.userEmail || "").trim();
    if (!id) {
      return res.status(400).json({
        success: false,
        error: "content id is required.",
      });
    }

    const data = await myaiService.getContentById(id, userEmail);

    return res.json({
      success: true,
      data,
    });
  } catch (error) {
    return res.status(getStatusCode(error)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

// 👉 NEW: Unified Chat endpoint (text + audio → Transcript)
exports.unifiedChat = async (req, res) => {
  try {
    const { userId, widgetType, inputType, text } = req.body || {};
    const audioFile = req.file;

    if (!userId) {
      return res.status(400).json({ success: false, error: "userId required" });
    }
    if (!widgetType) {
      return res.status(400).json({ success: false, error: "widgetType required" });
    }
    if (!inputType || !['text', 'audio'].includes(inputType)) {
      return res.status(400).json({ success: false, error: "inputType must be 'text' or 'audio'" });
    }

    const result = await myaiService.handleUnifiedChat({
      userId: String(userId).trim(),
      widgetType: String(widgetType).trim(),
      inputType,
      text: String(text || '').trim(),
      audioFile
    });

    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(getStatusCode(error, 400)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};

exports.processWidget = async (req, res) => {
  const traceId = req.__myaiTraceId || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  console.log("[TRACE] myaiController.processWidget enter traceId=", traceId, {
    hasFile: Boolean(req.file),
    bodyKeys: Object.keys(req.body || {}),
  });
  try {
    console.log("REQ.BODY =>", JSON.stringify(req.body, null, 2));

    // Backward compatible: support both legacy top-level widget fields
    // and newer widgetPayload forwarded from the frontend.

    const {
      widgetName,
      visitCategory,
      inputType,
      outputType,
      mode,
      input,
      userId,
      userEmail,

      // Optional new payload
      widgetPayload,
    } = req.body || {};

    if (!inputType || !outputType) {
      return res.status(400).json({
        success: false,
        error: "inputType and outputType are required",
      });
    }

    const widgetInput = req.file
      ? {
          filePath: req.file.path,
          originalname: req.file.originalname,
          mimetype: req.file.mimetype,
        }
      : input;

    // Preserve unknown payload fields unchanged.
    // If multipart sent it as a JSON-string, try to parse.
    let resolvedWidgetPayload = widgetPayload;
    if (typeof widgetPayload === 'string') {
      const trimmed = widgetPayload.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          resolvedWidgetPayload = JSON.parse(trimmed);
        } catch (_) {
          // If parsing fails, keep the original string.
          resolvedWidgetPayload = widgetPayload;
        }
      }
    }

    const result = await myaiService.processWidgetRequest({
      widget: {
        widgetName: String(widgetName || "").trim(),
        visitCategory: String(visitCategory || "").trim(),
        inputType: String(inputType).trim(),
        outputType: String(outputType).trim(),
        mode: String(mode || "best").trim(),
      },
      input: widgetInput,
      mode: String(mode || "best").trim(),
      userId: String(userId || "").trim(),
      userEmail: String(userEmail || "").trim(),

      // Forward the payload at top-level so myaiProcessor can keep it.
      ...(resolvedWidgetPayload !== undefined
        ? { widgetPayload: resolvedWidgetPayload }
        : {}),
    });


    console.log(
      "FINAL MYAI RESULT =>",
      JSON.stringify(result, null, 2)
    );

    return res.json(result);
  } catch (error) {

    console.error(
      "PROCESS WIDGET ERROR =>",
      error
    );

    return res.status(getStatusCode(error, 500)).json({
      success: false,
      error: getErrorMessage(error),
    });
  }
};
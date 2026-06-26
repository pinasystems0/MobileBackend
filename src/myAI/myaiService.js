/**
 * ------------------------------------------------------------
 * 📁 File: myaiService.js
 * 📂 Module: MyAI (Backend)
 *
 * 🧠 Purpose:
 * Core business logic service for all MyAI operations.
 *
 * ⚙️ Responsibilities:
 * - Widgets/history CRUD (Widget/UserWidget/Conversion models)
 * - Search: Bing/Google/GPT(OpenAI/Groq)
 * - Transcribe: LLM Master driven
 * - Scheduler: MyAiSchedulerJob
 * - Widget config resolution
 *
 * 🔗 Frontend Connection:
 * - Called by controllers → Flutter via routes
 * - All /myai/* logic here
 * - Data Flow:
 *   Controller → this.method → external API/DB → processed result
 *
 * 📦 Data Used:
 * - Mongoose models, axios, child_process(spawn)
 *
 * 🔗 Connected Backend Files:
 * - myaiController.js → delegates here
 * - models/* → Widget/UserWidget/Conversion/MyAiSchedulerJob
 *
 * 🔗 Connected Frontend:
 * - myai_api_service.dart → triggers these operations
 *
 * 🧩 Type:
 * Service (Business Logic)
 *
 * ⚠️ Notes:
 * - Do NOT modify logic here
 * - Heart of MyAI functionality
 * ------------------------------------------------------------
 */
const axios = require("axios");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const mongoose = require("mongoose");

const Counter = require("../models/counter");
const Conversion = require("../models/Conversion");
const WidgetModel = require("../widgets/models/Widget");
const UserWidgetModel = require("../widgets/models/UserWidget");
const MyAiSchedulerJob = require("./model");
const LlmLimitsMaster = require("../models/llmLimitsMaster.model");
const FormData = require("form-data");

const Transcript = require("../models/Transcript");
const myaiProcessor = require("./myaiProcessor");

const OPENAI_CHAT_ENDPOINT = "https://api.openai.com/v1/chat/completions";
const GROQ_CHAT_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";
const BING_SEARCH_ENDPOINT =
  process.env.BING_SEARCH_ENDPOINT || "https://api.bing.microsoft.com/v7.0/search";
const GOOGLE_SEARCH_ENDPOINT =
  process.env.GOOGLE_SEARCH_ENDPOINT || "https://www.googleapis.com/customsearch/v1";

function asString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeWidgetName(name) {
  return asString(name).toLowerCase();
}

function normalizeWidgetKey(name) {
  return asString(name).toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const DEFAULT_SEARCH_EXECUTION = {
  type: "tool",
  screenType: "chat",
  action: "search",
  apiEndpoint: "/api/myai/search",
  inputType: "text",
  outputRenderer: "text",
  outputTemplate: "default",
  inputLabel: "Ask anything",
  heading: "AI Workspace",
  description: "Ask a question and get an AI-powered response.",
  outputTitle: "Response",
  payload: { type: "gpt" },
  studyConfig: {},
  uiConfig: {},
};

const WIDGET_KEY_ALIASES = {
  google: "googlesearch",
  bing: "bingsearch",
  gpt: "gptsearch",
  aisearch: "gptsearch",
  textgenerator: "gptsearch",
  transcription: "audiotranscription",
  speechtotext: "audiotranscription",
  audiototext: "audiotranscription",
  meetingscheduler: "meetingnotes",
  meetingsummary: "meetingnotes",
  actionitems: "meetingnotes",
  healthcare: "medicalai",
  healthcaremedicalai: "medicalai",
};

const EXACT_WIDGET_EXECUTION = {
  googlesearch: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "list",
    outputTemplate: "search_results",
    inputLabel: "Search query",
    heading: "Google Search",
    description: "Search the web and browse ranked results in one shared screen.",
    outputTitle: "Results",
    payload: { type: "google" },
  },
  bingsearch: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "list",
    outputTemplate: "search_results",
    inputLabel: "Search query",
    heading: "Bing Search",
    description: "Run web searches with a dynamic results layout.",
    outputTitle: "Results",
    payload: { type: "bing" },
  },
  gptsearch: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "text",
    outputTemplate: "default",
    inputLabel: "Ask anything",
    heading: "GPT Search",
    description: "Use AI to answer open-ended questions and summarize information.",
    outputTitle: "Answer",
    payload: { type: "gpt" },
  },
  translator: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "text",
    outputTemplate: "translation",
    inputLabel: "Text to translate",
    heading: "Translator",
    description: "Translate text with the same chat UI but a different response format.",
    outputTitle: "Translation",
    payload: { type: "gpt", mode: "translate" },
  },
  audiotranscription: {
    type: "tool",
    screenType: "upload",
    action: "transcribe",
    apiEndpoint: "/api/myai/transcribe",
    inputType: "file",
    outputRenderer: "text",
    outputTemplate: "transcript",
    inputLabel: "Pick an audio file",
    heading: "Audio Transcription",
    description: "Upload audio and receive a readable transcript.",
    outputTitle: "Transcript",
    payload: {},
  },
  meetingnotes: {
    type: "tool",
    screenType: "upload",
    action: "scheduler",
    apiEndpoint: "/api/myai/scheduler",
    inputType: "audio",
    outputRenderer: "json",
    outputTemplate: "scheduler_plan",
    inputLabel: "Record or upload meeting audio",
    heading: "Meeting Notes",
    description: "Record meeting audio or upload audio file to generate structured notes and action items.",
    outputTitle: "Meeting Plan",
    payload: {},
  },
  legalai: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "text",
    outputTemplate: "legal_guidance",
    inputLabel: "Ask a legal question",
    heading: "Legal AI",
    description: "Use the same shared screen with legal-focused prompting and output.",
    outputTitle: "Legal Guidance",
    payload: { type: "gpt", mode: "legal" },
  },
  medicalai: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "text",
    outputTemplate: "medical_guidance",
    inputLabel: "Ask a medical question",
    heading: "Medical AI",
    description: "Use the same shared screen with medical-focused prompting and output.",
    outputTitle: "Medical Guidance",
    payload: { type: "gpt", mode: "medical" },
  },
  deepfakecheck: {
    type: "tool",
    screenType: "upload",
    action: "safety",
    apiEndpoint: "/api/deepfake/check",
    inputType: "file",
    outputRenderer: "json",
    outputTemplate: "risk_report",
    inputLabel: "Pick image or video",
    heading: "Deepfake Check",
    description: "Upload media to receive a structured authenticity report.",
    outputTitle: "Analysis",
    payload: { fileField: "media" },
  },
  plagiarismcheck: {
    type: "tool",
    screenType: "form",
    action: "safety",
    apiEndpoint: "/api/plagiarism/scan",
    inputType: "text",
    outputRenderer: "json",
    outputTemplate: "plagiarism_report",
    inputLabel: "Paste text to scan",
    heading: "Plagiarism Check",
    description: "Scan text and return a structured originality report.",
    outputTitle: "Scan Report",
    payload: { type: "plagiarism" },
  },
};

const CATEGORY_EXECUTION_DEFAULTS = {
  search: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "text",
    outputTemplate: "default",
    inputLabel: "Search query",
    heading: "Search",
    description: "Search and AI answers in a reusable chat workflow.",
    outputTitle: "Response",
    payload: { type: "gpt" },
  },
  translate: {
    type: "tool",
    screenType: "chat",
    action: "search",
    apiEndpoint: "/api/myai/search",
    inputType: "text",
    outputRenderer: "text",
    outputTemplate: "translation",
    inputLabel: "Text to translate",
    heading: "Translate",
    description: "Use a shared screen for translation tasks.",
    outputTitle: "Translation",
    payload: { type: "gpt", mode: "translate" },
  },
  audio: {
    type: "tool",
    screenType: "upload",
    action: "transcribe",
    apiEndpoint: "/api/myai/transcribe",
    inputType: "file",
    outputRenderer: "text",
    outputTemplate: "transcript",
    inputLabel: "Pick an audio file",
    heading: "Transcription",
    description: "Upload audio and receive text output in a shared screen.",
    outputTitle: "Transcript",
    payload: {},
  },
  scheduler: {
    type: "tool",
    screenType: "form",
    action: "scheduler",
    apiEndpoint: "/api/myai/scheduler",
    inputType: "text",
    outputRenderer: "json",
    outputTemplate: "scheduler_plan",
    inputLabel: "Enter your request",
    heading: "Scheduler",
    description: "Create structured scheduling output from text prompts.",
    outputTitle: "Plan",
    payload: {},
  },
  ai: DEFAULT_SEARCH_EXECUTION,
  study: {
    type: "study",
    screenType: "study",
    action: "study",
    apiEndpoint: "/api/myai/content",
    inputType: "text",
    outputRenderer: "study",
    outputTemplate: "study_sections",
    inputLabel: "Choose a chapter",
    heading: "Study Workspace",
    description: "Browse board, class, subject, and chapter inside one reusable screen.",
    outputTitle: "Study Material",
    payload: {},
    studyConfig: {
      flow: ["board", "class", "subject", "chapter"],
      sections: ["summary", "notes", "mcq", "test"],
    },
    uiConfig: {},
  },
};

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidDate(value) {
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

function asPlainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value }
    : {};
}

function startCase(value) {
  return asString(value)
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function firstNonEmpty(...values) {
  for (const value of values) {
    const clean = asString(value);
    if (clean) return clean;
  }
  return "";
}

function normalizeWidgetType(value, fallback = "tool") {
  return asString(value).toLowerCase() === "study" ? "study" : fallback;
}

function normalizeScreenType(value, fallback = "base") {
  const normalized = asString(value).toLowerCase();
  if (["chat", "upload", "study", "list", "form", "base"].includes(normalized)) {
    return normalized;
  }
  return fallback;
}

function inferWidgetType(widget = {}, execution = {}) {
  if (normalizeWidgetType(widget.type, "") === "study") {
    return "study";
  }

  if (normalizeScreenType(widget.screenType, "") === "study") {
    return "study";
  }

  if (normalizeWidgetType(execution.type, "") === "study") {
    return "study";
  }

  const categoryKey = normalizeWidgetKey(widget.visitCategory);
  return categoryKey === "study" ? "study" : "tool";
}

function inferScreenType(widget = {}, execution = {}, type = "tool") {
  const explicit = normalizeScreenType(widget.screenType, "");
  if (explicit) return explicit;

  const configured = normalizeScreenType(execution.screenType, "");
  if (configured) return configured;

  if (type === "study") return "study";

  const action = firstNonEmpty(widget.action, execution.action).toLowerCase();
  const inputType = firstNonEmpty(widget.inputType, execution.inputType).toLowerCase();
  const outputRenderer = firstNonEmpty(widget.outputRenderer, execution.outputRenderer).toLowerCase();

  if (action === "transcribe" || inputType === "file") return "upload";
  if (action === "scheduler" || outputRenderer === "json") return "form";
  if (action === "search") return "chat";

  return "base";
}

function inferOutputTemplate(widget = {}, execution = {}, payload = {}, type = "tool") {
  const explicit = firstNonEmpty(widget.outputTemplate, execution.outputTemplate);
  if (explicit) return explicit;

  if (type === "study") return "study_sections";

  const action = firstNonEmpty(widget.action, execution.action).toLowerCase();
  const mode = firstNonEmpty(payload.mode, payload.template, widget.visitCategory).toLowerCase();
  const apiEndpoint = firstNonEmpty(widget.apiEndpoint, execution.apiEndpoint).toLowerCase();
  const widgetName = firstNonEmpty(widget.widgetName, widget.visitName).toLowerCase();

  if (action === "transcribe") {
    if (mode.includes("legal") || widgetName.includes("legal")) return "legal_deposition";
    if (mode.includes("medical") || widgetName.includes("medical")) return "medical_notes";
    return "transcript";
  }

  if (action === "scheduler") return "scheduler_plan";
  if (action === "safety" && apiEndpoint.endsWith("/plagiarism/scan")) return "plagiarism_report";
  if (action === "safety") return "risk_report";
  if (mode.includes("translate")) return "translation";
  if (mode.includes("legal")) return "legal_guidance";
  if (mode.includes("medical")) return "medical_guidance";
  if (payload.type === "google" || payload.type === "bing") return "search_results";

  return "default";
}

function inferHeading(widget = {}, execution = {}, outputTemplate = "", type = "tool") {
  const explicit = firstNonEmpty(widget.heading, execution.heading);
  if (explicit) return explicit;

  if (type === "study") return firstNonEmpty(widget.widgetName, widget.visitName, "Study Workspace");

  switch (outputTemplate) {
    case "legal_deposition":
      return "Legal Deposition";
    case "medical_notes":
      return "Medical Notes";
    default:
      return firstNonEmpty(widget.widgetName, widget.visitName, execution.heading, "MyAI Widget");
  }
}

function inferDescription(widget = {}, execution = {}, screenType = "base", outputTemplate = "", type = "tool") {
  const explicit = firstNonEmpty(widget.description, execution.description);
  if (explicit) return explicit;

  if (type === "study") {
    return "Stay on one screen while changing board, class, subject, and chapter data.";
  }

  switch (outputTemplate) {
    case "legal_deposition":
      return "Upload audio and receive a structured deposition-style transcript.";
    case "medical_notes":
      return "Upload audio and convert it into structured medical notes.";
    case "search_results":
      return "Ask a question and browse ranked results with the same shared layout.";
    case "translation":
      return "Enter text and get a clean translated response.";
    default:
      break;
  }

  switch (screenType) {
    case "chat":
      return "Use a shared chat screen with widget-specific prompts and output behavior.";
    case "upload":
      return "Upload a file and review the processed output in the same shared screen.";
    case "form":
      return "Enter structured input and view a formatted result.";
    default:
      return "A reusable MyAI workflow screen.";
  }
}

function inferOutputTitle(widget = {}, execution = {}, outputTemplate = "", type = "tool") {
  const explicit = firstNonEmpty(widget.outputTitle, execution.outputTitle);
  if (explicit) return explicit;

  if (type === "study") return "Study Material";

  switch (outputTemplate) {
    case "search_results":
      return "Results";
    case "translation":
      return "Translation";
    case "transcript":
      return "Transcript";
    case "legal_deposition":
      return "Structured Deposition";
    case "medical_notes":
      return "Medical Summary";
    case "scheduler_plan":
      return "Plan";
    case "plagiarism_report":
    case "risk_report":
      return "Analysis";
    case "legal_guidance":
      return "Legal Guidance";
    case "medical_guidance":
      return "Medical Guidance";
    default:
      return "Response";
  }
}

function inferStudyConfig(widget = {}, execution = {}, type = "tool") {
  if (type !== "study") return {};

  const defaultConfig = execution.studyConfig || {};
  const widgetConfig = asPlainObject(widget.studyConfig);
  return {
    flow: Array.isArray(widgetConfig.flow) ? widgetConfig.flow : defaultConfig.flow || ["board", "class", "subject", "chapter"],
    sections: Array.isArray(widgetConfig.sections)
      ? widgetConfig.sections
      : defaultConfig.sections || ["summary", "notes", "mcq", "test"],
  };
}

function cloneExecution(definition) {
  return {
    type: definition.type,
    screenType: definition.screenType,
    action: definition.action,
    apiEndpoint: definition.apiEndpoint,
    inputType: definition.inputType,
    outputRenderer: definition.outputRenderer,
    outputTemplate: definition.outputTemplate,
    inputLabel: definition.inputLabel,
    heading: definition.heading,
    description: definition.description,
    outputTitle: definition.outputTitle,
    payload: { ...(definition.payload || {}) },
    studyConfig: { ...(definition.studyConfig || {}) },
    uiConfig: { ...(definition.uiConfig || {}) },
  };
}

function resolveExecutionKey(widget = {}) {
  const candidates = [
    asString(widget.widgetKey),
    asString(widget.widgetName),
    asString(widget.visitName),
  ];

  for (const candidate of candidates) {
    const normalized = normalizeWidgetKey(candidate);
    if (!normalized) continue;
    if (EXACT_WIDGET_EXECUTION[normalized]) return normalized;
    if (WIDGET_KEY_ALIASES[normalized]) return WIDGET_KEY_ALIASES[normalized];
  }

  return "";
}

class MyAiService {
  isValidEmail(str) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(str);
  }

  normalizeSearchType(type) {
    const normalized = asString(type).toLowerCase();
    if (normalized.includes("google")) return "google";
    if (
      normalized.includes("gpt") ||
      normalized.includes("text") ||
      normalized.includes("translator") ||
      normalized.includes("content")
    ) {
      return "gpt";
    }
    return "bing";
  }

  normalizeHistoryContent(value) {
    if (typeof value === "string") return value;
    if (value === null || value === undefined) return "";
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  normalizeWidgetFilter(filter = {}) {
    const normalized = {};
    const visitCategory = asString(filter.visitCategory);
    const visitStatus =
      filter.visitStatus === undefined ? "active" : asString(filter.visitStatus);
    const widgetName = asString(filter.widgetName);

    if (visitCategory) normalized.visitCategory = visitCategory;
    if (visitStatus) normalized.visitStatus = visitStatus;
    if (widgetName) normalized.widgetName = new RegExp(`^${escapeRegExp(widgetName)}$`, "i");

    return normalized;
  }

  resolveWidgetExecution(widget = {}) {
    const widgetName = asString(widget.widgetName) || asString(widget.visitName);
    const widgetKey = resolveExecutionKey(widget) || normalizeWidgetKey(widgetName);
    const categoryKey = normalizeWidgetKey(widget.visitCategory);
    const execution = cloneExecution(
      EXACT_WIDGET_EXECUTION[widgetKey] ||
        CATEGORY_EXECUTION_DEFAULTS[categoryKey] ||
        DEFAULT_SEARCH_EXECUTION
    );
    const payload = {
      ...execution.payload,
      ...asPlainObject(widget.payload),
    };
    const type = inferWidgetType(widget, execution);
    const screenType = inferScreenType(widget, execution, type);
    const outputTemplate = inferOutputTemplate(widget, execution, payload, type);

    return {
      widgetKey: firstNonEmpty(widget.widgetKey, widgetKey, "widget"),
      type,
      screenType,
      action: firstNonEmpty(widget.action, execution.action, "search"),
      apiEndpoint: firstNonEmpty(widget.apiEndpoint, execution.apiEndpoint, "/api/myai/search"),
      inputType: firstNonEmpty(widget.inputType, execution.inputType, "text"),
      outputRenderer: firstNonEmpty(widget.outputRenderer, execution.outputRenderer, "text"),
      outputTemplate,
      inputLabel: firstNonEmpty(widget.inputLabel, execution.inputLabel, "Ask anything"),
      heading: inferHeading(widget, execution, outputTemplate, type),
      description: inferDescription(widget, execution, screenType, outputTemplate, type),
      outputTitle: inferOutputTitle(widget, execution, outputTemplate, type),
      studyConfig: inferStudyConfig(widget, execution, type),
      uiConfig: {
        ...execution.uiConfig,
        ...asPlainObject(widget.uiConfig),
      },
      payload,
    };
  }

  serializeWidget(widget = {}, extra = {}) {
    const rawCost = Number(widget.visitCostPerUnit);
    const serialized = {
      _id: widget._id || widget.widgetId || undefined,
      widgetId: widget._id || widget.widgetId || undefined,
      visitId: widget.visitId,
      visitCategory: asString(widget.visitCategory) || "Other",
      visitName: asString(widget.visitName) || asString(widget.widgetName),
      widgetName: asString(widget.widgetName) || asString(widget.visitName),
      widgetVendor: asString(widget.widgetVendor),
      widgetPaidOrFree: asString(widget.widgetPaidOrFree) || "free",
      visitCostPerUnit: Number.isFinite(rawCost) ? rawCost : 0,
      visitStatus: asString(widget.visitStatus) || "active",
      createdAt: widget.createdAt || null,
      ...this.resolveWidgetExecution(widget),
      ...extra,
    };

    return serialized;
  }

  dedupeWidgetsByName(widgets = []) {
    const unique = new Map();

    for (const widget of widgets) {
      const widgetName = asString(widget?.widgetName) || asString(widget?.visitName);
      const key = normalizeWidgetName(widgetName);
      if (!key || unique.has(key)) continue;
      unique.set(key, widget);
    }

    return Array.from(unique.values());
  }

  async getWidgets(filter = {}) {
    const mongoFilter = this.normalizeWidgetFilter(filter);
    const widgets = await WidgetModel.find(mongoFilter)
      .sort({ visitCategory: 1, widgetName: 1 })
      .lean();

    return this.dedupeWidgetsByName(widgets).map((widget) => this.serializeWidget(widget));
  }

  async getUserWidgets(userEmail) {
    const safeEmail = asString(userEmail);
    if (!safeEmail || !this.isValidEmail(safeEmail)) {
      throw new Error("Valid userEmail is required.");
    }

    const doc = await UserWidgetModel.findOne({ userEmail: safeEmail });
    const selections = Array.isArray(doc?.widgets) ? doc.widgets : [];
    if (selections.length === 0) return [];

    const widgetIds = selections
      .map((item) => asString(item.widgetId))
      .filter((item) => mongoose.Types.ObjectId.isValid(item))
      .map((item) => new mongoose.Types.ObjectId(item));

    const widgetNames = [...new Set(
      selections
        .map((item) => asString(item.widgetName))
        .filter(Boolean)
    )];

    const catalogQuery = [];
    if (widgetIds.length > 0) {
      catalogQuery.push({ _id: { $in: widgetIds } });
    }
    for (const widgetName of widgetNames) {
      catalogQuery.push({
        widgetName: new RegExp(`^${escapeRegExp(widgetName)}$`, "i"),
      });
    }

    const catalog = catalogQuery.length > 0
      ? await WidgetModel.find({ $or: catalogQuery }).lean()
      : [];
    const dedupedCatalog = this.dedupeWidgetsByName(catalog);

    const widgetsById = new Map(
      dedupedCatalog.map((item) => [String(item._id), item])
    );
    const widgetsByName = new Map(
      dedupedCatalog.map((item) => [normalizeWidgetName(item.widgetName), item])
    );

    return selections.map((selection) => {
      const selectionId = asString(selection.widgetId);
      const selectionName = asString(selection.widgetName);
      const matched =
        widgetsById.get(selectionId) ||
        widgetsByName.get(normalizeWidgetName(selectionName));

      return this.serializeWidget({
        _id: matched?._id || selectionId || undefined,
        widgetId: matched?._id || selectionId || undefined,
        widgetName: matched?.widgetName || selectionName,
        visitName: matched?.visitName || selectionName,
        visitCategory: matched?.visitCategory || "Other",
        widgetVendor: matched?.widgetVendor || "",
        widgetPaidOrFree: matched?.widgetPaidOrFree || "free",
        visitCostPerUnit: matched?.visitCostPerUnit || 0,
        visitStatus: matched?.visitStatus || "unknown",
        createdAt: matched?.createdAt || null,
      }, {
        addedAt: selection.addedAt || null,
        missingCatalogEntry: !matched,
      });
    });
  }

  async addUserWidget(userEmail, widgetName, widgetId) {
    const safeEmail = asString(userEmail);
    const safeWidgetName = asString(widgetName);
    const safeWidgetId = asString(widgetId);

    if (!safeEmail || !safeWidgetName) {
      throw new Error("userEmail and widgetName are required.");
    }
    if (!this.isValidEmail(safeEmail)) {
      throw new Error("Valid userEmail is required.");
    }

    let widgetDoc = null;
    if (mongoose.Types.ObjectId.isValid(safeWidgetId)) {
      widgetDoc = await WidgetModel.findById(safeWidgetId).lean();
    }
    if (!widgetDoc) {
      widgetDoc = await WidgetModel.findOne({
        widgetName: new RegExp(`^${escapeRegExp(safeWidgetName)}$`, "i"),
      });
    }
    if (!widgetDoc) {
      throw new Error("Widget not found.");
    }

    const normalizedWidgetName = normalizeWidgetName(widgetDoc.widgetName);
    const existing = await UserWidgetModel.findOne({ userEmail: safeEmail });
    const canonicalWidgetId = new mongoose.Types.ObjectId(String(widgetDoc._id));

    if (!existing) {
      const firstWidget = {
        widgetName: widgetDoc.widgetName,
        widgetId: canonicalWidgetId,
        addedAt: new Date(),
      };

      await UserWidgetModel.create({
        userEmail: safeEmail,
        widgets: [firstWidget],
      });
      return true;
    }

    const alreadyExists = existing.widgets.some(
      (item) => normalizeWidgetName(item.widgetName) === normalizedWidgetName
    );

    if (alreadyExists) return false;

    const nextWidget = {
      widgetName: widgetDoc.widgetName,
      widgetId: canonicalWidgetId,
      addedAt: new Date(),
    };

    existing.widgets.push(nextWidget);
    await existing.save();
    return true;
  }

  async removeUserWidget(userEmail, widgetName) {
    const safeEmail = asString(userEmail);
    const safeWidgetName = asString(widgetName);

    if (!safeEmail || !safeWidgetName) {
      throw new Error("userEmail and widgetName are required.");
    }
    if (!this.isValidEmail(safeEmail)) {
      throw new Error("Valid userEmail is required.");
    }

    const normalizedWidgetName = normalizeWidgetName(safeWidgetName);
    const doc = await UserWidgetModel.findOne({ userEmail: safeEmail });
    if (!doc) return true;

    doc.widgets = doc.widgets.filter(
      (item) => normalizeWidgetName(item.widgetName) !== normalizedWidgetName
    );
    await doc.save();
    return true;
  }

  async nextPromptId() {
    const counter = await Counter.findOneAndUpdate(
      { id: "promptId" },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    return counter.seq;
  }

  mapHistoryRecord(item) {
    const inputParams = item.inputParams || {};
    const widgetType =
      asString(inputParams.widgetType) ||
      asString(inputParams.widgetName) ||
      asString(inputParams.type) ||
      "myai";

    return {
      id: String(item._id),
      promptId: item.promptId,
      userEmail: item.userId,
      prompt: item.prompt || "",
      content: item.content || "",
      widgetType,
      modelName: item.modelName || "",
      createdAt: item.createdAt,
      inputParams,
      outputParams: item.outputParams || {},
    };
  }
  
  async getHistory(userEmail, page = 1, limit = 20, widgetType = "") {
    const safeEmail = asString(userEmail);
    if (!safeEmail || !this.isValidEmail(safeEmail)) {
      throw new Error("Valid userEmail is required.");
    }

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
    const skip = (safePage - 1) * safeLimit;

    const query = {
      userId: safeEmail,
      from: "myai",
    };

    const cleanWidgetType = asString(widgetType);
    if (cleanWidgetType) {
      const pattern = new RegExp(`^${escapeRegExp(cleanWidgetType)}$`, "i");
      query.$or = [
        { "inputParams.widgetType": pattern },
        { "inputParams.widgetName": pattern },
        { "inputParams.type": pattern },
        { modelName: pattern },
      ];
    }

    const history = await Conversion.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean();

    return history.map((item) => this.mapHistoryRecord(item));
  }

  async saveHistory(userEmail, data = {}) {
    const safeEmail = asString(userEmail);
    if (!safeEmail || !this.isValidEmail(safeEmail)) {
      throw new Error("Valid userEmail is required.");
    }

    const prompt =
      asString(data.prompt) || asString(data.input) || asString(data.query) || "My AI request";

    const content = this.normalizeHistoryContent(
      data.content ?? data.response ?? data.result ?? data.output ?? data.data ?? ""
    );

    const inputParams = data.inputParams && typeof data.inputParams === "object"
      ? { ...data.inputParams }
      : {};

    const widgetType =
      asString(data.widgetType) ||
      asString(inputParams.widgetType) ||
      asString(data.widgetName) ||
      asString(inputParams.widgetName) ||
      asString(data.type) ||
      asString(inputParams.type) ||
      "myai";

    const widgetName =
      asString(data.widgetName) ||
      asString(inputParams.widgetName) ||
      widgetType;

    const typeTag =
      asString(data.type) ||
      asString(inputParams.type) ||
      widgetType;

    const promptId = await this.nextPromptId();

    const conversion = await Conversion.create({
      promptId,
      userId: safeEmail,
      from: ["myai"],
      to: ["result"],
      prompt,
      content,
      modelName: asString(data.modelName) || null,
      inputParams: {
        ...inputParams,
        widgetType,
        widgetName,
        type: typeTag,
        widgetKey: asString(data.widgetKey || inputParams.widgetKey) || null,
      },
      outputParams: data.outputParams || {},
      isRegularTool: true,
    });

    return this.mapHistoryRecord(conversion.toObject());
  }

  async deleteHistory(historyId, userEmail) {
    const safeId = asString(historyId);
    if (!safeId) throw new Error("history id is required.");

    const safeEmail = asString(userEmail);
    const baseFilter = safeEmail ? { userId: safeEmail } : {};
    const filter = { ...baseFilter };

    if (mongoose.Types.ObjectId.isValid(safeId)) {
      filter._id = safeId;
    } else if (!Number.isNaN(Number(safeId))) {
      filter.promptId = Number(safeId);
    } else {
      throw new Error("Invalid history id.");
    }

    const deleted = await Conversion.findOneAndDelete(filter);
    return Boolean(deleted);
  }

  buildGptSystemPrompt(options = {}) {
    const mode = asString(options.mode).toLowerCase();

    if (mode === "translate") {
      return "You are a translation assistant for a My AI app. Translate the user's text faithfully and return only the translated result unless a short clarification is necessary.";
    }
    if (mode === "legal") {
      return "You are a concise legal information assistant for a My AI app. Provide practical general guidance, highlight uncertainty, and avoid pretending to be a lawyer.";
    }
    if (mode === "medical") {
      return "You are a concise medical information assistant for a My AI app. Provide practical general guidance, mention when urgent care may be needed, and avoid pretending to be a doctor.";
    }

    return "You are a concise and practical assistant for a My AI app.";
  }

  async search(query, options = {}) {
    const cleanQuery = asString(query);
    if (!cleanQuery) throw new Error("query is required.");

    const searchOptions = typeof options === "string"
      ? { type: options }
      : (options || {});

    const resolvedType = this.normalizeSearchType(searchOptions.type);
    if (resolvedType === "bing") return this.searchWithBing(cleanQuery);
    if (resolvedType === "google") return this.searchWithGoogle(cleanQuery);
    return this.searchWithGpt(cleanQuery, searchOptions);
  }

  async searchWithBing(query) {
    const apiKey = asString(process.env.BING_API_KEY);
    if (!apiKey) throw new Error("BING_API_KEY is not configured.");

    const response = await axios.get(BING_SEARCH_ENDPOINT, {
      headers: { "Ocp-Apim-Subscription-Key": apiKey },
      params: {
        q: query,
        mkt: process.env.BING_SEARCH_MARKET || "en-US",
        count: Number(process.env.BING_SEARCH_COUNT || 10),
        textFormat: "Raw",
      },
      timeout: 20000,
    });

    const webResults = Array.isArray(response.data?.webPages?.value)
      ? response.data.webPages.value
      : [];

    return {
      type: "bing",
      query,
      results: webResults.map((item) => ({
        title: item.name || "",
        url: item.url || "",
        snippet: item.snippet || "",
        source: "bing",
      })),
      totalEstimatedMatches: response.data?.webPages?.totalEstimatedMatches || 0,
    };
  }

  async searchWithGoogle(query) {
    const apiKey = asString(process.env.GOOGLE_SEARCH_API_KEY || process.env.GOOGLE_API_KEY);
    const cx = asString(process.env.GOOGLE_SEARCH_CX || process.env.GOOGLE_CSE_ID);

    if (!apiKey || !cx) {
      throw new Error("Google search is not configured. Set GOOGLE_SEARCH_API_KEY and GOOGLE_SEARCH_CX.");
    }

    const response = await axios.get(GOOGLE_SEARCH_ENDPOINT, {
      params: {
        key: apiKey,
        cx,
        q: query,
        num: Number(process.env.GOOGLE_SEARCH_COUNT || 10),
      },
      timeout: 20000,
    });

    const items = Array.isArray(response.data?.items) ? response.data.items : [];
    return {
      type: "google",
      query,
      results: items.map((item) => ({
        title: item.title || "",
        url: item.link || "",
        snippet: item.snippet || "",
        source: item.displayLink || "google",
      })),
      totalResults: Number(response.data?.searchInformation?.totalResults || 0),
    };
  }

  async searchWithGpt(query, options = {}) {
    const model = await LlmLimitsMaster.findOne({
      "conversionType.from": "text",
      "conversionType.to": "text",
      isActive: true
    })
    .select("+apiKeyEncrypted")
    .sort({ preference: -1 });

    if (!model) {
      throw new Error("No active text-to-text model found");
    }

    const apiKey = model.getApiKey();
    const systemPrompt = this.buildGptSystemPrompt(options);
    const mode = asString(options.mode).toLowerCase() || "default";

    const apiConfig = model.apiConfig || {};
    const provider = asString(model.provider || model.apiType).toLowerCase();
    const modelName = asString(model.modelIdentifier) || "gpt-4o-mini";

    let endpoint = apiConfig.endpoint;
    let headers = {
      "Content-Type": "application/json",
    };

    if (!endpoint) {
      if (provider === "groq") {
        endpoint = GROQ_CHAT_ENDPOINT;
      } else {
        endpoint = OPENAI_CHAT_ENDPOINT;
      }
    }

    if (apiConfig.requiresApiKey !== false) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const response = await axios.post(
      endpoint,
      {
        model: modelName,
        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          { role: "user", content: query },
        ],
        temperature: 0.3,
      },
      {
        headers,
        timeout: 30000,
      }
    );

    const answer = asString(response.data?.choices?.[0]?.message?.content);
    return {
      type: "gpt",
      provider: provider,
      model: modelName,
      query,
      mode,
      answer,
      results: answer
        ? [{ title: "AI Response", url: "", snippet: answer, source: modelName }]
        : [],
      usage: response.data?.usage || null,
    };
  }

  async transcribe(file, options = {}) {
    if (!file?.path) {
      throw new Error("Audio file is required");
    }

    console.log("[DEBUG] myaiService.transcribe INPUT", {
      localFile: {
        path: file.path,
        originalname: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        fieldname: file.fieldname,
      },
      options,
    });

    const model = await LlmLimitsMaster.findOne({
      "conversionType.from": "audio",
      "conversionType.to": "text",
      isActive: true
    })
    .select("+apiKeyEncrypted")
    .sort({ preference: -1 });

    if (!model) {
      throw new Error("No audio→text model found");
    }

    const apiKey = model.getApiKey();
    const apiConfig = model.apiConfig || {};

    const formData = new FormData();
    formData.append("file", fs.createReadStream(file.path));
    
    // ✅ MOVED: Add model and language to FormData instead of URL params
    formData.append("model", model.modelIdentifier || "whisper-1");
    formData.append("language", options.language || "en");

    console.log("[DEBUG] myaiService.transcribe MODEL+CONFIG", {
      modelIdentifier: model.modelIdentifier,
      provider: model.provider || model.apiType,
      endpoint: apiConfig.endpoint,
      apiType: model.apiType,
      conversion: { from: model?.conversionType?.from, to: model?.conversionType?.to },
      language: options.language || "en",
      prompt: options.prompt || "",
    });

    let endpoint = apiConfig.endpoint;
    if (!endpoint) {
      endpoint = "https://api.openai.com/v1/audio/transcriptions";
    }

    const formHeaders = {
      ...formData.getHeaders(),
      Authorization: `Bearer ${apiKey}`,
      ...apiConfig.headers,
    };

    console.log("[DEBUG] myaiService.transcribe FORM HEADERS", {
      ...formHeaders,
      Authorization: formHeaders.Authorization ? String(formHeaders.Authorization).slice(0, 18) + "..." : undefined,
    });

    console.log("[DEBUG] myaiService.transcribe FORM FIELDS", {
      multipartFileField: "file",
      formDataFields: ["file", "model", "language"],
      modelValue: model.modelIdentifier || "whisper-1",
      languageValue: options.language || "en",
      hasApiConfigParams: Boolean(apiConfig.params),
      additionalParams: apiConfig.params || {},
    });

    let response;
    try {
      // ✅ REPLACED: Removed params object, model and language now in formData
      response = await axios.post(
        endpoint,
        formData,
        {
          headers: formHeaders,
          timeout: 120000
        }
      );
    } catch (err) {
      console.log("[DEBUG] myaiService.transcribe ERROR", {
        axiosStatus: err?.response?.status,
        axiosData: err?.response?.data,
        message: err?.message,
      });
      throw err;
    }

    try {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    } catch (cleanupError) {
      console.error("[MyAI] Failed to cleanup uploaded audio:", cleanupError.message);
    }

    return {
      transcript: response.data.text || response.data.transcript || response.data,
      provider: model.provider || model.apiType || "openai",
      model: model.modelIdentifier || "whisper-1"
    };
  }

  async createTranscript({ userId, source, audioUrl, originalFileName, fileSizeBytes = 0 }) {
    const transcript = await Transcript.create({
      providerName: 'whisper-local',
      userId: asString(userId),
      source,
      audioUrl: asString(audioUrl),
      originalFileName: asString(originalFileName),
      fileSizeBytes,
      status: 'pending'
    });
    return transcript;
  }

  async processTranscript(transcriptId, filePath, widgetType = '') {
    const transcript = await Transcript.findById(transcriptId);
    if (!transcript) throw new Error(`Transcript ${transcriptId} not found`);

    transcript.status = 'processing';
    await transcript.save();

    try {
      const result = await this.transcribe({ path: filePath }, { language: 'en' });
      transcript.text = result.transcript;
      transcript.rawResponse = result;
      transcript.confidence = 0.95;
      transcript.status = 'completed';

      if (['legalai', 'medicalai'].includes(widgetType.toLowerCase())) {
        const prompt = widgetType.toLowerCase() === 'legalai' 
          ? `Summarize this transcript as structured legal deposition notes:\n\n${result.transcript}`
          : `Summarize this transcript as structured medical notes:\n\n${result.transcript}`;
        
        const summary = await this.searchWithGpt(prompt, { mode: widgetType.toLowerCase() });
        transcript.summary = summary.answer;
      }

      await transcript.save();
      return transcript;
    } catch (error) {
      transcript.status = 'error';
      transcript.error = error.message;
      await transcript.save();
      throw error;
    }
  }

  async handleUnifiedChat({ userId, widgetType, inputType, text = '', audioFile = null }) {
    if (inputType === 'audio' && !audioFile?.path) {
      throw new Error('Audio file required for audio input');
    }

    if (inputType === 'text' && !text.trim()) {
      throw new Error('Text input required for text input');
    }

    if (inputType === 'text') {
      const result = await this.search(text, { type: 'gpt', mode: widgetType.toLowerCase() });
      return {
        type: 'text',
        widgetType,
        response: result.answer || result.results[0]?.snippet || 'No response',
        usage: result.usage
      };
    }

    const fileStats = fs.statSync(audioFile.path);
    const transcript = await this.createTranscript({
      userId,
      source: 'upload',
      audioUrl: `/uploads/${path.basename(audioFile.path)}`,
      originalFileName: audioFile.originalName || path.basename(audioFile.path),
      fileSizeBytes: fileStats.size
    });

    const processed = await this.processTranscript(transcript._id, audioFile.path, widgetType);
    return {
      type: 'audio',
      transcriptId: transcript._id,
      text: processed.text,
      summary: processed.summary || null,
      status: processed.status
    };
  }

  async schedule(params = {}) {
    const userEmail = asString(params.userEmail);
    const prompt = asString(params.prompt);
    const title = asString(params.title) || prompt.slice(0, 60);
    const runAtRaw = params.runAt;

    if (!userEmail) throw new Error("userEmail is required.");
    if (!this.isValidEmail(userEmail)) throw new Error("Valid userEmail is required.");
    if (runAtRaw && !isValidDate(runAtRaw)) throw new Error("runAt must be a valid date.");

    let createdJob = null;

    if (prompt) {
      createdJob = await MyAiSchedulerJob.create({
        userEmail,
        title: title || "Scheduled Task",
        prompt,
        runAt: runAtRaw ? new Date(runAtRaw) : null,
        status: "scheduled",
        metadata: params.metadata || {},
      });
    }

    const jobs = await MyAiSchedulerJob.find({ userEmail })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return { createdJob, jobs };
  }
}

const StudyContent = require("../models/StudyContent");

function toPlainHeaders(headers = {}) {
  if (headers instanceof Map) {
    return Object.fromEntries(headers.entries());
  }

  if (headers && typeof headers === "object") {
    return { ...headers };
  }

  return {};
}

function detectTextProvider(model = {}) {
  const haystack = [
    model.provider,
    model.apiType,
    model.companyName,
    model.llmName,
    model.modelIdentifier,
    model.apiConfig?.endpoint,
  ]
    .map((item) => asString(item).toLowerCase())
    .join(" ");

  if (haystack.includes("ollama")) return "ollama";
  if (haystack.includes("groq")) return "groq";
  if (haystack.includes("openai")) return "openai";
  if (haystack.includes("lm studio") || haystack.includes("localhost")) {
    return "openai-compatible";
  }

  return "";
}

function safeNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

MyAiService.prototype.callDynamicAI = async function (prompt) {
  const LlmMaster = require("../models/llmLimitsMaster.model");

  const model = await LlmMaster.findOne({
    "conversionType.from": "text",
    "conversionType.to": "text",
    isActive: true,
  })
  .select("+apiKeyEncrypted")
  .sort({ preference: -1 });

  if (!model) {
    throw new Error("No active text-to-text model found");
  }

  const apiKey = model.getApiKey();
  const apiConfig = model.apiConfig || {};
  const provider = detectTextProvider(model);
  const modelName =
    asString(model.modelIdentifier) ||
    asString(model.version) ||
    asString(model.llmName);

  if (provider === "ollama") {
    const endpoint = asString(apiConfig.endpoint);
    if (!endpoint) {
      throw new Error("Ollama endpoint is not configured.");
    }

    const res = await axios.post(
      endpoint,
      {
        model: modelName || "llama3.1",
        messages: [{ role: "user", content: prompt }],
        stream: false,
      },
      {
        timeout: Math.max(30000, safeNumber(process.env.LOCAL_LLM_TIMEOUT_MS, 120000)),
      }
    );

    return asString(res.data?.message?.content || res.data?.response);
  }

  if (["openai", "groq", "openai-compatible"].includes(provider)) {
    const endpoint =
      asString(apiConfig.endpoint) ||
      (provider === "groq" ? GROQ_CHAT_ENDPOINT : OPENAI_CHAT_ENDPOINT);
    
    const headers = {
      "Content-Type": "application/json",
      ...toPlainHeaders(apiConfig.headers),
    };

    if (apiConfig.requiresApiKey !== false) {
      if (!apiKey) {
        throw new Error("LLM API key is not configured.");
      }
      if (!headers.Authorization && !headers.authorization) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
    }

    const response = await axios.post(
      endpoint,
      {
        model:
          modelName ||
          (provider === "groq"
            ? "llama-3.3-70b-versatile"
            : "gpt-4o-mini"),
        messages: [
          {
            role: "system",
            content: "You generate structured, accurate study content for students.",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.3,
      },
      {
        headers,
        timeout: Math.max(10000, safeNumber(process.env.REMOTE_LLM_TIMEOUT_MS, 30000)),
      }
    );

    return asString(response.data?.choices?.[0]?.message?.content);
  }

  const fallbackModel = await LlmMaster.findOne({
    "conversionType.from": "text",
    "conversionType.to": "text",
    isActive: true,
  })
  .select("+apiKeyEncrypted")
  .sort({ preference: -1 });

  if (!fallbackModel) {
    throw new Error("No fallback model available");
  }

  const fallbackApiKey = fallbackModel.getApiKey();
  const fallbackConfig = fallbackModel.apiConfig || {};
  const fallbackEndpoint = fallbackConfig.endpoint || OPENAI_CHAT_ENDPOINT;
  
  const fallbackResponse = await axios.post(
    fallbackEndpoint,
    {
      model: fallbackModel.modelIdentifier || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: "You generate structured, accurate study content for students.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.3,
    },
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fallbackApiKey}`,
      },
      timeout: 30000,
    }
  );

  return asString(fallbackResponse.data?.choices?.[0]?.message?.content);
};

function applyContentFilter(query, field, value) {
  const cleanValue = asString(value);
  if (!cleanValue) return;

  query[field] = new RegExp(`^${escapeRegExp(cleanValue)}$`, "i");
}

function buildStudyContentQuery(userEmail, options = {}) {
  const safeEmail = asString(userEmail).toLowerCase();
  const allowedStatuses = ["processing", "completed", "failed"];
  const status = asString(options.status).toLowerCase() || "completed";
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!safeEmail) {
    throw createHttpError("userEmail is required.", 400);
  }

  if (!emailRegex.test(safeEmail)) {
    throw createHttpError("Valid userEmail is required.", 400);
  }

  if (!allowedStatuses.includes(status)) {
    throw createHttpError("Invalid content status.", 400);
  }

  const query = {
    userEmail: safeEmail,
    status: { $in: ["processing", "completed"] },
  };

  applyContentFilter(query, "board", options.board);
  applyContentFilter(query, "standard", options.standard);
  applyContentFilter(query, "subjectName", options.subjectName);
  applyContentFilter(query, "chapterName", options.chapterName);
  applyContentFilter(query, "contentType", options.contentType);

  return query;
}

function buildStudyOutline(docs = []) {
  const boardMap = new Map();

  for (const doc of docs) {
    const board = asString(doc.board) || "General";
    const standard = asString(doc.standard) || "General";
    const subjectName = asString(doc.subjectName) || "General";
    const chapterName = asString(doc.chapterName) || "General";

    if (!boardMap.has(board)) {
      boardMap.set(board, {
        board,
        standards: new Map(),
      });
    }

    const boardEntry = boardMap.get(board);
    if (!boardEntry.standards.has(standard)) {
      boardEntry.standards.set(standard, {
        standard,
        subjects: new Map(),
      });
    }

    const standardEntry = boardEntry.standards.get(standard);
    if (!standardEntry.subjects.has(subjectName)) {
      standardEntry.subjects.set(subjectName, {
        subjectName,
        chapters: new Set(),
      });
    }

    standardEntry.subjects.get(subjectName).chapters.add(chapterName);
  }

  return Array.from(boardMap.values())
    .sort((a, b) => a.board.localeCompare(b.board))
    .map((boardEntry) => ({
      board: boardEntry.board,
      standards: Array.from(boardEntry.standards.values())
        .sort((a, b) => a.standard.localeCompare(b.standard))
        .map((standardEntry) => ({
          standard: standardEntry.standard,
          subjects: Array.from(standardEntry.subjects.values())
            .sort((a, b) => a.subjectName.localeCompare(b.subjectName))
            .map((subjectEntry) => ({
              subjectName: subjectEntry.subjectName,
              chapters: Array.from(subjectEntry.chapters).sort((a, b) => a.localeCompare(b)),
            })),
        })),
    }));
}

MyAiService.prototype.getContentFilters = async function (userEmail, options = {}) {
  const query = buildStudyContentQuery(userEmail, options);
  const docs = await StudyContent.find(query)
    .select("board standard subjectName chapterName")
    .sort({ board: 1, standard: 1, subjectName: 1, chapterName: 1 })
    .lean();

  return {
    totalRecords: docs.length,
    boards: buildStudyOutline(docs),
  };
};

MyAiService.prototype.getContent = async function (userEmail, options = {}) {
  const query = buildStudyContentQuery(userEmail, options);
  const limit = Math.max(1, Math.min(Number(options.limit) || 20, 500));

  return await StudyContent.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
};

MyAiService.prototype.getContentById = async function (contentId, userEmail = "") {
  const safeId = asString(contentId);
  const safeEmail = asString(userEmail).toLowerCase();

  if (!mongoose.Types.ObjectId.isValid(safeId)) {
    throw createHttpError("Invalid content id.", 400);
  }

  if (safeEmail && !this.isValidEmail(safeEmail)) {
    throw createHttpError("Valid userEmail is required.", 400);
  }

  const query = { _id: safeId };
  if (safeEmail) {
    query.userEmail = safeEmail;
  }

  const doc = await StudyContent.findOne(query).lean();
  if (!doc) {
    throw createHttpError("Content not found.", 404);
  }

  return doc;
};

MyAiService.prototype.processWidgetRequest = async function (request = {}) {
  console.log("[TRACE] myaiService.processWidgetRequest traceId=", request?.traceId || request?.userEmail || "<no-traceId>");
  request.traceId = request.traceId || request?.userEmail || "<no-traceId>";
  const result = await myaiProcessor.processRequest(request);

  if (request.userEmail && result.success) {
    try {
      await this.saveHistory(request.userEmail, {
        prompt:
          typeof request.input === "string"
            ? request.input
            : "[file input]",
        content: result.data.response,
        widgetType: request.widget?.widgetName || request.widget?.visitCategory,
        modelName: result.data.modelUsed,
        inputParams: {
          widgetName: request.widget?.widgetName,
          visitCategory: request.widget?.visitCategory,
          inputType: request.widget?.inputType,
          outputType: request.widget?.outputType,
          mode: request.mode,
          executionPlan: result.data.pipeline,
        },
        outputParams: {
          totalTokens: result.data.totalTokens,
          stepResults: result.data.stepResults,
          provider: result.data.provider,
        },
      });
    } catch (err) {
      console.error("[MyAI Service] History save failed:", err.message);
    }
  }

  return result;
};

module.exports = new MyAiService();
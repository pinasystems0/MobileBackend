/**
 * ------------------------------------------------------------
 * 📁 File: myaiRoutes.js
 * 📂 Module: MyAI (Backend)
 *
 * 🧠 Purpose:
 * Express router defining all /api/myai/* API routes.
 *
 * ⚙️ Responsibilities:
 * - Multer file upload for transcribe/safety
 * - Core routes: widgets/history/search/transcribe/scheduler
 * - Submodules: deepfake/plagiarism/gdpr/imageSearch
 *
 * 🔗 Frontend Connection:
 * - Mounted via index.js → Flutter myai_api_service calls
 * - Data Flow:
 *   Flutter POST/GET → multer/route → controller → service → response
 *
 * 📦 Data Used:
 * - Multer for audio/media files
 *
 * 🔗 Connected Backend Files:
 * - myaiController.js → all handler functions
 * - ../routes/* → safety submodules
 * - index.js → exported
 *
 * 🔗 Connected Frontend:
 * - myai_api_service.dart → all endpoints here
 *
 * 🧩 Type:
 * Routes (Express Router)
 *
 * ⚠️ Notes:
 * - Do NOT modify logic here
 * - Main MyAI API surface
 * ------------------------------------------------------------
 */
const express = require("express");
const multer = require("multer");
const os = require("os");

const controller = require("./myaiController");
const deepfakeRoutes = require("../routes/DeepfakeRoutes");
const plagiarismRoutes = require("../routes/plagiarism");
const gdprRoutes = require("../routes/gdprRoutes");
const imageSearchRoutes = require("../routes/imageSearch");
const { requireFeature } = require("../middleware/roleGate");

const router = express.Router();
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, os.tmpdir()),
  filename: (req, file, cb) => cb(null, `myai-audio-${Date.now()}-${file.originalname}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Widgets
router.get("/widgets", controller.getWidgets);
router.get("/widgets/userWidgets", controller.getUserWidgets);
router.post("/widgets/userWidgets", controller.addUserWidget);
router.delete("/widgets/userWidgets", controller.removeUserWidget);

// History
router.get("/history", controller.getHistory);
router.post("/history", controller.saveHistory);
router.delete("/history/:historyId", controller.deleteHistory);

// Core AI Operations
router.post("/search", (req, res, next) => {
  const { mode } = req.body;
  if (mode === 'legal') return requireFeature('LEGAL_DEPOSITION')(req, res, next);
  if (mode === 'medical') return requireFeature('MEDICAL_DOCUMENTATION')(req, res, next);
  next();
}, controller.search);
router.post("/transcribe", upload.single("audio"), controller.transcribe); // multipart: audio
router.post("/scheduler", controller.scheduler); // body: { userEmail, prompt, ... }

// Unified Widget Processor (DB-driven)
router.post("/process", upload.single("file"), (req, res, next) => {
  req.__myaiTraceId = req.__myaiTraceId || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  console.log("[TRACE] myaiRoutes POST /api/myai/process traceId=", req.__myaiTraceId);
  return controller.processWidget(req, res, next);
});

// Legacy Feature Mapping into /api/myai/*
router.use("/safety/deepfake", requireFeature('DEEPFAKE'), deepfakeRoutes);
router.use("/safety/plagiarism", requireFeature('PLAGIARISM'), plagiarismRoutes);
router.use("/safety/gdpr", requireFeature('GDPR'), gdprRoutes);
router.use("/search/reverse-image", requireFeature('IP_VIOLATION'), imageSearchRoutes);

// Config + helper endpoints
router.get("/visitNames", controller.fetchVisitNames);

// 👉 NEW: Ready Content APIs (YAHI ADD KARNA HAI)
router.get("/content/filters", controller.getContentFilters);
router.get("/content", controller.getContent);
router.get("/content/:id", controller.getContentById);
module.exports = router;

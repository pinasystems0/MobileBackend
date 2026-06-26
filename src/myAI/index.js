/**
 * ------------------------------------------------------------
 * 📁 File: index.js
 * 📂 Module: MyAI (Backend)
 *
 * 🧠 Purpose:
 * Main entrypoint exporting MyAI routes for server.js mounting.
 *
 * ⚙️ Responsibilities:
 * - Exports myaiRoutes router
 *
 * 🔗 Frontend Connection:
 * - Routes mounted as /api/myai/*
 * - Called by Flutter myai_api_service.dart
 * - Data Flow:
 *   Flutter HTTP → server.js → this → myaiRoutes → controller/service → response
 *
 * 📦 Data Used:
 * - Express Router
 *
 * 🔗 Connected Backend Files:
 * - myaiRoutes.js → re-exported router
 * - server.js → app.use('/api/myai', require('./myAI'))
 *
 * 🔗 Connected Frontend:
 * - myai_api_service.dart → all /myai/* calls
 *
 * 🧩 Type:
 * Index (Route Export)
 *
 * ⚠️ Notes:
 * - Do NOT modify logic here
 * - Part of MyAI API gateway
 * ------------------------------------------------------------
 */
const myaiRoutes = require('./myaiRoutes');
module.exports = myaiRoutes;

const express = require("express");
const { authenticateToken } = require("../utils/auth");
const { chat } = require("../controllers/chatbotController");

const router = express.Router();

// POST /api/chatbot/chat
router.post("/chat", authenticateToken, chat);

module.exports = router;


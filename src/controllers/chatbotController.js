const { chatbotService } = require("../services/chatbot/chatbotService");
const StudentProfile = require("../models/studentProfile");

async function chat(req, res) {
   console.log("========== CHATBOT REQUEST RECEIVED ==========");
   console.log({
    body: req.body,
    userId: req.userId
  });
  try {
    const { question } = req.body || {};
    const userId = req.userId;

    console.log("[CHATBOT_CONTROLLER] incoming request body:", req.body);
    console.log("[CHATBOT_CONTROLLER] authenticated userId:", userId);

    if (!question || typeof question !== "string") {
      return res.status(400).json({
        success: false,
        error: "question is required",
      });
    }

    if (!userId) {
      console.error("[CHATBOT_CONTROLLER] missing req.userId");
      return res.status(401).json({
        success: false,
        error: "Authentication required",
      });
    }

    const studentProfile = await StudentProfile.findOne({ userId });
    console.log("[CHATBOT_CONTROLLER] request studentId:", userId);
    console.log("[CHATBOT_CONTROLLER] retrieved studentProfile document:", studentProfile);
    console.log("[CHATBOT_CONTROLLER] studentProfile fields:", {
      board: studentProfile?.board,
      class: studentProfile?.standard,
      subject: studentProfile?.subject,
      school: studentProfile?.schoolName,
      medium: studentProfile?.medium,
    });

    if (!studentProfile || !studentProfile.board || !studentProfile.standard) {
      console.error("[CHATBOT_CONTROLLER] incomplete academic profile");
      return res.status(400).json({
        success: false,
        error: "Student academic profile is incomplete. Board and class are required.",
      });
    }

    const profile = {
      board: String(studentProfile.board).trim(),
      class: String(studentProfile.standard).trim(),
      subject: "Mathematics",
    };

    const result = await chatbotService({
      studentId: userId,
      question,
      profile,
    });

    console.log("[CHATBOT_CONTROLLER] returning result:", result);

    return res.status(200).json(result);

  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Chatbot error",
    });
  }
}

module.exports = {
  chat,
};







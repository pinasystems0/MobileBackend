
const MELO_PYTHON_PATH = "C:\\Users\\AUM\\melotts-env\\Scripts\\python.exe";

require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const https = require("https");
const path = require("path");
const multer = require("multer");
const { spawn } = require("child_process");

const { authenticateToken } = require("./utils/auth");
const fetchUserRole = require("./middleware/fetchUserRole");
const protectAiGenerate = require("./middleware/protectAiGenerate");
const { requireFeature, requirePaidConversion } = require("./middleware/roleGate");
const conversionGate = require("./middleware/conversionGate");
const { connectToDatabase } = require("./db");
const Visit = require("./models/Visit");


// ================= ROUTES IMPORT =================
const authRoutes = require("./routes/auth");
const registrationRoutes = require("./routes/registrationSteps");
const registrationStep3Routes = require("./routes/registrationStep3"); // ✅ STEP 3
const myAiRoutes = require("./myAI/index");
const telegramRoutes = require("./telegramAPI/index");
const usersRouter = require("./users");
const visitsRoutes = require("./visits");
const widgetRoutes = require("./widgets");
const newsRoutes = require("./routes/newsRoutes");
const interactionRoutes = require("./routes/interactions");
const deepfakeRoutes = require("./routes/DeepfakeRoutes");
const gdprRoutes = require("./routes/gdprRoutes");
const plagiarismRoutes = require("./routes/plagiarism");
const explicitRoutes = require("./routes/explicitRoutes");
const imageSearchRoutes = require("./routes/imageSearch");
const conversionRoutes = require("./routes/conversionRoutes");
const whisperRoutes = require("./routes/whisperRoute");
const ttsRoutes = require("./routes/ttsRoutes");
const pythonTtsRoutes = require("./routes/pythonTtsRoutes");
const professionalRoutes = require("./routes/professionalRoutes");
const aiRoutes = require("./routes/aiRoutes");
const teacherRegistrationRoutes = require("./routes/teacherRegistrationRoutes");
const employeeRegistrationRoutes = require("./routes/employeeRegistrationRoutes");
const germanyRoutes = require("./routes/germanyRoutes");
const { saveUserFCMToken } = require("./services/supabaseNotificationService");
const generateRoutes  =  require('./routes/generate');
const affiliateRegistrationRoute = require("./routes/affiliateRegistrationRoute");
const educationalInstituteRoutes = require("./routes/educationalInstituteRoutes");
const companyAIRoutes = require("./routes/companyAIRoutes");
const hrAgencyRoutes = require("./routes/hrAgencyRoutes");
const registrationSuccessNotificationRoute = require("./routes/registrationSuccessNotificationRoute");
const questionBankRoutes = require("./routes/questionBank");
const travelAgencyRoutes = require("./routes/travelAgencyRoutes");
const hotelsLodgingRoutes = require("./routes/hotelsLodgingRoutes");
const touristRoutes = require("./routes/touristRoutes");
const travelGuideRoutes = require("./routes/travelGuideRoutes");
const chatbotRoutes = require("./routes/chatbotRoutes");
const checkoutRoutes = require("./routes/checkoutRoutes");



// ================= APP INIT =================

const app = express();
const API_BASE_URL = process.env.API_BASE_URL || "http://localhost";
const API_PORT = process.env.API_PORT || "4000";
const LM_STUDIO_PORT = process.env.LM_STUDIO_PORT || "1234";

// ================= CORS =================
const allowedOrigins = [
  process.env.FRONTEND_URL,
  "http://localhost:3000",
  "https://auth-management-iota.vercel.app",
  "https://admin-panel-ten-wheat.vercel.app",
].filter(Boolean);

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        console.log("CORS blocked origin:", origin);
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);

app.set("trust proxy", true);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use(morgan("combined"));
app.use("/outputs", express.static(path.join(__dirname, "../outputs")));

// Serve Terms & Conditions / Privacy Policy PDFs for Google Play compliance
app.use(
  "/docs",
  express.static(path.join(__dirname,  "../public/docs"))
);


// Multer configuration for file uploads
const upload = multer({ dest: "uploads/" });

// ================= HELPERS =================
function cleanIP(ip) {
  if (ip && ip.startsWith("::ffff:")) return ip.substring(7);
  return ip;
}

function normalizeUserId(userId) {
  return String(userId || "").trim().toLowerCase();
}

function previewToken(token) {
  const safeToken = String(token || "").trim();
  if (!safeToken) return "";
  if (safeToken.length <= 16) return safeToken;
  return `${safeToken.slice(0, 10)}...${safeToken.slice(-6)}`;
}

async function getIPLocation(ip) {
  return new Promise((resolve) => {
    if (
      !ip ||
      ip === "localhost" ||
      ip === "::1" ||
      ip === "127.0.0.1" ||
      ip.startsWith("192.168.") ||
      ip.startsWith("10.") ||
      ip.startsWith("172.")
    ) {
      return resolve(null);
    }

    const options = {
      hostname: "ipapi.co",
      port: 443,
      path: `/${ip}/json/`,
      method: "GET",
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        try {
          const j = JSON.parse(data);
          resolve({
            ip: j.ip,
            city: j.city,
            region: j.region,
            country: j.country_code,
            loc: `${j.latitude},${j.longitude}`,
            timezone: j.timezone,
          });
        } catch {
          resolve(null);
        }
      });
    });

    req.on("error", () => resolve(null));
    req.end();
  });
}

// ================= ROUTES =================
app.use("/api/auth", authRoutes);
app.use("/api/registration", registrationRoutes);
app.use("/api/registration/step3", registrationStep3Routes); // ✅ STEP 3 CONNECTED
app.use("/api/affiliate-registration", affiliateRegistrationRoute);
app.use("/api/myai", authenticateToken, fetchUserRole, myAiRoutes);
app.use("/api/telegram", telegramRoutes);
app.use("/api/users", usersRouter);
app.use("/api/visits", visitsRoutes);
app.use("/api/widgets", widgetRoutes);
app.use("/api/news", newsRoutes);
app.use("/api/interactions", interactionRoutes);
app.use("/api/deepfake", authenticateToken, fetchUserRole, requireFeature('DEEPFAKE'), deepfakeRoutes);
app.use("/api/gdpr", authenticateToken, fetchUserRole, requireFeature('GDPR'), gdprRoutes);
app.use("/api/plagiarism", authenticateToken, fetchUserRole, requireFeature('PLAGIARISM'), plagiarismRoutes);
app.use("/api/explicit", authenticateToken, fetchUserRole, requireFeature('EXPLICIT'), explicitRoutes);
app.use("/api/image-search", authenticateToken, fetchUserRole, requireFeature('IP_VIOLATION'), imageSearchRoutes);
app.use("/api/conversion/free", authenticateToken, fetchUserRole, conversionRoutes);
app.use(
  "/api/conversion/paid",
  authenticateToken,
  fetchUserRole,
  requirePaidConversion(),
  conversionGate,
  conversionRoutes
);
app.use("/whisper", authenticateToken, fetchUserRole, whisperRoutes);
app.use("/api/tts", ttsRoutes);
app.use("/api/python-tts", pythonTtsRoutes);
app.use("/api/professional", professionalRoutes);
app.use("/api/teacher", teacherRegistrationRoutes);
app.use("/api/employee", employeeRegistrationRoutes);
app.use("/api/germany", authenticateToken, fetchUserRole, requireFeature('STUDY_ABROAD'), germanyRoutes);
app.use("/api/ai", protectAiGenerate, aiRoutes);console.log("🚀 ✅ aiRoutes MOUNTED - /api/ai/providers & /api/ai/generate NOW ACTIVE");
app.use('/api/generate', generateRoutes );
app.use("/api/educational-institute",educationalInstituteRoutes);
app.use("/api/company-ai",companyAIRoutes);
app.use("/api/hr-agency",hrAgencyRoutes);
app.use("/api/travel-agency", travelAgencyRoutes);
app.use("/api/hotels-lodging", hotelsLodgingRoutes);
app.use("/api/notifications", registrationSuccessNotificationRoute);
app.use("/public", express.static(path.join(__dirname, "../public")) );
app.use("/api", questionBankRoutes);
app.use("/api/chatbot", chatbotRoutes);
app.use("/api", checkoutRoutes);
app.use("/api/tourist", touristRoutes);
app.use("/api/travel-guide", travelGuideRoutes);


// ================= FCM TOKEN SAVE =================


app.post("/save-token", async (req, res) => {
  const rawUserId = req.body?.userId;
  const normalizedUserId = normalizeUserId(rawUserId);
  const fcmToken = String(req.body?.fcmToken || "").trim();

  console.log("[FCM_SAVE] API hit:", {
    rawUserId,
    normalizedUserId,
    hasToken: Boolean(fcmToken),
    tokenPreview: previewToken(fcmToken),
  });

  if (!normalizedUserId || !fcmToken) {
    return res.status(400).json({
      success: false,
      error: "userId and fcmToken are required",
    });
  }

  try {
    const result = await saveUserFCMToken(normalizedUserId, fcmToken, {
      source: "flutter",
      platform: String(req.body?.platform || "mobile"),
    });

    if (!result.success) {
      throw new Error(result.error || "Failed to save FCM token");
    }

    return res.status(200).json({
      success: true,
      userId: normalizedUserId,
      tokenPreview: previewToken(fcmToken),
      matchedCount: result.matchedCount ?? 0,
      modifiedCount: result.modifiedCount ?? 0,
      upsertedId: result.upsertedId ?? null,
    });
  } catch (err) {
    console.error("[FCM_SAVE] Route error:", err);
    return res.status(500).json({
      success: false,
      error: err.message || "Error saving FCM token",
    });
  }
});


// ================= COSYVOICE =================
app.post("/api/tts/cosyvoice", (req, res) => {
  const { text, voice, speed } = req.body;
  if (!text) return res.status(400).json({ error: "Text required" });

  const pythonProcess = spawn(MELO_PYTHON_PATH, [
    path.join(__dirname, "controllers", "cosyvoice_cli.py"),
    text,
    voice || "af_heart",
    speed || 1.0,
  ]);

  res.set({ "Content-Type": "audio/wav" });
  pythonProcess.stdout.pipe(res);

  pythonProcess.stderr.on("data", (d) =>
    console.error("Python Error:", d.toString())
  );
});

// ================= TRACKING =================
app.get("/api/pixel", async (req, res) => {
  const rawIP =
    req.headers["x-forwarded-for"] ||
    req.socket.remoteAddress ||
    req.ip;

  const ip = cleanIP(rawIP);
  const location = await getIPLocation(ip);

  await new Visit({
    ipAddress: ip,
    path: req.query.path || "/",
    location,
  }).save();

  const gif = Buffer.from(
    "R0lGODlhAQABAIAAAP///////yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
    "base64"
  );

  res.setHeader("Content-Type", "image/gif");
  res.status(200).end(gif);
});

// ================= SERVER START =================
const port = parseInt(process.env.PORT || API_PORT || "4000", 10);
connectToDatabase()
  .then(() => {
    console.log("✅ DB connected");

    app.listen(port, "0.0.0.0", () => {
      console.log(
        `🚀 Server running on ${API_BASE_URL}:${port} (LM Studio port: ${LM_STUDIO_PORT})`
      );

      // 🔥 Worker start (IMPORTANT)
    });
  })
  .catch((err) => {
    console.error("❌ DB connection failed", err);
    process.exit(1);
  });

require("dotenv").config({ path: require("path").resolve(__dirname, "../../.env") });

const admin = require("firebase-admin");
const NotificationTemplate = require("../models/NotificationTemplate");
const { connectToDatabase } = require("../db");

function normalizeUserId(userId) {
  return String(userId || "").trim().toLowerCase();
}

// Initialize firebase admin only once
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n"),
    }),
  });
}

function stringifyDataValues(payload = {}) {
  return Object.entries(payload).reduce((result, [key, value]) => {
    if (value === undefined || value === null) return result;
    if (typeof value === "string") {
      result[key] = value;
      return result;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      result[key] = String(value);
      return result;
    }
    result[key] = JSON.stringify(value);
    return result;
  }, {});
}

async function getDB() {
  return connectToDatabase();
}

async function sendTemplate(templateCode, userId, extraData = {}) {
  const normalizedUserId = normalizeUserId(userId);
  const code = String(templateCode || "").trim().toUpperCase();


  console.log("🚀 TEMPLATE REQUESTED", { code, userId: normalizedUserId });

  if (!normalizedUserId || !code) {
    throw new Error("NotificationService.sendTemplate requires (templateCode, userId)");
  }

  const template = await NotificationTemplate.findOne({
    code,
    isActive: true,
  }).lean();

  if (!template) {
    console.log("🚀 TEMPLATE FOUND", { found: false, code, userId: normalizedUserId });
    throw new Error(`Notification template not found or inactive: ${code}`);
  }

  console.log("🚀 TEMPLATE FOUND", { found: true, code, userId: normalizedUserId });

  // Fetch user's FCM token automatically from MongoDB
  const database = await getDB();
  const tokenDoc = await database.collection("user_devices").findOne({
    userId: normalizedUserId,
  });

  const fcmToken = tokenDoc?.fcmToken;

  if (!fcmToken) {
    throw new Error(`FCM token not found for userId: ${normalizedUserId}`);
  }

  // Send FCM push
  const title = template.title;
  const body = template.body;

  // Minimal data payload; clients can use title/body as needed.
  const data = stringifyDataValues({
    templateCode: code,
    userId: normalizedUserId,
    title,
    body,
    ...(extraData || {}),
  });


  console.log("📩 SENDING CENTRALIZED NOTIFICATION", {
    code,
    userId: normalizedUserId,
    hasToken: Boolean(fcmToken),
  });

  const response = await admin.messaging().send({
    token: fcmToken,
    notification: {
      title,
      body,
    },
    data: {
      ...data,
      click_action: "FLUTTER_NOTIFICATION_CLICK",
    },
    android: {
      priority: "high",
      notification: {
        sound: "default",
        defaultSound: true,
        priority: "high",
        visibility: "public",
        clickAction: "FLUTTER_NOTIFICATION_CLICK",
      },
    },
    apns: {
      headers: {
        "apns-priority": "10",
        "apns-push-type": "alert",
      },
      payload: {
        aps: {
          sound: "default",
          badge: 1,
          contentAvailable: true,
        },
      },
    },
  });

  console.log("✅ CENTRALIZED NOTIFICATION SENT", {
    code,
    userId: normalizedUserId,
    firebaseMessageId: response,
  });

  return { success: true, firebaseMessageId: response };
}

module.exports = {
  sendTemplate,
};


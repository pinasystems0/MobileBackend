/**
 * Supabase Notification Service
 * Uses Supabase Service Role Key to bypass RLS and insert notifications
 * that will trigger Realtime listeners in Flutter clients.
 *
 * REQUIRED ENV VARIABLES:
 * - SUPABASE_URL
 * - SUPABASE_SERVICE_ROLE_KEY (NOT the anon key - this must be kept secret)
 * - MONGO_URI
 */

require("dotenv").config({ path: require("path").resolve(__dirname, "../../.env") });

const { createClient } = require("@supabase/supabase-js");
const { connectToDatabase } = require("../db");

// ========== 🟢 STEP 1: FIREBASE ADMIN INIT ==========
const admin = require("firebase-admin");

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  });
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

function normalizeUserId(userId) {
  return String(userId || "").trim().toLowerCase();
}

function normalizeToken(token) {
  return String(token || "").trim();
}

function previewToken(token) {
  const safeToken = normalizeToken(token);
  if (!safeToken) return "";
  if (safeToken.length <= 16) return safeToken;
  return `${safeToken.slice(0, 10)}...${safeToken.slice(-6)}`;
}

function stringifyDataValues(payload = {}) {
  return Object.entries(payload).reduce((result, [key, value]) => {
    if (value === undefined || value === null) {
      return result;
    }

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

// Initialize Supabase admin client with SERVICE ROLE KEY
// This bypasses ALL RLS policies - keep this key secret!
const supabaseAdmin = createClient(
  process.env.SUPABASE_URL || "",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

/**
 * Send an in-app notification via Supabase (triggers Realtime) + FCM Push
 * @param {Object} params
 * @param {string} params.userId - The user's email or UUID (must match what Flutter filters by)
 * @param {string} params.type - Notification type (e.g., 'ai_result', 'news', 'payment')
 * @param {string} params.subtype - Notification subtype (e.g., 'ready', 'breaking')
 * @param {string} params.title - Short title
 * @param {string} params.message - Body message
 * @param {Object} [params.data={}] - Extra JSON payload
 * @param {string} [params.priority='medium'] - low | medium | high | critical
 * @returns {Promise<{success: boolean, data?: any, error?: string}>}
 */
async function sendInAppNotification({
  userId,
  type,
  subtype,
  title,
  message,
  data = {},
  priority = "medium",
}) {
  try {
    const normalizedUserId = normalizeUserId(userId);

    if (!normalizedUserId || !type || !title || !message) {
      return {
        success: false,
        error:
          "Missing required fields: userId, type, title, message are required",
      };
    }

    console.log("[NOTIFICATION] Sending notification:", {
      rawUserId: userId,
      normalizedUserId,
      type,
      subtype: subtype || type,
      title,
    });

    // ✅ Supabase insert
    const { data: insertedData, error } = await supabaseAdmin
      .from("notifications")
      .insert({
        user_id: normalizedUserId,
        type,
        subtype: subtype || type,
        title,
        message,
        data,
        priority,
        is_read: false,
      })
      .select()
      .single();

    if (error) {
      console.error("❌ Supabase notification insert error:", error);
      return { success: false, error: error.message };
    }

    console.log("[NOTIFICATION] Supabase notification inserted:", {
      notificationId: insertedData.id,
      userId: normalizedUserId,
    });

    // ========== 🟢 STEP 3: FCM PUSH START ==========
    try {
      const database = await getDB();

      const user = await database
        .collection("user_devices")
        .findOne({ userId: normalizedUserId });

      console.log("[FCM_FETCH] MongoDB fetch result:", {
        databaseName: database.databaseName,
        requestedUserId: normalizedUserId,
        found: Boolean(user),
        storedUserId: user?.userId || null,
        hasToken: Boolean(user?.fcmToken),
        tokenPreview: previewToken(user?.fcmToken),
      });

      if (user?.fcmToken) {
        const fcmResponse = await admin.messaging().send({
          token: user.fcmToken,
          notification: {
            title: title,
            body: message,
          },
          data: {
            notificationId: insertedData.id,
            userId: normalizedUserId,
            type: type,
            subtype: subtype || type,
            title,
            body: message,
            click_action: "FLUTTER_NOTIFICATION_CLICK",
            ...stringifyDataValues(data),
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

        console.log("[FCM_SEND] Push sent successfully:", {
          userId: normalizedUserId,
          notificationId: insertedData.id,
          firebaseMessageId: fcmResponse,
          tokenPreview: previewToken(user.fcmToken),
        });
      } else {
        console.log("[FCM_SEND] No FCM token found for user:", {
          userId: normalizedUserId,
        });
      }
    } catch (err) {
      console.error("[FCM_SEND] Error sending push:", err);
    }
    // ========== FCM PUSH END ==========

    return { success: true, data: insertedData };
  } catch (err) {
    console.error("❌ sendInAppNotification exception:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Save or update user's FCM token
 * @param {string} userId - User email or UUID
 * @param {string} fcmToken - FCM device token
 * @param {Object} deviceInfo - Optional device info
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function saveUserFCMToken(userId, fcmToken, deviceInfo = {}) {
  try {
    const normalizedUserId = normalizeUserId(userId);
    const normalizedToken = normalizeToken(fcmToken);

    if (!normalizedUserId || !normalizedToken) {
      return {
        success: false,
        error: "userId and fcmToken are required",
      };
    }

    const database = await getDB();

    const result = await database.collection("user_devices").updateOne(
      { userId: normalizedUserId },
      {
        $set: {
          userId: normalizedUserId,
          fcmToken: normalizedToken,
          deviceInfo: deviceInfo,
          updatedAt: new Date(),
        },
        $setOnInsert: {
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );

    const savedDoc = await database.collection("user_devices").findOne(
      { userId: normalizedUserId },
      {
        projection: {
          _id: 1,
          userId: 1,
          fcmToken: 1,
          updatedAt: 1,
          createdAt: 1,
        },
      }
    );

    console.log("[FCM_SAVE] MongoDB upsert result:", {
      databaseName: database.databaseName,
      userId: normalizedUserId,
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      upsertedId: result.upsertedId || null,
      storedUserId: savedDoc?.userId || null,
      hasToken: Boolean(savedDoc?.fcmToken),
      tokenPreview: previewToken(savedDoc?.fcmToken),
    });

    return {
      success: true,
      normalizedUserId,
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      upsertedId: result.upsertedId || null,
    };
  } catch (error) {
    console.error("[FCM_SAVE] Error saving FCM token:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Remove user's FCM token (when user logs out)
 * @param {string} userId - User email or UUID
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function removeUserFCMToken(userId) {
  try {
    const normalizedUserId = normalizeUserId(userId);
    if (!normalizedUserId) {
      return { success: false, error: "userId is required" };
    }

    const database = await getDB();

    await database.collection("user_devices").deleteOne({ userId: normalizedUserId });
    console.log("✅ FCM token removed for user:", normalizedUserId);
    return { success: true };
  } catch (error) {
    console.error("❌ Error removing FCM token:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Mark a notification as read
 * @param {string} notificationId - UUID of the notification
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function markAsRead(notificationId) {
  try {
    const { error } = await supabaseAdmin
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", notificationId);

    if (error) {
      console.error("❌ markAsRead error:", error);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err) {
    console.error("❌ markAsRead exception:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Get unread notifications for a user
 * @param {string} userId
 * @param {number} [limit=50]
 * @returns {Promise<{success: boolean, data?: any[], error?: string}>}
 */
async function getUnreadNotifications(userId, limit = 50) {
  try {
    const { data, error } = await supabaseAdmin
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("❌ getUnreadNotifications error:", error);
      return { success: false, error: error.message };
    }

    return { success: true, data: data || [] };
  } catch (err) {
    console.error("❌ getUnreadNotifications exception:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Test function to verify Supabase connection
 * Run this on server startup or via a health check endpoint
 */
async function testSupabaseConnection() {
  try {
    const { data, error } = await supabaseAdmin
      .from("notifications")
      .select("id")
      .limit(1);

    if (error) {
      console.error("❌ Supabase connection test FAILED:", error.message);
      return false;
    }

    console.log("✅ Supabase admin connection test PASSED");
    return true;
  } catch (err) {
    console.error("❌ Supabase connection test EXCEPTION:", err.message);
    return false;
  }
}

module.exports = {
  sendInAppNotification,
  markAsRead,
  getUnreadNotifications,
  testSupabaseConnection,
  supabaseAdmin,
  saveUserFCMToken,
  removeUserFCMToken,
};

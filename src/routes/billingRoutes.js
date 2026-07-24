// const express = require("express");
// const router = express.Router();

// const User = require("../models/User");
// const GoogleBilling = require("../models/GoogleBilling");
// const { authenticateToken } = require("../utils/auth");
// const NotificationService = require("../services/NotificationService");

// router.post(
//   "/success",
//   authenticateToken,
//   async (req, res) => {
//     try {
//       console.log("[BACKEND STEP10] /api/billing/success route entered");

//       // 🚫 TEMPORARILY DISABLED: Google Play Billing feature flag check
//       // To re-enable Google Play Billing, set GOOGLE_BILLING_ENABLED=true in your environment variables.
//       // When enabled, the existing billing logic below will execute as normal.
//       if (process.env.GOOGLE_BILLING_ENABLED !== "true") {
//         console.log("[BACKEND] Google Play Billing is disabled via GOOGLE_BILLING_ENABLED flag.");
//         return res.status(503).json({
//           success: false,
//           message: "Google Play Billing is temporarily unavailable.",
//         });
//       }
//       // 🚫 End of temporary disable block — remove the above if-block and its closing brace to restore.

//       console.log("[BACKEND STEP5] body received:", req.body);

//       const { productId, purchaseToken } = req.body;
//       console.log("[BACKEND STEP4] productId value received:", productId);

//       console.log("[BACKEND STEP11] authenticateToken already ran if we are here");

//       const user = await User.findById(req.userId);

//       if (!user) {
//         console.log("[BACKEND] User not found. userId from token:", req.userId);
//         return res.status(404).json({
//           success: false,
//           message: "User not found",
//         });
//       }

//       let creditsAdded = 0;
//       let amount = 0;
//       let purchaseType = "";

//       console.log("[BACKEND] switching on productId:", productId);
//       console.log("[BACKEND] purchaseToken:", purchaseToken);

//       const currentDate = new Date();

//       if (!purchaseToken) {
//         return res.status(400).json({
//           success: false,
//           message: "Missing purchaseToken",
//         });
//       }

//       const existingBilling = await GoogleBilling.findOne({ purchaseToken });
//       if (existingBilling) {
//         // Idempotency: do not grant credits again.
//         const responsePayload = {
//           success: true,
//           plan: user.currentPlan,
//           creditsAdded: 0,
//           balance: user.balance,
//           expiryDate: user.planExpiryDate,
//         };
//         return res.json(responsePayload);
//       }

//       switch (productId) {
//         case "individual_monthly":
//           purchaseType = "subscription";
//           amount = 10;
//           creditsAdded = 2000;

//           user.userType = "individual";
//           user.currentPlan = "individual";
//           {
//             const expiry = new Date(currentDate);
//             expiry.setDate(expiry.getDate() + 30);
//             user.planExpiryDate = expiry;
//           }
//           break;

//         case "academy_monthly":
//           purchaseType = "subscription";
//           amount = 10;
//           creditsAdded = 3000;

//           user.userType = "academy";
//           user.currentPlan = "academy";
//           {
//             const expiry = new Date(currentDate);
//             expiry.setDate(expiry.getDate() + 30);
//             user.planExpiryDate = expiry;
//           }
//           break;

//         default:
//           console.log("[BACKEND] Invalid productId:", productId);
//           return res.status(400).json({
//             success: false,
//             message: "Invalid productId",
//           });
//       }


//       console.log("[BACKEND STEP12] About to call GoogleBilling.create() with:", {
//         userId: user._id,
//         productId,
//         purchaseType,
//         amount,
//         creditsAdded,
//         status: "success",
//       });

//       await GoogleBilling.create({
//         userId: user._id,
//         productId,
//         purchaseToken,
//         purchaseType,
//         amount,
//         creditsAdded,
//         status: "success",
//       });

//       console.log("[BACKEND STEP12] GoogleBilling.create() completed");

//       console.log("[BACKEND STEP13] Before balance update user.balance:", user.balance);

//       // Main balance
//       user.balance += creditsAdded;

//       console.log("[BACKEND STEP13] After balance update user.balance:", user.balance);

//       await user.save();

//       // PAYMENT_SUCCESS - Fire for every successful purchase.
//       try { 
//         await NotificationService.sendTemplate("PAYMENT_SUCCESS", user.email);
//       } catch (e) {
//         console.log("Notification failed:", e.message);
//       }

//       // SUBSCRIPTION_ACTIVATED - When subscription product purchased.
//       if (
//         productId === "individual_monthly" ||
//         productId === "academy_monthly"
//       ) {
//         try {
//           await NotificationService.sendTemplate(
//             "SUBSCRIPTION_ACTIVATED",
//             user.email
//           );
//         } catch (e) {
//           console.log("Notification failed:", e.message);
//         }
//       }

//       // CREDITS_ADDED - When credits are added (monthly subscriptions also add credits).
//       try {
//         await NotificationService.sendTemplate("CREDITS_ADDED", user.email, {
//           creditsAdded,
//           currentBalance: user.balance,
//         });
//       } catch (e) {
//         console.log("Notification failed:", e.message);
//       }


//       const responsePayload = {
//         success: true,
//         plan: user.currentPlan,
//         creditsAdded,
//         balance: user.balance,
//         expiryDate: user.planExpiryDate,
//       }; 


//       console.log("[BACKEND] Returning response:", responsePayload);

//       return res.json(responsePayload);

//     } catch (error) {
//       console.error("[BACKEND] /api/billing/success route error:", error);
//       return res.status(500).json({
//         success: false,
//         message: error.message,
//       });
//     }
//   }
// );


// module.exports = router;
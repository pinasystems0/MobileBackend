// const express = require("express");
// const router = express.Router();

// const User = require("../models/User");
// const { authenticateToken } = require("../utils/auth");
// const NotificationService = require("../services/NotificationService");

// router.post(
//   "/activate-free-plan",
//   authenticateToken,
//   async (req, res) => {
//     try {
//       const user = await User.findById(req.userId);

//       if (!user) {
//         return res.status(404).json({
//           success: false,
//           message: "User not found",
//         });
//       }

//       if (user.freeTrialUsed === true) {
//         return res.status(200).json({
//           success: false,
//           message: "Free trial already used",
//         });
//       }

//       const creditsToAdd = 1000;
//       const now = new Date();
//       const expiry = new Date(now);
//       expiry.setDate(expiry.getDate() + 30);

//       user.balance += creditsToAdd;
//       user.freeTrialUsed = true;
//       user.currentPlan = "free_trial";
//       user.userType = "free_trial";
//       user.planExpiryDate = expiry;


//       await user.save();

//       try {
//         await NotificationService.sendTemplate(
//           "FREE_TRIAL_ACTIVATED",
//           user.email
//         );
//       } catch (e) {
//         console.log("Notification failed:", e.message);
//       }

//       return res.json({
//         success: true,
//         creditsAdded: creditsToAdd,
//         balance: user.balance,
//       });
//     } catch (error) {
//       console.error("[BACKEND] /api/pricing/activate-free-plan error:", error);
//       return res.status(500).json({
//         success: false,
//         message: error.message,
//       });
//     }
//   }
// );

// module.exports = router;


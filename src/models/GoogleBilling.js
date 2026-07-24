// const mongoose = require("mongoose");

// const GoogleBillingSchema = new mongoose.Schema(
//   {
//     userId: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: "User",
//       required: true,
//     },

//     productId: {
//       type: String,
//       required: true,
//     },

//     purchaseType: {
//       type: String,
//       enum: ["subscription", "credits"],
//       required: true,
//     },

//     amount: {
//       type: Number,
//       required: true,
//     },

//     creditsAdded: {
//       type: Number,
//       required: true,
//     },

//     purchaseToken: {
//       type: String,
//       unique: true,
//       sparse: true,
//     },

//     status: {
//       type: String,
//       default: "success",
//     },
//   },
//   {
//     timestamps: true,
//   }
// );

// module.exports = mongoose.model(
//   "GoogleBilling",
//   GoogleBillingSchema
// );
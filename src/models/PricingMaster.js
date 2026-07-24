// const mongoose = require('mongoose');

// const PricingMasterSchema = new mongoose.Schema(
//   {
//     pricing_master_id: {
//       type: Number,
//       required: true,
//       unique: true,
//       index: true,
//     },

//     // 🔹 NEW FIELDS
//     pricing_plan_name: {
//       type: String,
//       trim: true,
//       default: '',
//     },
//     validity: {
//       type: Number, // in days
//       default: 0,
//     },
//     credit_limit: {
//       type: Number,
//       default: 0,
//     },
//     price: {
//       type: Number,
//       default: 0,
//     },

//     functionality: {
//       type: String,
//       required: true,
//       unique: true,
//       trim: true,
//       lowercase: true,
//     },
//     credits_per_unit: {
//       type: Number,
//       required: true,
//       min: 0,
//       default: 0,
//     },
//     modified_by: {
//       type: String,
//       default: '',
//       trim: true,
//     },
//     modified_at: {
//       type: Date,
//       default: Date.now,
//     },
//     comments: {
//       type: String,
//       default: '',
//       trim: true,
//     },
//   },
//   {
//     collection: 'pricing_master',
//     timestamps: true,
//   }
// );

// module.exports = mongoose.model('PricingMaster', PricingMasterSchema);
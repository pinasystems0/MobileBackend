// const mongoose = require('mongoose');

// const TransactionMasterSchema = new mongoose.Schema(
//   {
//     transaction_id: {
//       type: Number,
//       required: true,
//       unique: true,
//       index: true,
//     },

//     transaction_date: {
//       type: String,
//       required: true,
//     },

//     transaction_time: {
//       type: String,
//       required: true,
//     },

//     transaction_datetime: {
//       type: Date,
//       required: true,
//       default: Date.now,
//     },

//     user_id: {
//       type: mongoose.Schema.Types.ObjectId,
//       ref: 'User',
//       required: true,
//       index: true,
//     },

//     credit: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     debit: {
//       type: Number,
//       default: 0,
//       min: 0,
//     },

//     balance: {
//       type: Number,
//       required: true,
//       min: 0,
//     },

//     functionality: {
//       type: String,
//       required: true,
//       trim: true,
//       lowercase: true,
//     },

//     modified_by: {
//       type: String,
//       default: 'system',
//       trim: true,
//     },
//   },
//   {
//     collection: 'transaction_master',
//     timestamps: true,
//   }
// );

// module.exports = mongoose.model('TransactionMaster', TransactionMasterSchema);
// const express = require('express');
// const router = express.Router();
// const mongoose = require('mongoose');

// const User = require('../models/User');
// const TransactionMaster = require('../models/TransactionMaster');
// const { authenticateToken } = require('../utils/auth');


// // ───────── HELPER ─────────
// function oneYearAgo() {
//   const d = new Date();
//   d.setFullYear(d.getFullYear() - 1);
//   return d;
// }


// // ───────── 1. BALANCE REPORT ─────────
// // GET /api/reports/balance
// router.get('/balance', authenticateToken, async (req, res) => {
//   try {
//     const user = await User.findById(req.userId)
//       .select('name email balance')
//       .lean();

//     if (!user) {
//       return res.status(404).json({
//         success: false,
//         message: 'User not found',
//       });
//     }

//     const latest = await TransactionMaster.findOne({
//       user_id: req.userId,
//     })
//       .sort({ transaction_datetime: -1 })
//       .lean();

//     return res.json({
//       success: true,
//       data: {
//         user: {
//           name: user.name,
//           email: user.email,
//           balance: user.balance,
//         },
//         transaction: latest || null,
//       },
//     });
//   } catch (err) {
//     console.error('Balance error:', err);
//     res.status(500).json({
//       success: false,
//       message: 'Failed to fetch balance',
//     });
//   }
// });


// // ───────── 2. BALANCE HISTORY ─────────
// // GET /api/reports/balance-history
// router.get('/balance-history', authenticateToken, async (req, res) => {
//   try {
//     const page = Math.max(1, parseInt(req.query.page || '1'));
//     const limit = Math.min(50, parseInt(req.query.limit || '10'));
//     const skip = (page - 1) * limit;

//     const filter = {
//       user_id: new mongoose.Types.ObjectId(req.userId),
//       transaction_datetime: { $gte: oneYearAgo() },
//     };

//     const [total, rows] = await Promise.all([
//       TransactionMaster.countDocuments(filter),
//       TransactionMaster.find(filter)
//         .sort({ transaction_datetime: -1 })
//         .skip(skip)
//         .limit(limit)
//         .lean(),
//     ]);

//     const user = await User.findById(req.userId)
//       .select('name email balance')
//       .lean();

//     return res.json({
//       success: true,
//       data: {
//         user: {
//           name: user?.name,
//           email: user?.email,
//           currentBalance: user?.balance,
//         },
//         rows,
//         pagination: {
//           page,
//           limit,
//           total,
//           totalPages: Math.ceil(total / limit),
//         },
//       },
//     });
//   } catch (err) {
//     console.error('Balance history error:', err);
//     res.status(500).json({
//       success: false,
//       message: 'Failed to fetch balance history',
//     });
//   }
// });


// // ───────── 3. TRANSACTION HISTORY ─────────
// // GET /api/reports/transaction-history
// router.get('/transaction-history', authenticateToken, async (req, res) => {
//   try {
//     const page = Math.max(1, parseInt(req.query.page || '1'));
//     const limit = Math.min(50, parseInt(req.query.limit || '10'));
//     const skip = (page - 1) * limit;

//     const filter = {
//       user_id: new mongoose.Types.ObjectId(req.userId),
//       transaction_datetime: { $gte: oneYearAgo() },
//     };

//     // 🔹 Filters
//     if (req.query.type === 'credit') filter.credit = { $gt: 0 };
//     if (req.query.type === 'debit') filter.debit = { $gt: 0 };

//     if (req.query.functionality) {
//       filter.functionality = {
//         $regex: req.query.functionality,
//         $options: 'i',
//       };
//     }

//     const [total, rows] = await Promise.all([
//       TransactionMaster.countDocuments(filter),
//       TransactionMaster.find(filter)
//         .sort({ transaction_datetime: -1 })
//         .skip(skip)
//         .limit(limit)
//         .lean(),
//     ]);

//     const user = await User.findById(req.userId)
//       .select('name email balance')
//       .lean();

//     // 🔹 Summary
//     const summary = await TransactionMaster.aggregate([
//       { $match: filter },
//       {
//         $group: {
//           _id: null,
//           totalCredit: { $sum: '$credit' },
//           totalDebit: { $sum: '$debit' },
//           txCount: { $sum: 1 },
//         },
//       },
//     ]);

//     return res.json({
//       success: true,
//       data: {
//         user: {
//           name: user?.name,
//           email: user?.email,
//           currentBalance: user?.balance,
//         },
//         summary: summary[0] || {
//           totalCredit: 0,
//           totalDebit: 0,
//           txCount: 0,
//         },
//         rows,
//         pagination: {
//           page,
//           limit,
//           total,
//           totalPages: Math.ceil(total / limit),
//         },
//       },
//     });
//   } catch (err) {
//     console.error('Transaction history error:', err);
//     res.status(500).json({
//       success: false,
//       message: 'Failed to fetch transaction history',
//     });
//   }
// });

// module.exports = router;
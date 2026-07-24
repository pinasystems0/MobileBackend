// const express = require('express');
// const router = express.Router();

// const User = require('../models/User');
// const buildSessionUser = require('../utils/buildSessionUser');
// const saveTransaction = require('../utils/saveTransaction');
// const { authenticateToken } = require('../utils/auth');

// const RUPEES_PER_CREDIT = 1;

// // GET SESSION (BALANCE)
// router.get('/session', authenticateToken, async (req, res) => {
//   try {
//     const userId = req.userId;

//     if (!userId) {
//       return res.status(400).json({
//         success: false,
//         message: 'Authenticated user is required.',
//       });
//     }

//     const user = await User.findById(userId);

//     if (!user) {
//       return res.status(404).json({
//         success: false,
//         message: 'User not found.',
//       });
//     }

//     return res.json({
//       success: true,
//       sessionUser: buildSessionUser(user),
//     });
//   } catch (error) {
//     return res.status(500).json({
//       success: false,
//       message: error.message || 'Failed to fetch session user.',
//     });
//   }
// });

// // BUY CREDITS
// router.post('/buy', authenticateToken, async (req, res) => {
//   try {
//     const userId = req.userId;
//     const credits = Number(req.body?.credits || 0);

//     if (!userId) {
//       return res.status(400).json({
//         success: false,
//         message: 'Authenticated user is required.',
//       });
//     }

//     if (!Number.isFinite(credits) || credits <= 0) {
//       return res.status(400).json({
//         success: false,
//         message: 'Valid credits value is required.',
//       });
//     }

//     const existingUser = await User.findById(userId);

//     if (!existingUser) {
//       return res.status(404).json({
//         success: false,
//         message: 'User not found.',
//       });
//     }

//     const newBalance = Number(existingUser.balance || 0) + credits;
//     const amount = credits * RUPEES_PER_CREDIT;

//     await User.updateOne(
//       { _id: userId },
//       { $set: { balance: newBalance } }
//     );

//     const updatedUser = await User.findById(userId);

//     await saveTransaction({
//       userId: updatedUser._id,
//       credit: credits,
//       debit: 0,
//       balance: newBalance,
//       functionality: 'buy credits',
//       modifiedBy: updatedUser.email || 'user',
//     });

//     return res.json({
//       success: true,
//       message: 'Credits added successfully.',
//       amountPaid: amount,
//       sessionUser: buildSessionUser(updatedUser),
//     });
//   } catch (error) {
//     return res.status(500).json({
//       success: false,
//       message: error.message || 'Failed to buy credits.',
//     });
//   }
// });

// module.exports = router;

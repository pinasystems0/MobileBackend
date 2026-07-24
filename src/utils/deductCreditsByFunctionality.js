// const User = require('../models/User');
// const PricingMaster = require('../models/PricingMaster');
// const saveTransaction = require('./saveTransaction');

// async function deductCreditsByFunctionality(userId, functionality) {
//   if (!userId) {
//     const error = new Error('User not found');
//     error.code = 'USER_NOT_FOUND';
//     throw error;
//   }

//   if (!functionality || !String(functionality).trim()) {
//     const error = new Error('Functionality is required');
//     error.code = 'FUNCTIONALITY_REQUIRED';
//     throw error;
//   }

//   const normalizedFunctionality = String(functionality).trim().toLowerCase();

//   const pricing = await PricingMaster.findOne({
//     functionality: normalizedFunctionality,
//   });

//   if (!pricing) {
//     const error = new Error(`Pricing not configured for functionality: ${normalizedFunctionality}`);
//     error.code = 'PRICING_NOT_FOUND';
//     throw error;
//   }

//   const cost = Number(pricing.credits_per_unit || 0);

//   if (Number.isNaN(cost) || cost < 0) {
//     const error = new Error(`Invalid pricing configured for functionality: ${normalizedFunctionality}`);
//     error.code = 'INVALID_PRICING';
//     throw error;
//   }

//   const user = await User.findById(userId);

//   if (!user) {
//     const error = new Error('User does not exist');
//     error.code = 'USER_NOT_FOUND';
//     throw error;
//   }

//   const currentBalance = Number(user.balance || 0);

//   if (currentBalance < cost) {
//     const error = new Error('Insufficient balance');
//     error.code = 'INSUFFICIENT_BALANCE';
//     error.requiredCredits = cost;
//     error.currentBalance = currentBalance;
//     error.functionality = normalizedFunctionality;
//     throw error;
//   }

//   user.balance = currentBalance - cost;
//   await user.save();

//   await saveTransaction({
//     userId: user._id,
//     credit: 0,
//     debit: cost,
//     balance: user.balance,
//     functionality: normalizedFunctionality,
//     modifiedBy: user.email || 'system',
//   });

//   return {
//     deductedCredits: cost,
//     remainingBalance: user.balance,
//     functionality: normalizedFunctionality,
//     user,
//   };
// }

// module.exports = deductCreditsByFunctionality;
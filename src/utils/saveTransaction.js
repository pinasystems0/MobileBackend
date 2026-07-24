// const TransactionMaster = require('../models/TransactionMaster');

// async function getNextTransactionId() {
//   const last = await TransactionMaster.findOne()
//     .sort({ transaction_id: -1 })
//     .select('transaction_id')
//     .lean();

//   return last?.transaction_id ? last.transaction_id + 1 : 1;
// }

// function formatDate(d) {
//   const yyyy = d.getFullYear();
//   const mm = String(d.getMonth() + 1).padStart(2, '0');
//   const dd = String(d.getDate()).padStart(2, '0');
//   return `${yyyy}-${mm}-${dd}`;
// }

// function formatTime(d) {
//   const hh = String(d.getHours()).padStart(2, '0');
//   const mm = String(d.getMinutes()).padStart(2, '0');
//   const ss = String(d.getSeconds()).padStart(2, '0');
//   return `${hh}:${mm}:${ss}`;
// }

// async function saveTransaction({
//   userId,
//   credit = 0,
//   debit = 0,
//   balance,
//   functionality,
//   modifiedBy = 'system',
// }) {
//   const now = new Date();

//   return TransactionMaster.create({
//     transaction_id: await getNextTransactionId(),
//     transaction_date: formatDate(now),
//     transaction_time: formatTime(now),
//     transaction_datetime: now,
//     user_id: userId,
//     credit: Number(credit) || 0,
//     debit: Number(debit) || 0,
//     balance: Number(balance) || 0,
//     functionality: String(functionality || '').trim().toLowerCase(),
//     modified_by: String(modifiedBy || 'system').trim(),
//   });
// }

// module.exports = saveTransaction;
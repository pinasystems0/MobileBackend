// middleware/conversionGate.js

const User = require('../models/User');
const LlmLimitsMaster = require('../models/llmLimitsMaster.model');
const {
  buildConversionKey,
  isFreeConversion,
} = require('../utils/conversionAccess');

module.exports = async function conversionGate(req, res, next) {
  try {
    if (!req.userId) {
      return res.status(401).json({
        error: 'AUTH_REQUIRED',
        message: 'Please login first',
      });
    }

    const user = await User.findById(req.userId).lean();

    if (!user) {
      return res.status(401).json({
        error: 'USER_NOT_FOUND',
      });
    }

    if (!user.verified) {
      return res.status(403).json({
        error: 'EMAIL_NOT_VERIFIED',
      });
    }

    if (user.status !== 'active') {
      return res.status(403).json({
        error: 'ACCOUNT_INACTIVE',
      });
    }

    const from = req.body.from || req.query.from;
    const to = req.body.to || req.query.to;

    if (!from || !to) {
      return res.status(400).json({
        error: 'MISSING_CONVERSION_TYPE',
      });
    }

    const conversionKey = buildConversionKey(from, to);

    if (isFreeConversion(from, to)) {
      req.conversionUser = user;
      req.conversionFrom = from;
      req.conversionTo = to;
      return next();
    }

    const models = await LlmLimitsMaster.find({
      'conversionType.from': from,
      'conversionType.to': to,
      isActive: true,
    })
      .sort({ preference: -1 })
      .lean();

    if (!models || models.length === 0) {
      return res.status(503).json({
        error: 'NO_MODEL_AVAILABLE',
        message: `No model found for ${conversionKey}`,
      });
    }

    req.conversionUser = user;
    req.conversionModels = models;
    req.conversionModel = models[0];
    req.conversionFrom = from;
    req.conversionTo = to;

    next();
  } catch (err) {
    console.error('conversionGate error:', err);
    res.status(500).json({
      error: 'CONVERSION_GATE_ERROR',
    });
  }
};

const fetchUserRole = require('./fetchUserRole');
const { requirePaidConversion } = require('./roleGate');
const { authenticateToken } = require('../utils/auth');
const {
  hasExplicitConversionRequest,
  isFreeConversion,
} = require('../utils/conversionAccess');

const runMiddleware = (middleware, req, res) =>
  new Promise((resolve, reject) => {
    let settled = false;

    const finish = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    res.once('finish', () => finish(false));
    res.once('close', () => finish(false));

    middleware(req, res, (error) => {
      if (settled) {
        return;
      }

      if (error) {
        settled = true;
        reject(error);
        return;
      }

      finish(true);
    });
  });

module.exports = async function protectAiGenerate(req, res, next) {
  try {
    const requestSource = req.method === 'GET' ? req.query : req.body;

    if (!hasExplicitConversionRequest(requestSource)) {
      console.log('[protectAiGenerate] no explicit conversion request -> allow');
      return next();
    }

    const from = requestSource?.from ?? 'text';
    const to = requestSource?.to ?? 'text';
    const freeConversion = isFreeConversion(from, to);

    console.log(
      `[protectAiGenerate] method=${req.method} path=${req.originalUrl} from=${from} to=${to} freeConversion=${freeConversion} authHeaderPresent=${Boolean(req.headers['authorization'])}`
    );

    if (freeConversion) {
      console.log('[protectAiGenerate] free conversion -> allow without auth');
      return next();
    }

    if (!(await runMiddleware(authenticateToken, req, res))) {
      console.error('[protectAiGenerate] authenticateToken blocked request');
      return;
    }

    if (!(await runMiddleware(fetchUserRole, req, res))) {
      console.error('[protectAiGenerate] fetchUserRole blocked request');
      return;
    }

    if (!(await runMiddleware(requirePaidConversion(), req, res))) {
      console.error('[protectAiGenerate] requirePaidConversion blocked request');
      return;
    }

    console.log('[protectAiGenerate] paid conversion auth passed -> allow');
    next();
  } catch (error) {
    console.error('protectAiGenerate error:', error);
    res.status(500).json({
      success: false,
      error: 'AI generation guard failed',
    });
  }
};

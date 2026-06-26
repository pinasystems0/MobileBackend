const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const mongoose = require("mongoose");

/*
====================================================
 JWT TOKEN GENERATION
====================================================
*/

// 🔑 NORMAL LOGIN TOKEN
const generateToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), email: user.email }, // ✅ ensure string
    process.env.JWT_SECRET || "your-secret-key-change-in-production",
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
};

// 🔑 GOOGLE LOGIN TOKEN
const generateGoogleUserToken = (user) => {
  return jwt.sign(
    { id: user._id.toString(), email: user.email }, // ✅ ensure string
    process.env.JWT_SECRET || "your-secret-key-change-in-production",
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
};

/*
====================================================
 VERIFY TOKEN
====================================================
*/
const verifyToken = (token) => {
  try {
    return jwt.verify(
      token,
      process.env.JWT_SECRET || "your-secret-key-change-in-production"
    );
  } catch (err) {
    return null;
  }
};

/*
====================================================
 AUTH MIDDLEWARE (CRITICAL FIX HERE)
====================================================
*/
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];

  console.log("[BACKEND STEP7/STEP11] authenticateToken start. authorization header present? ", Boolean(authHeader));

  // ❌ No header
  if (!authHeader) {
    console.log("[BACKEND STEP11] authenticateToken failing: Authorization header missing");
    return res.status(401).json({
      success: false,
      message: "Authorization header missing",
    });
  }

  const token = authHeader.split(" ")[1]; // Bearer <token>

  console.log("[BACKEND STEP7/STEP11] authenticateToken token extracted present? ", Boolean(token));

  // ❌ No token
  if (!token) {
    console.log("[BACKEND STEP11] authenticateToken failing: Access token required");
    return res.status(401).json({
      success: false,
      message: "Access token required",
    });
  }

  const decoded = verifyToken(token);

  console.log("[BACKEND STEP11] authenticateToken decoded is null? ", decoded === null);

  // ❌ Invalid / expired / malformed token
  if (
    !decoded ||
    !decoded.id ||
    !mongoose.Types.ObjectId.isValid(decoded.id)
  ) {
    console.log("[BACKEND STEP11] authenticateToken failing: Invalid or expired token");
    return res.status(403).json({
      success: false,
      message: "Invalid or expired token",
    });
  }

  // ✅ SINGLE SOURCE OF TRUTH
  req.userId = decoded.id; // guaranteed valid ObjectId string
  req.userEmail = decoded.email;

  console.log("[BACKEND STEP11] authenticateToken success. req.userId:", req.userId);

  next();
};


/*
====================================================
 RANDOM TOKEN HELPERS
====================================================
*/

const generateRandomToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

const generateVerificationTokenWithExpiry = () => {
  const token = generateRandomToken();
  const expires = new Date();
  expires.setHours(expires.getHours() + 24);
  return { token, expires };
};

const generatePasswordResetTokenWithExpiry = () => {
  const token = generateRandomToken();
  const expires = new Date();
  expires.setMinutes(expires.getMinutes() + 60);
  return { token, expires };
};

module.exports = {
  generateToken,
  generateGoogleUserToken,
  verifyToken,
  authenticateToken,
  generateRandomToken,
  generateVerificationTokenWithExpiry,
  generatePasswordResetTokenWithExpiry,
};

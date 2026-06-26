const multer = require("multer");
const fs = require("fs");
const path = require("path");

// FIX #1: Ensure uploads/question-bank/ exists before multer initialization
const uploadDir = path.resolve(__dirname, "../../uploads/question-bank/");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_EXTS = new Set([

  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".pdf",
]);

// Explicit denylist (subset of above, but keeps requirement clear)
const REJECT_EXTS = new Set([
  ".exe",
  ".zip",
  ".apk",
  ".js",
  ".bat",
  ".dll",
]);

function getExtLower(filename = "") {
  return String(filename || "").toLowerCase().includes(".")
    ? path.extname(filename).toLowerCase()
    : "";
}

function validateExt(file) {
  const ext = getExtLower(file.originalname);
  if (REJECT_EXTS.has(ext)) {
    throw new Error(`Rejected file extension: ${ext}`);
  }
  if (!ALLOWED_EXTS.has(ext)) {
    throw new Error(`Unsupported file extension: ${ext || ""}`);
  }
  return ext;
}

// store in memory? We must not store raw files in Mongo, but can store temporarily on disk.
// We'll store in os tmp folder managed by multer.
const upload = multer({
  dest: uploadDir,

  limits: {
    fileSize: 8 * 1024 * 1024, // 8MB per file safety; adjust if needed
    files: 4,
  },
  fileFilter: (req, file, cb) => {
    try {
      validateExt(file);
      cb(null, true);
    } catch (e) {
      cb(e);
    }
  },
});

// For multiple fields: imageFiles[] and pdfFiles[]
const multipartFieldsMiddleware = upload.fields([
  { name: "image", maxCount: 2 },
  { name: "pdf", maxCount: 2 },
]);

module.exports = {
  multipartFieldsMiddleware,
};


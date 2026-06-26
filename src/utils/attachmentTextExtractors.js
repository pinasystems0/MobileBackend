const fs = require("fs");
const path = require("path");

const MAX_OCR_CHARS = 3000;
const MAX_PDF_CHARS = 5000;

const ALLOWED_IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const ALLOWED_PDF_EXTS = new Set([".pdf"]);

function getExtLower(filename = "") {
  return String(filename || "")
    .toLowerCase()
    .includes(".")
    ? path.extname(filename).toLowerCase()
    : "";
}

function clampText(text, maxChars) {
  const s = String(text || "");
  if (s.length <= maxChars) return s;
  return s.slice(0, maxChars);
}

async function extractImageOcrText({ filePath, originalName }) {
  const ext = getExtLower(originalName);
  if (!ALLOWED_IMAGE_EXTS.has(ext)) {
    throw new Error(`Unsupported image extension: ${ext || ""}`);
  }

  const tesseract = require("tesseract.js");

  // FIX #4: OCR language support (eng+hin default; add mar only if traineddata exists)
  const fs = require("fs");

  const defaultLang = "eng+hin";
  const marLang = "eng+hin+mar";

  // Attempt to detect Marathi traineddata availability without hard-failing.
  // tesseract.js typically keeps traineddata under ./traineddata relative to module.
  let hasMarathi = false;
  try {
    const trainedDataDir = path.resolve(
      path.dirname(require.resolve("tesseract.js")),
      "../",
      "traineddata"
    );

    const marTrained = [
      "mar.traineddata",
      "hin+mar.traineddata",
      "eng+hin+mar.traineddata",
    ];

    hasMarathi = marTrained.some((f) => fs.existsSync(path.join(trainedDataDir, f)));
  } catch (e) {
    hasMarathi = false;
  }

  const lang = hasMarathi ? marLang : defaultLang;
  console.log("QUESTION_BANK_OCR_LANGUAGES", { languages: lang });

  const result = await tesseract.recognize(filePath, lang);
  const text = result?.data?.text || "";
  return clampText(text, MAX_OCR_CHARS);
}

async function extractPdfText({ filePath, originalName }) {
  const ext = getExtLower(originalName);
  if (!ALLOWED_PDF_EXTS.has(ext)) {
    throw new Error(`Unsupported pdf extension: ${ext || ""}`);
  }

  const pdfParse = require("pdf-parse");
  const buffer = fs.readFileSync(filePath);
  const parsed = await pdfParse(buffer);
  const text = parsed?.text || "";
  return clampText(text, MAX_PDF_CHARS);
}

module.exports = {
  MAX_OCR_CHARS,
  MAX_PDF_CHARS,
  extractImageOcrText,
  extractPdfText,
};


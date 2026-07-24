const fs = require("fs");

const path = require("path");

// In-memory cache: key = absolute file path
const cache = new Map();

function getSyllabusBaseDir() {
  // backend/data/syllabus
  return path.join(__dirname, "../../../data/syllabus");
}

function getChapterFilePath({ board, class: classLevel, subject, chapterFilename }) {
  const baseDir = getSyllabusBaseDir();
  if (!board || !classLevel || !subject || !chapterFilename) {
    throw new Error(
      "Missing required parameters: board, class, subject, chapterFilename"
    );
  }

  const classDir = `Class ${String(classLevel)}`;
  const subjectDir = String(subject);

  // Some index.json files may contain a "file" field that doesn't match the actual
  // chapter folder name (e.g., it might be chapter_01_*.json while the real data is
  // stored under a folder named like the chapter).
  // This loader therefore tries a few candidate paths without changing the API.

  const candidates = [
    // 1) Direct filename inside subject folder
    path.join(baseDir, String(board), classDir, subjectDir, String(chapterFilename)),

    // 2) If chapterFilename is provided but is actually a folder name
    path.join(baseDir, String(board), classDir, subjectDir, String(chapterFilename), "index.json"),

    // 3) Sometimes index.json chapter files are stored as a single JSON file
    // whose name is the chapter title (e.g., "Relations and Functions") and
    // not the "chapter_XX_*.json" filename. If chapterFilename doesn't exist,
    // resolveChapterPath will fall back to this generic scan.
  ];


  // Return first candidate; fallback behavior (2) & (3) handled in loadSyllabusJson.
  return candidates[0];
}

async function resolveChapterPath({ board, class: classLevel, subject, chapterFilename }) {
  const baseDir = getSyllabusBaseDir();

  const classDir = `Class ${String(classLevel)}`;
  const subjectDir = String(subject);
  const cf = String(chapterFilename);

  const direct = path.join(baseDir, String(board), classDir, subjectDir, cf);

  if (fs.existsSync(direct)) return direct;

  const indexJsonInFolder = path.join(baseDir, String(board), classDir, subjectDir, cf, "index.json");
  if (fs.existsSync(indexJsonInFolder)) return indexJsonInFolder;

  // Try: if cf points to folder, load first *.json file inside it
  const folderPath = path.join(baseDir, String(board), classDir, subjectDir, cf);
  if (fs.existsSync(folderPath) && fs.statSync(folderPath).isDirectory()) {
    const files = fs.readdirSync(folderPath);
    const jsonFile = files.find((f) => f.toLowerCase().endsWith('.json'));
    if (jsonFile) return path.join(folderPath, jsonFile);
  }

  // As last resort, if the chapterFilename points to a single JSON file, use it.
  // (This matches your current data layout where "Relations and Functions" is a file.)
  if (fs.existsSync(direct) === false) {
    const fileCandidate = path.join(baseDir, String(board), classDir, subjectDir, cf);
    if (fs.existsSync(fileCandidate) && fs.statSync(fileCandidate).isFile()) {
      return fileCandidate;
    }
  }

  // As last resort, if subjectDir contains exactly one chapter json, use it.
  const subjectPath = path.join(baseDir, String(board), classDir, subjectDir);
  if (fs.existsSync(subjectPath) && fs.statSync(subjectPath).isDirectory()) {
    const files = fs.readdirSync(subjectPath);
    const jsonFiles = files.filter((f) => f.toLowerCase().endsWith('.json'));
    if (jsonFiles.length === 1) {
      return path.join(subjectPath, jsonFiles[0]);
    }
  }


  return direct;
}


async function loadSyllabusJson({ board, class: classLevel, subject, chapterFilename }) {
  const absPath = await resolveChapterPath({
    board,
    class: classLevel,
    subject,
    chapterFilename,
  });

  console.log("[JSON_LOADER] resolveChapterPath returned:", absPath);

  if (cache.has(absPath)) {
    console.log("[JSON_LOADER] cache hit for:", absPath);
    return cache.get(absPath);
  }

  try {
    const raw = await fs.promises.readFile(absPath, "utf-8");
    const parsed = JSON.parse(raw);
    console.log("[JSON_LOADER] loaded syllabus JSON successfully from:", absPath);
    cache.set(absPath, parsed);
    return parsed;
  } catch (err) {
    console.error("[JSON_LOADER] failed to load syllabus JSON from:", absPath, err.stack || err.message);
    throw err;
  }
}


function clearCache() {
  cache.clear();
}


function getIndexFilePath({ board, class: classLevel, subject }) {
  // Required structure:
  // data/syllabus/<board>/<class_12>/<subject>/index.json
  if (!board || !classLevel || !subject) {
    throw new Error("Missing required parameters: board, class, subject");
  }

  const baseDir = getSyllabusBaseDir();
  return path.join(
    baseDir,
    String(board),
    // Project data currently stored under folder name "Class 12" (with a space)
    `Class ${String(classLevel)}`,


    String(subject),
    "index.json"
  );
}

async function loadIndexJson({ board, class: classLevel, subject }) {
  // Attempt the main path first
  let absPath = getIndexFilePath({ board, class: classLevel, subject });

  // Some older logic/data expects `class_${classLevel}` instead of `Class ${classLevel}`.
  // Add a fallback so we can read the existing index.json reliably.
  const fallbackAbsPath = path.join(
    getSyllabusBaseDir(),
    String(board),
    `class_${String(classLevel)}`,
    String(subject),
    "index.json"
  );

  if (!fs.existsSync(absPath) && fs.existsSync(fallbackAbsPath)) {
    absPath = fallbackAbsPath;
  }

  console.log("[JSON_LOADER] loadIndexJson absPath:", absPath);

  if (cache.has(absPath)) {
    console.log("[JSON_LOADER] index cache hit for:", absPath);
    return cache.get(absPath);
  }

  try {
    const raw = await fs.promises.readFile(absPath, "utf-8");
    const parsed = JSON.parse(raw);
    console.log("[JSON_LOADER] loaded index JSON successfully from:", absPath);
    cache.set(absPath, parsed);
    return parsed;
  } catch (err) {
    console.error("[JSON_LOADER] failed to load index JSON from:", absPath, err.stack || err.message);
    throw err;
  }
}



module.exports = {
  loadSyllabusJson,
  loadIndexJson,
  clearCache,
};



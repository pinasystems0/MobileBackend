const fs = require("fs");
const path = require("path");

/**
 * jsonParser.js
 * ------------
 * FULL recursive educational JSON extraction.
 *
 * Output contract:
 * {
 *   nodes: Array<KnowledgeNode>,
 *   raw: chapterJson,
 * }
 *
 * KnowledgeNode:
 * {
 *   id: string,
 *   type: string|null,
 *   field: string|null,
 *   name: string|null,
 *   value: any,
 *   text: string|null,
 *   path: string,
 *   parentPath: string,
 *   aliases: string[],
 *   relatedTopics: string[],
 * }
 */

function getSyllabusBaseDir() {
  return path.join(__dirname, "../../../data/syllabus");
}

function normalizeText(value) {
  if (value == null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return null;
}

function normalizeArray(value) {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item != null)
      .map((item) => (typeof item === "string" ? item.trim() : item))
      .filter((item) => item !== "" && item !== null && item !== undefined);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  return [];
}

function normalizeName(value) {
  const normalized = normalizeText(value);
  if (!normalized) return "";
  return normalized.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function inferTypeFromField(field) {
  const f = String(field || "").toLowerCase();

  if (f.includes("definition") || f === "def" || f.includes("meaning")) return "definition";
  if (f.includes("important_point") || f.includes("key_points") || f.includes("important")) return "important_points";
  if (f.includes("revision") || f.includes("quick_revision") || f.includes("quick revision") || f.includes("revise")) return "revision_notes";
  if (f.includes("worked")) return "worked_examples";
  if (f.includes("worked_example")) return "worked_examples";
  if (f.includes("examples") || f.includes("example")) return "examples";
  if (f.includes("formula") || f.includes("equation") || f.includes("expression")) return "formula";
  if (f.includes("property")) return "properties";
  if (f.includes("application") || f.includes("applications") || f.includes("uses") || f === "use" || f.includes("use_of")) return "applications";
  if (f.includes("alias")) return "aliases";
  if (f.includes("related")) return "related_topics";
  if (f.includes("comparison") || f.includes("difference")) return "comparison";
  if (f.includes("content") || f.includes("explanation") || f.includes("description")) return "explanation";

  return null;
}

function inferNameFromObjectKey(key, value) {
  const k = String(key || "").toLowerCase();

  if (
    k.includes("title") ||
    k.includes("topic") ||
    k.includes("term") ||
    k.includes("name") ||
    k.includes("section_title")
  ) {
    return normalizeText(value);
  }

  return null;
}

function toTextForSearch(value) {
  if (value == null) return null;

  if (typeof value === "string") return value.trim() ? value : null;
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "true" : "false";

  if (Array.isArray(value)) {
    const parts = value
      .map((v) => toTextForSearch(v))
      .filter(Boolean);
    return parts.length ? parts.join("\n") : null;
  }

  if (typeof value === "object") {
    try {
      const entries = Object.entries(value).slice(0, 20);
      const parts = [];
      for (const [k, v] of entries) {
        const tv = toTextForSearch(v);
        if (tv) parts.push(`${k}: ${tv}`);
      }
      const joined = parts.join("\n");
      return joined ? joined : null;
    } catch {
      return null;
    }
  }

  return null;
}

function normalizeAliasesAndRelated(obj) {
  const aliases = [];
  const related = [];

  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      const lk = String(k || "").toLowerCase();
      if (lk.includes("alias")) aliases.push(...normalizeArray(v).map(String));
      if (lk.includes("related")) related.push(...normalizeArray(v).map(String));
    }
  }

  const dedupe = (arr) => {
    const seen = new Set();
    const out = [];
    for (const x of arr) {
      const key = String(x).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(String(x));
    }
    return out;
  };

  return { aliases: dedupe(aliases), relatedTopics: dedupe(related) };
}

function buildNodeId(p) {
  return `node_${p.replace(/[^a-zA-Z0-9_\.\[\]-]/g, "_")}`;
}

function guessNodeField(p) {
  const parts = String(p).split(".");
  const last = parts[parts.length - 1] || "";
  return last.replace(/\[\d+\]/g, "").trim() || null;
}

function buildParentPath(p) {
  const idx = String(p).lastIndexOf(".");
  if (idx < 0) return "";
  return String(p).slice(0, idx);
}

function extractAllNodes({ chapterJson }) {
  const nodes = [];
  if (!chapterJson || typeof chapterJson !== "object") return { nodes };

  let counter = 0;
  const MAX_NODES = 25000;

  const walk = (current, pathStr) => {
    if (nodes.length >= MAX_NODES) return;

    const field = guessNodeField(pathStr);
    const aliasesRelated =
      current && typeof current === "object"
        ? normalizeAliasesAndRelated(current)
        : { aliases: [], relatedTopics: [] };

    const text = toTextForSearch(current);
    if (text) {
      const type = inferTypeFromField(field);
      const name = inferNameFromObjectKey(field, current);

      nodes.push({
        id: buildNodeId(pathStr) + "_" + counter++,
        type,
        field,
        name,
        value: current,
        text,
        path: pathStr,
        parentPath: buildParentPath(pathStr),
        aliases: aliasesRelated.aliases,
        relatedTopics: aliasesRelated.relatedTopics,
      });
    }

    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i++) {
        walk(current[i], `${pathStr}[${i}]`);
        if (nodes.length >= MAX_NODES) break;
      }
      return;
    }

    if (current && typeof current === "object") {
      for (const [k, v] of Object.entries(current)) {
        walk(v, pathStr ? `${pathStr}.${k}` : k);
        if (nodes.length >= MAX_NODES) break;
      }
    }
  };

  walk(chapterJson, "");
  return { nodes };
}

/**
 * parseChapterJson
 * ----------------
 * Keeps compatibility with existing callers by returning { nodes, topics: [] }.
 */
function parseChapterJson({ chapterJson }) {
  const { nodes } = extractAllNodes({ chapterJson });
  return { nodes, topics: [] };
}

// ---------------- Existing loader helpers ----------------

function findJsonFileInDirectory(directory) {
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) return null;

  const entries = fs.readdirSync(directory);
  const jsonFiles = entries.filter((entry) => entry.toLowerCase().endsWith(".json"));
  if (jsonFiles.length === 0) return null;

  const indexFile = jsonFiles.find((entry) => entry.toLowerCase() === "index.json");
  if (indexFile) return path.join(directory, indexFile);

  if (jsonFiles.length === 1) return path.join(directory, jsonFiles[0]);

  return null;
}

function computeNameMatch(targetTokens, candidateTokens) {
  if (!targetTokens.length || !candidateTokens.length) return 0;

  const targetSet = new Set(targetTokens);
  const candidateSet = new Set(candidateTokens);
  let overlap = 0;

  for (const token of candidateSet) {
    if (targetSet.has(token)) overlap += 1;
  }

  return overlap / Math.max(candidateSet.size, 1);
}

function tokenizeName(value) {
  return normalizeName(value).split(/\s+/).filter(Boolean);
}

function getNormalizedTargetTokens(chapterFilename) {
  const trimmed = normalizeName(chapterFilename);
  const normalizedTarget = trimmed ? trimmed.replace(/\.json$/i, "") : "";
  return tokenizeName(normalizedTarget);
}

function resolveChapterJsonPath({ board, class: classLevel, subject, chapterFilename }) {
  const baseDir = getSyllabusBaseDir();
  const subjectPath = path.join(baseDir, String(board), `Class ${String(classLevel)}`, String(subject));

  if (!fs.existsSync(subjectPath) || !fs.statSync(subjectPath).isDirectory()) return null;

  const trimmedFilename = normalizeName(chapterFilename) || "";

  if (chapterFilename) {
    const directFile = path.join(subjectPath, String(chapterFilename));
    if (fs.existsSync(directFile) && fs.statSync(directFile).isFile()) return directFile;

    const directFolder = path.join(subjectPath, String(chapterFilename));
    if (fs.existsSync(directFolder) && fs.statSync(directFolder).isDirectory()) {
      const found = findJsonFileInDirectory(directFolder);
      if (found) return found;
    }

    const fileWithJson = path.join(subjectPath, `${String(chapterFilename)}.json`);
    if (fs.existsSync(fileWithJson) && fs.statSync(fileWithJson).isFile()) return fileWithJson;
  }

  // Fallback: choose best-scoring candidate file/folder by name similarity
  const entries = fs.readdirSync(subjectPath);
  const candidates = [];

  for (const entry of entries) {
    const absolutePath = path.join(subjectPath, entry);
    try {
      const stats = fs.statSync(absolutePath);
      if (stats.isFile()) {
        if (entry.toLowerCase() !== "index.json") {
          candidates.push({ absolutePath, name: entry, type: "file" });
        }
      }
      if (stats.isDirectory()) {
        const found = findJsonFileInDirectory(absolutePath);
        if (found) candidates.push({ absolutePath: found, name: entry, type: "directory" });
      }
    } catch {
      continue;
    }
  }

  const targetTokens = getNormalizedTargetTokens(chapterFilename);
  let best = { score: 0, path: null };

  for (const candidate of candidates) {
    const candidateTokens = tokenizeName(candidate.name);
    const score = computeNameMatch(targetTokens, candidateTokens);
    if (score > best.score) best = { score, path: candidate.absolutePath };
  }

  if (best.score >= 0.3) return best.path;
  if (candidates.length === 1) return candidates[0].absolutePath;

  return null;
}

async function loadChapterJsonFromFile({ board, class: classLevel, subject, chapterFilename }) {
  const absPath = resolveChapterJsonPath({ board, class: classLevel, subject, chapterFilename });
  if (!absPath) return null;

  try {
    const raw = await fs.promises.readFile(absPath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function loadChapterJsonIfNeeded({ chapterJson, board, class: classLevel, subject, chapterFilename }) {
  if (chapterJson && chapterJson.content && typeof chapterJson.content === "object") return chapterJson;
  const loaded = await loadChapterJsonFromFile({ board, class: classLevel, subject, chapterFilename });
  return loaded || chapterJson;
}

module.exports = {
  parseChapterJson,
  loadChapterJsonFromFile,
  loadChapterJsonIfNeeded,
};


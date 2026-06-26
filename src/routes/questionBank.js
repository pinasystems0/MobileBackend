const express = require("express");
const axios = require("axios");
const fs = require("fs");
const path = require("path");

const router = express.Router();

// NOTE: Mistral key MUST be hardcoded inside this file as per requirement.
// If you want env-based behavior later, replace this single line only.
const MISTRAL_API_KEY = process.env.MISTRAL_API_KEY || "";

// =============================
// AI provider architecture
// =============================
const AI_PROVIDERS = {
  mistral: {
    endpoint: "https://api.mistral.ai/v1/chat/completions",
    model: "mistral-small-latest",
  },
  openai: {},
  gemini: {},
};

const ACTIVE_PROVIDER = "mistral";

// =============================
// Dynamic syllabus registry (startup cache)
// =============================
let SYLLABUS_REGISTRY = [];
let registryInitialized = false;

async function buildSyllabusRegistry() {
  if (registryInitialized) return;

  console.log("SYLLABUS_REGISTRY_BUILT", { initializing: true });

  const mongoose = require("mongoose");
  const collections = await mongoose.connection.db.listCollections().toArray();

  const registry = [];

  for (const c of collections) {
    const collectionName = c?.name;
    if (!collectionName) continue;

    const collection = mongoose.connection.collection(collectionName);

    // Read ALL docs needed to extract unique (board, className) pairs.
    const docs = await collection
      .find(
        {},
        {
          projection: {
            board: 1,
            boardName: 1,
            educationBoard: 1,
            university: 1,
            council: 1,
            program: 1,
            course: 1,
            stream: 1,
            faculty: 1,

            class: 1,
            className: 1,
            year: 1,
            programYear: 1,
            semester: 1,
            standard: 1,
            grade: 1,
            academicYear: 1,

            subject_name: 1,
            subjectName: 1,
            courseCode: 1,
            units: 1,
          },
        }
      )
      .toArray();

    if (!docs.length) continue;

    // Determine schemaType using first doc as representative.
    const firstDoc = docs[0] || {};

    const hasAnySyllabusField = Boolean(
      firstDoc.board ??
        firstDoc.boardName ??
        firstDoc.educationBoard ??
        firstDoc.class ??
        firstDoc.className ??
        firstDoc.subject_name ??
        firstDoc.subjectName ??
        firstDoc.courseCode ??
        firstDoc.units
    );

    if (!hasAnySyllabusField) {
      console.log("SYLLABUS_COLLECTION_SKIPPED", {
        collectionName,
        reason: "missing_syllabus_fields",
      });
      continue;
    }

    let schemaType = "GENERIC";

    if (
      firstDoc.courseCode !== undefined &&
      firstDoc.subjectName !== undefined &&
      firstDoc.units !== undefined
    ) {
      schemaType = "BPT";
    } else if (
      (firstDoc.subject_name !== undefined || firstDoc.subjectName !== undefined) &&
      (firstDoc.class !== undefined || firstDoc.className !== undefined || firstDoc.year !== undefined || firstDoc.programYear !== undefined) &&
      (firstDoc.board !== undefined || firstDoc.boardName !== undefined || firstDoc.educationBoard !== undefined || firstDoc.university !== undefined || firstDoc.council !== undefined) &&
      firstDoc.units !== undefined
    ) {
      schemaType = "CBSE";
    }

    // Deduplicate unique combinations per collection.
    const comboSet = new Set();

    for (const doc of docs) {
      if (!doc || typeof doc !== "object") continue;

      let board =
        doc.board ??
        doc.program ??
        doc.course ??
        doc.stream ??
        doc.faculty ??
        "GENERAL";

      let className =
        doc.year ??
        doc.programYear ??
        doc.semester ??
        doc.class ??
        doc.className;

      // Skip collection row only when BOTH identifiers are missing.
      if (!board && !className) continue;

      if (!board) board = "GENERAL";
      if (!className) className = "GENERAL";

      const b = String(board).trim();
      const c = String(className).trim();

      const key = `${b}||${c}||${collectionName}`;
      if (comboSet.has(key)) continue;
      comboSet.add(key);

      registry.push({
        board: b,
        className: c,
        collectionName,
        schemaType,
      });

      console.log("SYLLABUS_REGISTRY_ENTRY_ADDED", {
        collectionName,
        board: b,
        className: c,
        schemaType,
      });
    }

    console.log("SYLLABUS_COLLECTION_FOUND", {
      collectionName,
      boardClassCombos: comboSet.size,
      schemaType,
    });
  }

  // Global dedupe: board + className + collectionName
  const seen = new Set();
  const deduped = [];
  for (const entry of registry) {
    const key = `${entry.board}||${entry.className}||${entry.collectionName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(entry);
  }

  SYLLABUS_REGISTRY = deduped;
  registryInitialized = true;

  console.log("SYLLABUS_REGISTRY_BUILT", { count: SYLLABUS_REGISTRY.length });
}

function findRegistryEntry(board, className) {
  console.log("REGISTRY_LOOKUP", { board, className });

  const b = String(board || "").trim().toLowerCase();
  const c = String(className || "").trim().toLowerCase();

  const found = SYLLABUS_REGISTRY.find(
    (e) =>
      String(e.board || "").trim().toLowerCase() === b &&
      String(e.className || "").trim().toLowerCase() === c
  );

  if (!found) {
    console.log("REGISTRY_LOOKUP_FAILED", { board, className });
    return null;
  }

  console.log("REGISTRY_LOOKUP_SUCCESS", {
    board: found.board,
    className: found.className,
    collectionName: found.collectionName,
    schemaType: found.schemaType,
  });

  return {
    collectionName: found.collectionName,
    schemaType: found.schemaType,
  };
}

// =============================
// Normalization helpers
// =============================
function toSafeNumber(v, fallback = null) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function pickFirstString(...values) {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function extractTopics(unitRaw, schemaType) {
  // Future-proof: topics may come as strings/arrays/objects
  if (!unitRaw) return [];

  const candidates = [
    unitRaw.topics,
    unitRaw.topic,
    unitRaw.contents,
    unitRaw.chapters,
    unitRaw.chapter_contents,
    unitRaw.chapterContents,
  ];

  for (const cand of candidates) {
    if (Array.isArray(cand)) {
      if (cand.every((x) => typeof x === "string")) {
        return cand.map((s) => s.trim()).filter(Boolean);
      }

      const out = [];
      for (const item of cand) {
        if (!item) continue;
        if (typeof item === "string") {
          const s = item.trim();
          if (s) out.push(s);
          continue;
        }
        if (typeof item === "object") {
          const s = pickFirstString(
            item.title,
            item.topic,
            item.unit_name,
            item.unitName,
            item.content,
            item.contents
          );
          if (s) out.push(s);
        }
      }
      if (out.length) return out;
    }

    if (typeof cand === "string" && cand.trim()) {
      const s = cand.trim();
      const maybeList = s
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean);
      return maybeList.length >= 2 ? maybeList : [s];
    }

    if (cand && typeof cand === "object") {
      if (Array.isArray(cand.chapters)) {
        const out = [];
        for (const ch of cand.chapters) {
          if (!ch) continue;
          if (typeof ch === "string") {
            const s = ch.trim();
            if (s) out.push(s);
            continue;
          }
          if (typeof ch === "object") {
            const title = pickFirstString(
              ch.title,
              ch.chapter_name,
              ch.unit_name,
              ch.name
            );
            const contents = ch.contents || ch.content || ch.body;
            const contentStrings = extractTopics({ contents });
            if (title) out.push(title);
            if (contentStrings.length) out.push(...contentStrings);
          }
        }
        return out;
      }
    }
  }

  const chapters = unitRaw?.chapters;
  if (Array.isArray(chapters)) {
    const out = [];
    for (const ch of chapters) {
      if (!ch) continue;
      if (typeof ch === "string") {
        const s = ch.trim();
        if (s) out.push(s);
        continue;
      }
      if (typeof ch === "object") {
        const title = pickFirstString(ch.title, ch.name, ch.chapter_name);
        if (title) out.push(title);
        const contents = ch.contents || ch.content || ch.body;
        if (Array.isArray(contents)) {
          for (const c of contents) {
            const s = typeof c === "string" ? c.trim() : "";
            if (s) out.push(s);
          }
        } else if (typeof contents === "string" && contents.trim()) {
          const lines = contents
            .split(/\r?\n/)
            .map((x) => x.trim())
            .filter(Boolean);
          out.push(...lines);
        }
      }
    }
    return out;
  }

  return [];
}

function slug(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "*")
    .replace(/^[*]+|[_]+$/g, "");
}

function normalizeSubject(subjectRaw, schemaType) {
  if (!subjectRaw || typeof subjectRaw !== "object") {
    return { courseCode: "", subjectName: "" };
  }

  const subjectName = pickFirstString(
    subjectRaw.subjectName,
    subjectRaw.subject_name,
    subjectRaw.title,
    subjectRaw.name,
    subjectRaw.subject
  );

  const resolvedCourseCode = pickFirstString(
    subjectRaw.courseCode,
    subjectRaw.course_code,
    subjectRaw.code,
    subjectRaw.subjectCode,
    subjectRaw._id
  );

  const finalCourseCode = resolvedCourseCode || slug(subjectName);

  return {
    courseCode: finalCourseCode || subjectName || "",
    subjectName: subjectName || "",
  };
}

function normalizeUnit(unitRaw, schemaType) {
  if (!unitRaw || typeof unitRaw !== "object") {
    return { unitNo: null, title: "" };
  }

  const unitNo = toSafeNumber(
    unitRaw.unitNo ??
      unitRaw.unit_no ??
      unitRaw.unitNoNumber ??
      unitRaw.unitNoValue ??
      unitRaw.unitNoNo ??
      unitRaw.unitNoIndex ??
      unitRaw.unitNoStr,
    null
  );

  const title = pickFirstString(
    unitRaw.title,
    unitRaw.unit_name,
    unitRaw.unitName,
    unitRaw.unit,
    unitRaw.name
  );

  const unitNoAlt =
    unitNo ??
    toSafeNumber(
      unitRaw.unitNumber ??
        unitRaw.unit_number ??
        unitRaw.unitNoAlt ??
        unitRaw.unitNoId,
      null
    );

  return {
    unitNo: unitNoAlt ?? null,
    title: title || "",
  };
}

function getCollectionModelName(collectionName) {
  return collectionName;
}

async function fetchProfileFromUser(req) {
  const user = req.user || {};

  const board =
    user.board || user?.profile?.board || user?.userProfile?.board || user?.class?.board || "";

  const classValue =
    user.class ||
    user?.profile?.class ||
    user?.userProfile?.class ||
    user?.class?.className ||
    "";

  return {
    class: String(classValue || ""),
    board: String(board || ""),
  };
}

// =============================
// GET /api/question-bank/registry
// =============================
router.get("/question-bank/registry", async (req, res) => {
  console.log("REGISTRY_STATUS_REQUEST", { ip: req.ip });

  try {
    if (!registryInitialized) {
      await buildSyllabusRegistry();
    }

    return res.status(200).json({
      count: SYLLABUS_REGISTRY.length,
      collections: SYLLABUS_REGISTRY.map((e) => ({
        board: e.board,
        className: e.className,
        collectionName: e.collectionName,
        schemaType: e.schemaType,
      })),
    });
  } catch (err) {
    console.error("REGISTRY_STATUS_REQUEST_ERROR", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Registry status request failed",
    });
  }
});

// =============================
// POST /api/question-bank/rebuild-registry
// =============================
router.post("/question-bank/rebuild-registry", async (req, res) => {
  console.log("REGISTRY_REBUILD_REQUEST", { ip: req.ip });

  try {
    SYLLABUS_REGISTRY = [];
    registryInitialized = false;

    await buildSyllabusRegistry();

    console.log("REGISTRY_REBUILD_SUCCESS", {
      count: SYLLABUS_REGISTRY.length,
    });

    return res.status(200).json({
      success: true,
      count: SYLLABUS_REGISTRY.length,
    });
  } catch (err) {
    console.error("REGISTRY_REBUILD_FAILED", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Registry rebuild failed",
    });
  }
});

// =============================
// GET /api/question-bank/profile
// =============================
router.get("/question-bank/profile", async (req, res) => {
  console.log("PROFILE_REQUEST", {
    ip: req.ip,
    hasUser: Boolean(req.user),
  });

  try {
    const profile = await fetchProfileFromUser(req);
    return res.status(200).json(profile);
  } catch (err) {
    console.error("PROFILE_REQUEST_ERROR", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Profile fetch failed",
    });
  }
});

// =============================
// GET /api/question-bank/classes
// =============================
router.get("/question-bank/classes", async (req, res) => {
  console.log("CLASSES_REQUEST", {});

  try {
    if (!registryInitialized) {
      await buildSyllabusRegistry();
    }

    const classes = Array.from(
      new Set(SYLLABUS_REGISTRY.map((e) => e.className))
    ).sort();

    return res.status(200).json({ classes });
  } catch (err) {
    console.error("CLASSES_REQUEST_ERROR", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to fetch classes",
    });
  }
});

// =============================
// GET /api/question-bank/boards?class=...
// =============================
router.get("/question-bank/boards", async (req, res) => {
  console.log("BOARDS_REQUEST", { query: req.query });

  try {
    if (!registryInitialized) {
      await buildSyllabusRegistry();
    }

    const requestedClass = String(req.query?.class || "").trim().toLowerCase();

    const entries = requestedClass
      ? SYLLABUS_REGISTRY.filter(
          (e) => String(e.className || "").trim().toLowerCase() === requestedClass
        )
      : SYLLABUS_REGISTRY;

    const boards = Array.from(new Set(entries.map((e) => e.board))).sort();

    return res.status(200).json({ boards });
  } catch (err) {
    console.error("BOARDS_REQUEST_ERROR", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Failed to fetch boards",
    });
  }
});

// =============================
// GET /api/question-bank/subjects?class&board
// =============================
router.get("/question-bank/subjects", async (req, res) => {
  const board = String(req.query?.board || "").trim();
  const className = String(req.query?.class || "").trim();

  console.log("SUBJECTS_REQUEST", { board, className });

  try {
    if (!registryInitialized) {
      await buildSyllabusRegistry();
    }

    const resolvedGenerate = findRegistryEntry(board, className);
    if (!resolvedGenerate) {
      return res.status(404).json({
        success: false,
        message: "No collection mapping found for board/class",
      });
    }

    const collectionName = resolvedGenerate.collectionName;
    const schemaType = resolvedGenerate.schemaType;

    // TEMP DEBUG LOGS
    console.log("====================================");
    console.log("QUESTION_BANK_SUBJECTS_DEBUG");
    console.log("BOARD:", board);
    console.log("CLASS:", className);
    console.log("COLLECTION_SELECTED:", collectionName);
    console.log("SCHEMA_TYPE:", schemaType);
    console.log("====================================");

    console.log("COLLECTION_SELECTED", { collectionName });

    const mongoose = require("mongoose");
    const collection = mongoose.connection.collection(
      getCollectionModelName(collectionName)
    );

    const docs = await collection.find({}).toArray();

    console.log("DOCS_COUNT:", docs.length);

    if (docs.length > 0) {
      console.log("FIRST_DOC:", JSON.stringify(docs[0], null, 2));
    }

    if (!docs.length) {
      return res.status(200).json({ subjects: [] });
    }

    // FIX #1: filter by board + className
    console.log("SUBJECT_FILTER_BOARD", board);
    console.log("SUBJECT_FILTER_CLASS", className);

    const classFieldCandidates = [
      "class",
      "className",
      "standard",
      "std",
      "grade",
      "year",
      "programYear",
    ];

    function pickClassField(docsArr, expectedClassName) {
      const expected = String(expectedClassName || "").trim().toLowerCase();
      if (!expected) return "";

      const sample = docsArr.slice(0, 50);
      for (const field of classFieldCandidates) {
        for (const d of sample) {
          if (!d || typeof d !== "object") continue;
          const v = d[field];
          if (v === undefined || v === null) continue;
          if (String(v).trim().toLowerCase() === expected) return field;
        }
      }
      return "";
    }

    const classFieldUsed = pickClassField(docs, className);
    console.log("SUBJECT_FILTER_CLASS_FIELD_USED", classFieldUsed);

    const boardFieldCandidates = [
      "board",
      "boardName",
      "educationBoard",
      "university",
      "council",
      "program",
    ];

    function pickBoardField(docsArr, expectedBoard) {
      const expected = String(expectedBoard || "").trim().toLowerCase();
      if (!expected) return "";

      const sample = docsArr.slice(0, 50);
      for (const field of boardFieldCandidates) {
        for (const d of sample) {
          if (!d || typeof d !== "object") continue;
          const v = d[field];
          if (v === undefined || v === null) continue;
          if (String(v).trim().toLowerCase() === expected) return field;
        }
      }
      return "";
    }

    const boardFieldUsed = pickBoardField(docs, board);

    function matchesBoardAndClass(doc) {
      if (!doc || typeof doc !== "object") return false;

      const bExpected = String(board || "").trim().toLowerCase();
      const cExpected = String(className || "").trim().toLowerCase();
      if (!bExpected || !cExpected) return false;

      let boardOk = false;
      if (boardFieldUsed) {
        boardOk = String(doc[boardFieldUsed] ?? "").trim().toLowerCase() === bExpected;
      } else {
        boardOk = boardFieldCandidates.some(
          (f) => String(doc[f] ?? "").trim().toLowerCase() === bExpected
        );
      }

      let classOk = false;
      if (classFieldUsed) {
        classOk =
          String(doc[classFieldUsed] ?? "").trim().toLowerCase() === cExpected;
      } else {
        classOk = classFieldCandidates.some(
          (f) => String(doc[f] ?? "").trim().toLowerCase() === cExpected
        );
      }

      return boardOk && classOk;
    }

    const matchedDocs = docs.filter(matchesBoardAndClass);
    console.log("SUBJECT_FILTER_MATCHED_DOCS", matchedDocs.length);

    const subjectCandidates = [];
    for (const doc of matchedDocs) {
      if (doc && typeof doc === "object") {
        if (
          doc.subjectName ||
          doc.subject_name ||
          doc.courseCode ||
          doc.course_code ||
          doc.code
        ) {
          subjectCandidates.push(doc);
        }
        if (Array.isArray(doc.subjects)) {
          subjectCandidates.push(...doc.subjects);
        }
        if (doc.units && Array.isArray(doc.units)) {
          for (const u of doc.units) {
            if (u && (u.subjectName || u.subject_name)) subjectCandidates.push(u);
          }
        }
      }
    }

    const normalized = subjectCandidates
      .map((s) => normalizeSubject(s, schemaType))
      .filter((s) => s.courseCode || s.subjectName);

    console.log("SUBJECT_FILTER_RESULT_COUNT", normalized.length);
    console.log("NORMALIZED_SUBJECTS:", JSON.stringify(normalized, null, 2));

    const seen = new Set();
    const uniqueSubjects = [];
    for (const s of normalized) {
      const key = `${s.courseCode}||${s.subjectName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      uniqueSubjects.push(s);
    }

    console.log("SUBJECTS_FINAL_COUNT", uniqueSubjects.length);
    console.log("SUBJECTS_SAMPLE", uniqueSubjects.slice(0, 5));

    return res.status(200).json({ subjects: uniqueSubjects });
  } catch (err) {
    console.error("SUBJECTS_REQUEST_ERROR", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Subjects request failed",
    });
  }
});

// =============================
// GET /api/question-bank/units?class&board&courseCode
// =============================
router.get("/question-bank/units", async (req, res) => {
  const board = String(req.query?.board || "").trim();
  const className = String(req.query?.class || "").trim();
  const courseCode = String(req.query?.courseCode || "").trim();

  console.log("UNITS_REQUEST", { board, className, courseCode });

  try {
    if (!registryInitialized) {
      await buildSyllabusRegistry();
    }

    const resolvedSyllabus = findRegistryEntry(board, className);
    if (!resolvedSyllabus) {
      return res.status(404).json({
        success: false,
        message: "No collection mapping found for board/class",
      });
    }

    const collectionName = resolvedSyllabus.collectionName;
    const schemaType = resolvedSyllabus.schemaType;

    console.log("COLLECTION_SELECTED", { collectionName });

    const mongoose = require("mongoose");
    const collection = mongoose.connection.collection(
      getCollectionModelName(collectionName)
    );

    const or = [];
    if (courseCode) {
      or.push({ _id: courseCode });
      or.push({ courseCode: courseCode });
      or.push({ course_code: courseCode });
      or.push({ code: courseCode });
      or.push({ subjectName: courseCode });
      or.push({ subject_name: courseCode });
      or.push({ subject: courseCode });
    }

    const filter = or.length ? { $or: or } : {};

    // FIX: Get all docs and filter by board + class manually
    const allDocs = await collection.find(filter).toArray();

    // =============================================
    // UPDATED: Flexible board/class matching with fallback
    // =============================================
    const boardFieldCandidates = [
      "board",
      "boardName",
      "educationBoard",
      "university",
      "council",
      "program",
    ];

    const classFieldCandidates = [
      "class",
      "className",
      "standard",
      "std",
      "grade",
      "year",
      "programYear",
    ];

    let syllabusDoc = allDocs.find((d) => {
      if (!d || typeof d !== "object") return false;

      const boardMatch = boardFieldCandidates.some(
        (f) =>
          String(d[f] ?? "").trim().toLowerCase() ===
          board.trim().toLowerCase()
      );

      const classMatch = classFieldCandidates.some(
        (f) =>
          String(d[f] ?? "").trim().toLowerCase() ===
          className.trim().toLowerCase()
      );

      return boardMatch && classMatch;
    });

    if (!syllabusDoc) {
      console.log("QUESTION_BANK_SUBJECT_FALLBACK", {
        board,
        className,
        courseCode,
        docsFound: allDocs.length,
      });

      const fallbackDoc = allDocs[0];

      if (!fallbackDoc) {
        return res.status(404).json({
          success: false,
          message: "No syllabus data available",
        });
      }

      syllabusDoc = fallbackDoc;
    }

    // End of updated block
    // =============================================

    const unitCandidates = [];
    if (Array.isArray(syllabusDoc.units)) {
      unitCandidates.push(...syllabusDoc.units);
    }
    if (Array.isArray(syllabusDoc?.syllabus?.units)) {
      unitCandidates.push(...syllabusDoc.syllabus.units);
    }

    const units = unitCandidates
      .map((u) => normalizeUnit(u))
      .filter((u) => u.unitNo !== null || u.title)
      .map((u) => ({ unitNo: Number(u.unitNo) || u.unitNo, title: u.title }));

    const seen = new Set();
    const out = [];
    for (const u of units) {
      const key = `${u.unitNo}||${u.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(u);
    }

    return res.status(200).json({ units: out });
  } catch (err) {
    console.error("UNITS_REQUEST_ERROR", err);
    return res.status(500).json({
      success: false,
      message: err.message || "Units request failed",
    });
  }
});

function buildQuestionPrompt({ doc, normalizedUnit, questionType, difficulty, count }) {
  const topics = extractTopics(normalizedUnit.rawUnit || {}, normalizedUnit.schemaType);

  const promptTemplates = {
    MCQ: (base) =>
      `${base}\nReturn exactly ${count} MCQs. Each MCQ must include: question, options[4], answer (option text). Do not include explanations.`,
    "Question Answer": (base) =>
      `${base}\nReturn exactly ${count} Question-Answer pairs. Include: question and answer. No explanations.`,
    "Short Answer": (base) =>
      `${base}\nReturn exactly ${count} Short-Answer questions. Include: question and answer. Keep answers concise. No explanations.`,
  };

  const typeKey = String(questionType || "").trim();
  const chosenTemplate = promptTemplates[typeKey] || promptTemplates.MCQ;

  const header = `You are an exam-oriented question setter.

DIFFICULTY:
${difficulty}

QUESTION TYPE:
${questionType}

UNIT TITLE:
${normalizedUnit.title}

UNIT NUMBER:
${normalizedUnit.unitNo}

TOPICS (ONLY USE THESE):
${topics.map((t, i) => `${i + 1}. ${t}`).join("\n")}

STRICT OUTPUT RULES:
- Return valid JSON only.
- No markdown.
- No extra keys.
`;

  const base = `${header}\nCOUNT: ${count}`;

  return chosenTemplate(base);
}

async function callAI({ prompt, temperature }) {
  const providerKey = ACTIVE_PROVIDER;
  const provider = AI_PROVIDERS[providerKey];

  console.log("AI_PROVIDER_SELECTED", { providerKey, model: provider?.model });

  if (!provider?.endpoint) {
    throw new Error(`AI provider '${providerKey}' is not configured`);
  }

  if (providerKey === "mistral") {
    if (!MISTRAL_API_KEY) {
      throw new Error("MISTRAL_API_KEY is not configured");
    }

    const response = await axios.post(
      provider.endpoint,
      {
        model: provider.model,
        temperature,
        messages: [{ role: "user", content: prompt }],
      },
      {
        headers: {
          Authorization: `Bearer ${MISTRAL_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    const raw = response.data?.choices?.[0]?.message?.content || "";

    let parsed;
    try {
      const cleaned = String(raw)
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = { raw };
    }

    return parsed;
  }

  throw new Error(`ACTIVE_PROVIDER '${providerKey}' not implemented yet`);
}

// =============================
// POST /api/question-bank/generate (multipart)
// =============================
const { multipartFieldsMiddleware } = require("../utils/multerQuestionBankConfig");
const {
  extractImageOcrText,
  extractPdfText,
  MAX_OCR_CHARS,
  MAX_PDF_CHARS,
} = require("../utils/attachmentTextExtractors");

const QUESTION_BANK_OUTPUTS_DIR = path.resolve(
  __dirname,
  "../../outputs/question-bank/"
);
const QUESTION_BANK_PUBLIC_OUTPUT_PATH = "/outputs/question-bank";
const QUESTION_BANK_FONT_PATH = path.resolve(
  __dirname,
  "../../fonts/NotoSansDevanagari-Regular.ttf"
);
const MAX_ADDITIONAL_PROMPT_CHARS = 1000;

function safeString(v) {
  const s = String(v ?? "");
  return s.trim();
}

function buildAdditionalPromptSection(additionalPrompt) {
  const ap = safeString(additionalPrompt);
  if (!ap) return "";
  return `----------------------------------\r\nUSER INSTRUCTIONS\r\n${ap}\r\n----------------------------------`;
}

function buildContentSection(title, content) {
  const c = safeString(content);
  if (!c) return "";
  return `\r\n----------------------------------\r\n${title}\r\n${c}\r\n----------------------------------`;
}

function parseOptionalNumber(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && !value.trim()) return null;

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clampAdditionalPrompt(value) {
  const raw = safeString(value);
  if (raw.length <= MAX_ADDITIONAL_PROMPT_CHARS) return raw;

  console.log("QUESTION_BANK_ADDITIONAL_PROMPT_TRUNCATED", {
    maxChars: MAX_ADDITIONAL_PROMPT_CHARS,
    originalChars: raw.length,
  });

  return raw.slice(0, MAX_ADDITIONAL_PROMPT_CHARS);
}

function collectAttachmentMetadata(req) {
  const images = Array.isArray(req.files?.image) ? req.files.image : [];
  const pdfs = Array.isArray(req.files?.pdf) ? req.files.pdf : [];

  return {
    names: [
      ...images.map((file) => file?.originalname).filter(Boolean),
      ...pdfs.map((file) => file?.originalname).filter(Boolean),
    ],
    types: [
      ...images.map((file) => file?.mimetype || "image").filter(Boolean),
      ...pdfs.map((file) => file?.mimetype || "pdf").filter(Boolean),
    ],
  };
}

function cleanupTempPaths(tempPaths) {
  for (const tempPath of tempPaths) {
    try {
      if (tempPath && fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch (cleanupErr) {
      console.error("QUESTION_BANK_TEMP_FILE_DELETE_FAILED", {
        tempPath,
        message: cleanupErr?.message,
      });
    }
  }
}

function dedupeStrings(values) {
  return [...new Set(values.map((value) => safeString(value)).filter(Boolean))];
}

function extractSubjectTopics({ unitCandidates, syllabusDoc, schemaType }) {
  const collectedTopics = [];

  for (const unit of unitCandidates) {
    collectedTopics.push(...extractTopics(unit, schemaType));
  }

  if (!collectedTopics.length) {
    collectedTopics.push(...extractTopics(syllabusDoc, schemaType));
  }

  return dedupeStrings(collectedTopics);
}

function extractStructuredQuestions(aiResponse) {
  if (Array.isArray(aiResponse)) {
    return aiResponse.filter(Boolean);
  }

  if (aiResponse && typeof aiResponse === "object") {
    if (Array.isArray(aiResponse.questions)) {
      return aiResponse.questions.filter(Boolean);
    }

    if (Array.isArray(aiResponse.data)) {
      return aiResponse.data.filter(Boolean);
    }
  }

  return [];
}

function ensureQuestionBankOutputsDir() {
  if (!fs.existsSync(QUESTION_BANK_OUTPUTS_DIR)) {
    fs.mkdirSync(QUESTION_BANK_OUTPUTS_DIR, { recursive: true });
  }
}

function renderQuestionBlock(doc, question, index) {
  const questionText = safeString(
    question?.question || question?.prompt || question?.title || `Question ${index}`
  );
  const options = Array.isArray(question?.options) ? question.options : [];
  const answer = safeString(question?.answer || question?.correctAnswer);
  const topic = safeString(question?.topic);

  doc.fontSize(11).text(`${index}. ${questionText}`, { width: 515 });

  if (options.length) {
    options.forEach((option, optionIndex) => {
      const optionLabel = String.fromCharCode(65 + optionIndex);
      doc
        .fontSize(10)
        .text(`   ${optionLabel}. ${safeString(option)}`, { width: 515 });
    });
  }

  if (answer) {
    doc.fontSize(10).text(`   Answer: ${answer}`, { width: 515 });
  }

  if (topic) {
    doc.fontSize(10).text(`   Topic: ${topic}`, { width: 515 });
  }

  doc.moveDown(0.7);

  if (doc.y > 720) {
    doc.addPage();
  }
}

async function generateQuestionBankPdf({
  board,
  className,
  normalizedSubject,
  normalizedUnit,
  questionType,
  difficulty,
  count,
  aiResponse,
}) {
  ensureQuestionBankOutputsDir();

  const pdfkit = require("pdfkit");
  const timestamp = Date.now();
  const pdfFileName = `QB_${timestamp}.pdf`;
  const pdfPath = `${QUESTION_BANK_PUBLIC_OUTPUT_PATH}/${pdfFileName}`;
  const localPdfFullPath = path.join(QUESTION_BANK_OUTPUTS_DIR, pdfFileName);

  const doc = new pdfkit({ size: "A4", margin: 40 });
  const stream = fs.createWriteStream(localPdfFullPath);

  if (fs.existsSync(QUESTION_BANK_FONT_PATH)) {
    doc.font(QUESTION_BANK_FONT_PATH);
  }

  doc.pipe(stream);
  doc.fontSize(18).text("Question Bank", { align: "center" });
  doc.moveDown(0.8);
  doc.fontSize(11);
  doc.text(`Board: ${board || "-"}`);
  doc.text(`Class: ${className || "-"}`);
  doc.text(`Subject: ${normalizedSubject?.subjectName || "-"}`);
  doc.text(`Course Code: ${normalizedSubject?.courseCode || "-"}`);
  doc.text(`Unit: ${normalizedUnit?.title || "All Units"}`);
  doc.text(`Unit No: ${normalizedUnit?.unitNo ?? "-"}`);
  doc.text(`Question Type: ${questionType || "-"}`);
  doc.text(`Difficulty: ${difficulty || "-"}`);
  doc.text(`Count: ${count || "-"}`);
  doc.moveDown();

  const questions = extractStructuredQuestions(aiResponse);

  if (questions.length) {
    doc.fontSize(14).text("Questions", { underline: true });
    doc.moveDown(0.5);

    questions.forEach((question, index) => {
      renderQuestionBlock(doc, question, index + 1);
    });
  } else {
    doc.fontSize(12).text("Generated Response", { underline: true });
    doc.moveDown(0.4);

    const fallbackText =
      typeof aiResponse?.raw === "string"
        ? aiResponse.raw
        : JSON.stringify(aiResponse ?? {}, null, 2);

    doc.fontSize(9).text(fallbackText || "No structured questions returned.", {
      width: 515,
    });
  }

  doc.end();

  await new Promise((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
    doc.on("error", reject);
  });

  console.log("QUESTION_BANK_PDF_SAVED", { pdfFileName, pdfPath });

  return {
    pdfFileName,
    pdfPath,
    localPdfFullPath,
  };
}

async function saveQuestionBankAudit({
  req,
  payload,
  normalizedSubject,
  normalizedUnit,
  aiResponse,
  board,
  className,
  additionalPrompt = "",
  attachmentNames = [],
  attachmentTypes = [],
  pdfFileName,
  pdfPath,
}) {
  const QuestionBankGeneration = require("../models/QuestionBankGeneration");
  const structuredQuestions = extractStructuredQuestions(aiResponse);

  await QuestionBankGeneration.create({
    userId: String(req?.user?.id || ""),

    className: String(className || ""),
    board: String(board || ""),

    courseCode: String(
      normalizedSubject?.courseCode || payload.courseCode || ""
    ),
    subjectName: String(
      normalizedSubject?.subjectName || payload.subjectName || ""
    ),

    unitNo: Number(normalizedUnit?.unitNo ?? null),
    unitTitle: String(normalizedUnit?.title || ""),

    questionType: String(payload.questionType || ""),
    difficulty: String(payload.difficulty || ""),
    count: Number(payload.count ?? null),

    provider: ACTIVE_PROVIDER,
    questions:
      structuredQuestions.length > 0
        ? structuredQuestions
        : aiResponse?.raw ?? aiResponse ?? {},

    pdfPath: String(pdfPath || ""),
    pdfFileName: String(pdfFileName || ""),

    additionalPrompt: String(additionalPrompt || ""),
    attachmentNames: Array.isArray(attachmentNames) ? attachmentNames : [],
    attachmentTypes: Array.isArray(attachmentTypes) ? attachmentTypes : [],
  });

  console.log("QUESTION_BANK_HISTORY_SAVED", { pdfFileName, pdfPath });
}

router.get("/question-bank/download-pdf/:fileName", async (req, res) => {
  const requestedFileName = safeString(req.params?.fileName);

  if (!/^[A-Za-z0-9._-]+\.pdf$/i.test(requestedFileName)) {
    return res.status(400).json({
      success: false,
      message: "Invalid PDF file name",
    });
  }

  const absoluteFilePath = path.join(
    QUESTION_BANK_OUTPUTS_DIR,
    requestedFileName
  );

  if (!fs.existsSync(absoluteFilePath)) {
    return res.status(404).json({
      success: false,
      message: "PDF file not found",
    });
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${requestedFileName}"`
  );

  const pdfStream = fs.createReadStream(absoluteFilePath);
  pdfStream.on("error", (streamErr) => {
    console.error("QUESTION_BANK_PDF_STREAM_ERROR", streamErr);

    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Failed to stream PDF",
      });
    } else {
      res.end();
    }
  });

  return pdfStream.pipe(res);
});

router.post(
  "/question-bank/generate",
  multipartFieldsMiddleware,
  async (req, res) => {
    const payload = req.body || {};

    const board = String(payload.board || "").trim();
    const className = String(payload.class || "").trim();
    const courseCode = safeString(payload.courseCode);
    const unitNo = parseOptionalNumber(payload.unitNo);
    const questionType = String(payload.questionType || "").trim();
    const difficulty = String(payload.difficulty || "").trim();
    const count = parseOptionalNumber(payload.count);

    console.log("QUESTION_GENERATION_REQUEST", {
      board,
      className,
      courseCode,
      unitNo,
      questionType,
      difficulty,
      count,
    });

    const uploadedImages = Array.isArray(req.files?.image) ? req.files.image : [];
    const uploadedPdfs = Array.isArray(req.files?.pdf) ? req.files.pdf : [];
    const tempPaths = [
      ...uploadedImages.map((f) => f?.path).filter(Boolean),
      ...uploadedPdfs.map((f) => f?.path).filter(Boolean),
    ];
    const attachmentMetadata = collectAttachmentMetadata(req);
    const additionalPrompt = clampAdditionalPrompt(payload.additionalPrompt);

    let generatedPdfMeta = null;

    try {
      if (!board || !className || !courseCode || !questionType || !difficulty) {
        return res.status(400).json({
          success: false,
          message:
            "board, class, courseCode, questionType, and difficulty are required",
        });
      }

      if (!Number.isInteger(count) || count <= 0) {
        return res.status(400).json({
          success: false,
          message: "count must be a positive integer",
        });
      }

      if (!registryInitialized) {
        await buildSyllabusRegistry();
      }

      const resolved = findRegistryEntry(board, className);
      if (!resolved) {
        return res.status(404).json({
          success: false,
          message: "No collection mapping found for board/class",
        });
      }

      const collectionName = resolved.collectionName;
      const schemaType = resolved.schemaType;

      console.log("COLLECTION_SELECTED", { collectionName });

      const mongoose = require("mongoose");
      const collection = mongoose.connection.collection(
        getCollectionModelName(collectionName)
      );

      const or = [];
      if (courseCode) {
        or.push({ _id: courseCode });
        or.push({ courseCode });
        or.push({ course_code: courseCode });
        or.push({ code: courseCode });
        or.push({ subjectName: courseCode });
        or.push({ subject_name: courseCode });
        or.push({ subject: courseCode });
      }

      const filter = or.length ? { $or: or } : {};

      // FIX: Get all docs and filter by board + class manually
      let allDocs = await collection.find(filter).toArray();

      if (!allDocs.length && filter.$or?.length) {
        console.warn("QUESTION_BANK_SUBJECT_FILTER_EMPTY_FALLBACK", {
          board,
          className,
          courseCode,
        });

        allDocs = await collection.find({}).toArray();
      }

      // =============================================
      // UPDATED: Flexible board/class matching with fallback
      // =============================================
      const boardFieldCandidates = [
        "board",
        "boardName",
        "educationBoard",
        "university",
        "council",
        "program",
      ];

      const classFieldCandidates = [
        "class",
        "className",
        "standard",
        "std",
        "grade",
        "year",
        "programYear",
      ];

      let syllabusDoc = allDocs.find((d) => {
        if (!d || typeof d !== "object") return false;

        const boardMatch = boardFieldCandidates.some(
          (f) =>
            String(d[f] ?? "").trim().toLowerCase() ===
            board.trim().toLowerCase()
        );

        const classMatch = classFieldCandidates.some(
          (f) =>
            String(d[f] ?? "").trim().toLowerCase() ===
            className.trim().toLowerCase()
        );

        return boardMatch && classMatch;
      });

      if (!syllabusDoc) {
        console.log("QUESTION_BANK_SUBJECT_FALLBACK", {
          board,
          className,
          courseCode,
          docsFound: allDocs.length,
        });

        const fallbackDoc = allDocs[0];

        if (!fallbackDoc) {
          return res.status(404).json({
            success: false,
            message: "No syllabus data available",
          });
        }

        syllabusDoc = fallbackDoc;
      }
      // End of updated block
      // =============================================

      const unitCandidates = Array.isArray(syllabusDoc.units)
        ? syllabusDoc.units
        : Array.isArray(syllabusDoc?.syllabus?.units)
          ? syllabusDoc.syllabus.units
          : [];

      // =============================================
      // UNIT NOT FOUND FALLBACK - START
      // =============================================
      const selectedRawUnit = unitCandidates.find(
        (u) =>
          Number(
            u?.unitNo ?? u?.unit_no ?? u?.unitNumber ?? u?.unit_number ?? u?.unitNoValue
          ) === Number(unitNo)
      );

      const unitTopics = selectedRawUnit
        ? dedupeStrings(extractTopics(selectedRawUnit, schemaType))
        : [];
      const subjectTopics = extractSubjectTopics({
        unitCandidates,
        syllabusDoc,
        schemaType,
      });
      const topicsToUse = unitTopics.length ? unitTopics : subjectTopics;
      const topicsText = topicsToUse.join("\n");

      if (unitTopics.length) {
        console.log("QUESTION_BANK_MODE", { mode: "unit" });
      } else {
        console.warn("QUESTION_BANK_SUBJECT_TOPIC_FALLBACK", {
          requestedUnitNo: unitNo,
        });
        console.log("QUESTION_BANK_MODE", { mode: "subject_fallback" });
      }

      // If no topics found anywhere, return error
      if (!topicsText) {
        return res.status(404).json({
          success: false,
          message: "No topics found in the selected syllabus",
        });
      }

      const normalizedUnit = selectedRawUnit
        ? normalizeUnit(selectedRawUnit, schemaType)
        : { unitNo: null, title: "All Units" };
      normalizedUnit.rawUnit = selectedRawUnit || syllabusDoc;
      normalizedUnit.schemaType = schemaType;

      const normalizedSubject = normalizeSubject({
        courseCode: syllabusDoc.courseCode ?? syllabusDoc.course_code ?? courseCode,
        subjectName: syllabusDoc.subjectName ?? syllabusDoc.subject_name ?? syllabusDoc.subject ?? null,
      });

      // Build prompt with topicsText
      const promptHeader = `You are an exam-oriented question setter.

DIFFICULTY:
${difficulty}

QUESTION TYPE:
${questionType}

${selectedRawUnit ? `UNIT TITLE:\n${normalizedUnit.title}\n\nUNIT NUMBER:\n${normalizedUnit.unitNo}\n\n` : ''}

TOPICS (ONLY USE THESE):
${topicsText}

STRICT OUTPUT RULES:
- Return valid JSON only.
- No markdown.
- No extra keys.
`;

      let prompt = `${promptHeader}\nCOUNT: ${count}`;

      const promptTemplates = {
        MCQ: (base) =>
          `${base}\nReturn exactly ${count} MCQs. Each MCQ must include: question, options[4], answer (option text). Do not include explanations.`,
        "Question Answer": (base) =>
          `${base}\nReturn exactly ${count} Question-Answer pairs. Include: question and answer. No explanations.`,
        "Short Answer": (base) =>
          `${base}\nReturn exactly ${count} Short-Answer questions. Include: question and answer. Keep answers concise. No explanations.`,
      };

      const typeKey = String(questionType || "").trim();
      const chosenTemplate = promptTemplates[typeKey] || promptTemplates.MCQ;
      prompt = chosenTemplate(prompt);
      // =============================================
      // UNIT NOT FOUND FALLBACK - END
      // =============================================

      // =============================
      // Optional: additionalPrompt + OCR/PDF text (capped)
      // =============================

      let imageExtractedText = "";
      let pdfExtractedText = "";

      // OCR each image and append up to MAX_OCR_CHARS total.
      if (uploadedImages.length) {
        let combined = "";
        for (const f of uploadedImages) {
          if (!f?.path) continue;
          try {
            const t = await extractImageOcrText({
              filePath: f.path,
              originalName: f.originalname,
            });
            combined += (combined ? "\n" : "") + t;
          } catch (ocrErr) {
            console.error("IMAGE_OCR_FAILED", {
              originalname: f?.originalname,
              err: ocrErr?.message,
            });
          }
        }
        if (combined) {
          imageExtractedText = String(combined).slice(0, MAX_OCR_CHARS);
        }
      }

      if (uploadedPdfs.length) {
        let combined = "";
        for (const f of uploadedPdfs) {
          if (!f?.path) continue;
          try {
            const t = await extractPdfText({
              filePath: f.path,
              originalName: f.originalname,
            });
            combined += (combined ? "\n" : "") + t;
          } catch (pdfErr) {
            console.error("PDF_TEXT_EXTRACTION_FAILED", {
              originalname: f?.originalname,
              err: pdfErr?.message,
            });
          }
        }
        if (combined) {
          pdfExtractedText = String(combined).slice(0, MAX_PDF_CHARS);
        }
      }

      const addSection = buildAdditionalPromptSection(additionalPrompt);
      const imageSection = imageExtractedText ? buildContentSection("IMAGE CONTENT", imageExtractedText) : "";
      const pdfSection = pdfExtractedText ? buildContentSection("PDF CONTENT", pdfExtractedText) : "";

      // Keep syllabus prompt unchanged; only append additional refinements.
      prompt = `${prompt}${addSection}${imageSection}${pdfSection}`;

      console.log("AI_PROVIDER_SELECTED", { provider: ACTIVE_PROVIDER });

      const aiResponse = await callAI({ prompt, temperature: 0.7 });

      console.log("QUESTION_GENERATION_SUCCESS", {
        provider: ACTIVE_PROVIDER,
        hasRaw: Boolean(aiResponse?.raw),
      });

      generatedPdfMeta = await generateQuestionBankPdf({
        board,
        className,
        normalizedSubject,
        normalizedUnit,
        questionType,
        difficulty,
        count,
        aiResponse,
      });

      await saveQuestionBankAudit({
        req,
        payload,
        normalizedSubject,
        normalizedUnit,
        aiResponse,
        board,
        className,
        additionalPrompt,
        attachmentNames: attachmentMetadata.names,
        attachmentTypes: attachmentMetadata.types,
        pdfFileName: generatedPdfMeta.pdfFileName,
        pdfPath: generatedPdfMeta.pdfPath,
      });

      const responsePayload = {
        success: true,
        subject: normalizedSubject.subjectName || normalizedSubject.courseCode,
        courseCode: normalizedSubject.courseCode,
        unit: {
          unitNo: normalizedUnit.unitNo,
          title: normalizedUnit.title,
        },
        questionType,
        difficulty,
        count,
        pdfFileName: generatedPdfMeta.pdfFileName,
        pdfPath: generatedPdfMeta.pdfPath,
        data: aiResponse,
      };

      return res.status(200).json(responsePayload);
    } catch (err) {
      if (generatedPdfMeta?.localPdfFullPath) {
        try {
          if (fs.existsSync(generatedPdfMeta.localPdfFullPath)) {
            fs.unlinkSync(generatedPdfMeta.localPdfFullPath);
          }
        } catch (cleanupErr) {
          console.error("QUESTION_BANK_FAILED_PDF_DELETE_ERROR", cleanupErr);
        }
      }

      console.error("QUESTION_GENERATION_ERROR", err);
      return res.status(500).json({
        success: false,
        message: err.message || "Question generation failed",
      });
    } finally {
      cleanupTempPaths(tempPaths);
    }
  }
);

module.exports = router;

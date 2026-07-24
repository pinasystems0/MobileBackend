const { loadIndexJson } = require("./jsonLoader");
const { loadChapterJsonFromFile, parseChapterJson } = require("./jsonParser");

const { detectIntent } = require("./intentDetector");
const { extractEntities } = require("./entityExtractor");
const searchService = require("./searchService");
const { formatTopicResponse } = require("./responseFormatter");
const { selectChapterFromIndex } = require("./indexBasedChapterSelector");

const { ContextRetriever } = require("./ContextRetriever");
const { PromptBuilder } = require("./PromptBuilder");
const { LLMService } = require("./LLMService");




function safeToString(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  return String(v);
}

function buildEducationalRejection() {
  return {
    success: false,
    matchedTopic: null,
    matchedChapter: null,
    response: {
      message: 'I\'m designed to answer educational questions related to your selected syllabus.',
    },
    reason: 'NON_EDUCATIONAL',
    matchedSource: null,
    studentId: null,
    matchScore: 0,
    confidence: 0,
    matchedIndexTopic: null,
    indexMatchScore: 0,
  };
}

function buildSyllabusRejection({ studentId, confidence, score, matchedIndexTopicKey }) {
  return {
    success: false,
    matchedTopic: null,
    matchedChapter: null,
    response: {
      message: 'This topic is not available in the selected chapter.',
    },
    reason: 'TOPIC_NOT_IN_SELECTED_CHAPTER',
    matchedSource: null,
    studentId: studentId ?? null,
    matchScore: 0,
    confidence: confidence ?? 0,
    matchedIndexTopic: matchedIndexTopicKey ?? null,
    indexMatchScore: score ?? 0,
  };
}

function buildRetrievalFailure({ studentId, chapterFilename, matchedIndexTopicKey, confidence, score }) {
  const missingResponse = {
    topicName: null,
    definition: null,
    studyMaterial: [],
    importantPoints: [],
    workedExamples: [],
    revisionNotes: [],
    relatedTopics: [],
  };

  return {
    success: false,
    matchedTopic: null,
    response: missingResponse,
    matchedChapter: chapterFilename,
    matchedSource: chapterFilename,
    reason: 'TOPIC_NOT_FOUND',
    matchedIndexTopic: matchedIndexTopicKey ?? null,
    studentId: studentId ?? null,
    matchScore: 0,
    confidence: confidence ?? 0,
    indexMatchScore: score,
  };
}

// ------------------------------
// Layered deterministic educational filter
// ------------------------------

const CATEGORY_KEYWORDS = {
  entertainment: [
    // core intents
    "joke",
    "funny",
    "laugh",
    "sing",
    "song",
    "lyrics",
    "rap",
    "poem",
    "story",
    // media
    "movie",
    "anime",
    "netflix",
    // sports/celebs/music (treated as entertainment)
    "cricket",
    "football",
    "ipl",
    "virat kohli",
    "dhoni",
    "celebrity",
    "actor",
    "actress",
    "music",
    "youtube",
    "memes",
    "games",
    "play music",
    "play songs",
  ],

  generalKnowledge: [
    // example phrases
    "capital of india",
    "capital",
    "president",
    "prime minister",
    "history",
    "geography",
    "currency",
    "weather",
    "news",
    "stock market",
    "bitcoin",
    "politics",
    "politician",
    "capital city",
    "capital of",
    "who won yesterday",
    "who won",
  ],

  programming: [
    "write code",
    "generate code",
    "code",
    "program",
    "python",
    "java",
    "c++",
    "javascript",
    "react",
    "flutter",
    "nodejs",
    "node",
    "html",
    "css",
    "sql",
    "mongodb",
    "api",
    "debug",
    "leetcode",
    "write python",
    "write java",
    "generate python",
    "generate java",
    "write javascript",
    "generate javascript",
  ],

  personalConversation: [
    "who are you",
    "your name",
    "what are you",
    "how are you",
    "good morning",
    "good night",
    "thank you",
    "bye",
    "hello",
    "hi",
    "marry me",
    "love me",
    "love you",
    "girlfriend",
    "boyfriend",
  ],

  harmfulOrNonsense: [
    // This category is used mostly by spam detection rules,
    // kept for extensibility.
    "gibberish",
    "random keyboard spam",
  ],

  educationalMathematics: [
    // core math/education triggers
    "what is",
    "define",
    "meaning of",
    "difference",
    "compare",
    "examples",
    "example",
    "formula",
    "properties",
    "applications",
    "revision",
    "summary",
    "prove",
    "proof",
    "derive",
    "theorem",
    "exercise",
    "mcq",
    "solve",
    "find",
    "evaluate",
    "graph",
    "relation",
    "function",
    "domain",
    "codomain",
    "range",
    "inverse",
    "composite",
    "one-one",
    "many-one",
    "onto",
    "into",
    "bijection",
    "equivalence relation",
    "cartesian product",
    "ordered pair",
    "set",
    "mapping",
    // allow common short math task starters
    "theorem",
    "proof",
    "property",
  ],
};

function normalizeForFilter(input) {
  const raw = safeToString(input);

  // 1) lowercase
  let q = raw.toLowerCase();

  // 2) whitespace normalize
  q = q.replace(/\s+/g, " ").trim();

  // 3) punctuation removal (keep + and - for c++ and one-one)
  // Replace any non alphanumeric (except + -) with space.
  q = q.replace(/[^a-z0-9+\-\s]/g, " ");

  // 4) normalize common variants
  // plural/singular (very small stemming)
  q = q.replace(/\b(solutions|solution|examples|example|properties|property)\b/g, (m) => m);

  // join multi-word common phrases through spacing is handled by keyword normalization
  q = q.replace(/\bprograms\b/g, "program");
  q = q.replace(/\bprogramming\b/g, "program");
  q = q.replace(/\bjokes\b/g, "joke");
  q = q.replace(/\bsongs\b/g, "song");
  q = q.replace(/\blyrics\b/g, "lyrics");

  // c++ sometimes becomes c
  q = q.replace(/\bc\+\+\b/g, "c++");

  return q;
}

function buildRegexFromKeyword(keyword) {
  // keyword may contain spaces (phrases). We search as word/phrase with flexible whitespace.
  const escaped = keyword
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");

  // Use word boundaries loosely for alphanum-start/end keywords.
  // For phrases, boundary at start/end still helps.
  return new RegExp(`\\b${escaped}\\b`, "i");
}

function isSpamLike(question) {
  const raw = safeToString(question);
  const q = raw.trim();
  if (!q) return true;

  // extremely short meaningful check
  if (q.length < 3) return true;

  // punctuation-only
  if (/^[\p{P}\p{S}]+$/u.test(q)) return true;

  // emojis only (remove spaces; test if remaining are mostly non-ascii symbols)
  const noSpaces = q.replace(/\s+/g, "");
  if (/[\u{1F300}-\u{1FAFF}]/u.test(noSpaces) && !/[a-zA-Z0-9]/.test(noSpaces)) return true;

  // repeated characters (keyboard hold)
  if (/(.)\1\1\1,?/.test(q) && q.length >= 4) return true;

  // keyboard smashing: no vowels and many unique consonants/symbols
  const lettersOnly = q.replace(/[^a-zA-Z]/g, "");
  if (lettersOnly.length >= 4) {
    const lower = lettersOnly.toLowerCase();
    const vowels = (lower.match(/[aeiou]/g) || []).length;
    const uniqueCount = new Set(lower.split("")).size;
    const consonantLen = lower.length - vowels;
    if (vowels === 0 && consonantLen >= 4 && uniqueCount >= 4) return true;
  }

  // numeric random
  if (/^\d{6,}$/.test(q)) return true;

  return false;
}

function matchesAnyCategory(normalizedQuestion, categoryKeywords) {
  const keywords = Array.isArray(categoryKeywords) ? categoryKeywords : [];
  for (const kw of keywords) {
    const k = safeToString(kw).toLowerCase().trim();
    if (!k) continue;
    const re = buildRegexFromKeyword(k);
    if (re.test(normalizedQuestion)) return true;
  }
  return false;
}

function educationalFilterDeterministic(question) {
  const normalized = normalizeForFilter(question);
  if (!normalized) return { allowed: false };

  // 1) Input validation + spam detection
  if (typeof question !== 'string' || !question.trim()) {
    return { allowed: false };
  }

  if (isSpamLike(question)) {
    return { allowed: false };
  }

  // 2) Entertainment
  if (matchesAnyCategory(normalized, CATEGORY_KEYWORDS.entertainment)) {
    return { allowed: false };
  }

  // 3) Personal conversation
  if (matchesAnyCategory(normalized, CATEGORY_KEYWORDS.personalConversation)) {
    return { allowed: false };
  }

  // 4) Programming
  if (matchesAnyCategory(normalized, CATEGORY_KEYWORDS.programming)) {
    return { allowed: false };
  }

  // 5) General knowledge
  if (matchesAnyCategory(normalized, CATEGORY_KEYWORDS.generalKnowledge)) {
    return { allowed: false };
  }

  // 6) Harmful/Nonsense extra fallback (kept minimal because spam gate already covers most)
  if (matchesAnyCategory(normalized, CATEGORY_KEYWORDS.harmfulOrNonsense)) {
    return { allowed: false };
  }

  // 7) Allow ONLY educational mathematics questions (category match required)

  //    Additionally block anything that is clearly personal/general/programming/music by patterns
  //    already handled above.
  if (matchesAnyCategory(normalized, CATEGORY_KEYWORDS.educationalMathematics)) {
    return { allowed: true };
  }

  return { allowed: false };
}

function isEducationalByDeterministicRules(question) {
  return educationalFilterDeterministic(question).allowed;
}


function validateQuestionInput({ question }) {
  const qStr = safeToString(question);
  if (question == null) {
    return {
      ok: false,
      error: 'question is required',
      status: 400,
    };
  }
  if (typeof question !== 'string') {
    // Keep consistent with controller expectations
    return {
      ok: false,
      error: 'question is required',
      status: 400,
    };
  }
  if (!qStr.trim()) {
    return {
      ok: false,
      error: 'question is required',
      status: 400,
    };
  }
  const MAX_LEN = 2000;
  if (qStr.length > MAX_LEN) {
    return {
      ok: false,
      error: `question is too long (max ${MAX_LEN} characters)`,
      status: 400,
    };
  }
  return { ok: true };
}

async function chatbotService({ studentId, question, profile }) {
  try {

  const validation = validateQuestionInput({ question });

  console.log("STEP 1 - Validation passed");


  if (!validation.ok) {
    return {
      success: false,
      matchedTopic: null,
      matchedChapter: null,
      response: { message: validation.error },
      reason: 'INVALID_QUESTION',
      matchedSource: null,
      studentId: studentId ?? null,
      matchScore: 0,
      confidence: 0,
      matchedIndexTopic: null,
      indexMatchScore: 0,
    };
  }

  const educationalOk = isEducationalByDeterministicRules(question);
  console.log("STEP 2 - Educational filter passed");
  if (!educationalOk) {
    const r = buildEducationalRejection();
    r.studentId = studentId ?? null;
    return r;
  }


  const intentResult = detectIntent(question);
  const entityResult = extractEntities(question);

  console.log("STEP 3 - Intent:", intentResult);
  console.log("STEP 4 - Entities:", entityResult);


  // Educational validation order:

  // 1) If detectIntent() returns intent != 'unknown' => educational
  // 2) Else, if extractEntities() returns one or more entities => educational
  // 3) Else => NON_EDUCATIONAL
  const extractedEntities = Array.isArray(entityResult.entities) ? entityResult.entities : [];
  const isEducational = intentResult.intent !== 'unknown' || extractedEntities.length > 0;

  if (!isEducational) {
    const r = buildEducationalRejection();
    r.studentId = studentId ?? null;
    return r;
  }


  const indexJson = await loadIndexJson({
    board: profile.board,
    class: String(profile.class ?? ""),
    subject: profile.subject,
  });

  // Determine matching chapter from index ONLY
  const selection = await selectChapterFromIndex({
    studentQuestion: question,
    indexJson,
  });

  const { chapterFilename, confidence, score, matchedIndexTopicKey } = selection || {};
  console.log("STEP 5 - Chapter:", chapterFilename);

  // Syllabus gate: if no chapter found for the question, refuse as out-of-selected-chapter

  if (!chapterFilename) {
    return buildSyllabusRejection({ studentId, confidence, score, matchedIndexTopicKey });
  }

  // Stage: Phase 2 (Stage 1) LLM pipeline

  const context = await ContextRetriever({


    profile,
    chapterFilename,
    question,
    intent: intentResult.intent,
    entities: entityResult.entities,
  });

  console.log("STEP 6 - Context:", context);

  const prompt = PromptBuilder({
    studentProfile: profile,

    chapter: { chapterFilename },
    retrievedObjects: context.retrieved,
    userQuestion: question,
  });

  console.log("STEP 7 - Prompt:", prompt);

  const llmAnswer = await LLMService({ prompt });
  console.log("STEP 8 - LLM Answer:", llmAnswer);

  // Keep Flutter-compatible response shape.

  // We intentionally do NOT remove curriculum/answer sources yet; LLM is syllabus-only by prompt.
  const formatted = formatTopicResponse({

    topicName: null,
    definition: llmAnswer,
    studyMaterial: [],
    importantPoints: [],
    workedExamples: [],
    revisionNotes: [],
    relatedTopics: [],
  });
  console.log("STEP 9 - Formatted:", formatted);

  console.log("STEP 10 - Returning response");

  // Create a plain-text response so the client can show “words” directly.



  // Keep the existing structured response for backward compatibility.
  const pickText = () => {
    if (formatted?.definition) return String(formatted.definition);

    const firstNonEmptyArrayItem = (arr) => {
      if (!Array.isArray(arr) || arr.length === 0) return null;
      const first = arr.find((x) => x != null && String(x).trim().length > 0);
      return first == null ? null : String(first);
    };

    return (
      firstNonEmptyArrayItem(formatted?.studyMaterial) ||
      firstNonEmptyArrayItem(formatted?.importantPoints) ||
      firstNonEmptyArrayItem(formatted?.workedExamples) ||
      firstNonEmptyArrayItem(formatted?.revisionNotes) ||
      firstNonEmptyArrayItem(formatted?.relatedTopics) ||
      null
    );
  };

  const toTextFromArrays = () => {
    const parts = [];
    const addArr = (label, arr) => {
      if (!Array.isArray(arr) || arr.length === 0) return;
      const lines = arr
        .map((x) => (x == null ? '' : String(x).trim()))
        .filter(Boolean);
      if (!lines.length) return;
      parts.push(`${label}:`);
      parts.push(lines.join('\n'));
    };

    if (formatted?.definition) parts.push(String(formatted.definition));
    addArr('Important Points', formatted?.importantPoints);
    addArr('Study Material', formatted?.studyMaterial);
    addArr('Worked Examples', formatted?.workedExamples);
    addArr('Revision Notes', formatted?.revisionNotes);
    addArr('Related Topics', formatted?.relatedTopics);

    const joined = parts.join('\n\n').trim();
    return joined || '';
  };

  const plainText = pickText() ?? toTextFromArrays();

  const result = {
    success: true,
    matchedTopic: formatted?.topicName ?? null,

    // NEW: plain text for direct UI rendering
    text: plainText || '',

    response: {
      message: typeof llmAnswer === 'string' ? llmAnswer : 'This information is not available in the current syllabus.',
      topicName: formatted.topicName,


      definition: formatted.definition,
      studyMaterial: formatted.studyMaterial,
      importantPoints: formatted.importantPoints,
      workedExamples: formatted.workedExamples,
      revisionNotes: formatted.revisionNotes,
      relatedTopics: formatted.relatedTopics,
    },

    matchedChapter: chapterFilename,
    matchedSource: chapterFilename,
    studentId: studentId ?? null,
    matchScore: 0,
    confidence: confidence ?? 0,
    matchedIndexTopic: matchedIndexTopicKey ?? null,
    indexMatchScore: score,
  };

  console.log("STEP 10 - Returning response");
  return result;
  } catch (error) {
    console.error("CHATBOT ERROR");
    console.error(error);
    console.error(error?.stack);
    return {
      success: false,
      matchedTopic: null,
      text: null,
      response: { message: "Chatbot service is unavailable" },
      error: error?.message ?? 'Unknown error',
      stack: error?.stack ?? null,

      matchedChapter: null,

      matchedSource: null,
      studentId: studentId ?? null,
      confidence: 0,
      matchedIndexTopic: null,
      indexMatchScore: 0,
    };
  }
}



module.exports = {
  chatbotService,
};




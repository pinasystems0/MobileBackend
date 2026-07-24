/**
 * Intent Detector (Rule-Based)
 * --------------------------------
 * Purpose: Determine the student's intent from the question text.
 *
 * Constraints:
 * - No database access
 * - No chapter JSON loading
 * - No topic search
 * - Only rule-based keyword matching + regular expressions
 *
 * Output contract:
 * {
 *   intent: string,
 *   confidence: number, // 0..1
 *   matchedKeywords: string[]
 * }
 */

/**
 * Configuration object holding all intent definitions.
 *
 * Structure per intent:
 * - patterns: array of { regex: RegExp, keyword: string, weight?: number }
 *   - regex: regular expression used to detect intent
 *   - keyword: a human-readable keyword/trigger that will be returned
 *   - weight: optional numeric weight for confidence scoring
 * - keywords: array of keywords used for substring matching (lowercased)
 *   (substring matches are also used to populate matchedKeywords)
 */
const INTENT_DEFINITIONS = {
  definition: {
    keywords: [
      'what is',
      'define',
      'definition of',
      'meaning of',
      'give definition',
      'define the',
    ],
    patterns: [
      {
        regex: /\b(define|definition of|what is|meaning of)\b/i,
        keyword: 'define/what is/meaning of',
        weight: 1.0,
      },
      {
        // Example: "Define Relation" / "Define Function"
        regex: /\bdefine\s+[a-z0-9_\-\s]+/i,
        keyword: 'define <concept>',
        weight: 1.0,
      },
    ],
  },

  explanation: {
    keywords: ['explain', 'explanation of', 'how does', 'how to'],
    patterns: [
      {
        regex: /\b(explain|explain about|what is|how does)\b/i,
        keyword: 'explain',
        weight: 0.9,
      },
    ],
  },

  comparison: {
    keywords: ['difference', 'compare', 'comparison'],
    patterns: [
      {
        // Difference between X and Y
        regex: /\b(difference|compare|comparison)\b.*\b(and|or)\b/i,
        keyword: 'difference/compare <A> and <B>',
        weight: 1.0,
      },
      {
        // Explicit: "between A and B"
        regex: /\bbetween\b.*\band\b/i,
        keyword: 'between A and B',
        weight: 0.8,
      },
    ],
  },

  examples: {
    keywords: ['examples', 'example', 'give examples', 'show examples', 'list examples'],
    patterns: [
      {
        regex: /\b(give|show|list)\s+examples?\b/i,
        keyword: 'give/show/list examples',
        weight: 1.0,
      },
      {
        regex: /\bexamples?\b/i,
        keyword: 'examples keyword',
        weight: 0.6,
      },
    ],
  },

  worked_examples: {
    keywords: ['worked examples', 'worked example', 'solve', 'step-by-step'],
    patterns: [
      {
        // Common: "Worked examples of Relations" / "Worked example ..."
        regex: /\b(worked examples?|step-?by-?step|solve)\b/i,
        keyword: 'worked example / step-by-step / solve',
        weight: 1.0,
      },
    ],
  },

  important_points: {
    keywords: ['important points', 'key points', 'important', 'points to remember'],
    patterns: [
      {
        regex: /\b(important\s+points|key\s+points|points\s+to\s+remember)\b/i,
        keyword: 'important/key points',
        weight: 1.0,
      },
      {
        regex: /\b(important|key)\b.*\b(points|point)\b/i,
        keyword: 'important/key points phrase',
        weight: 0.7,
      },
    ],
  },

  revision_notes: {
    keywords: ['revision notes', 'revision', 'notes', 'quick revision'],
    patterns: [
      {
        regex: /\b(revision\s+notes|quick\s+revision|revise)\b/i,
        keyword: 'revision notes',
        weight: 1.0,
      },
    ],
  },

  formula: {
    keywords: ['formula', 'formulas', 'equation', 'statistic', 'expression'],
    patterns: [
      {
        regex: /\b(formula|formulas)\b/i,
        keyword: 'formula keyword',
        weight: 1.0,
      },
      {
        // "Find the formula of ..." / "Formula of ..."
        regex: /\bformula\s+of\b/i,
        keyword: 'formula of <concept>',
        weight: 0.9,
      },
    ],
  },

  properties: {
    keywords: ['properties', 'property', 'given properties', 'property of'],
    patterns: [
      {
        regex: /\b(properties?|property)\b/i,
        keyword: 'properties keyword',
        weight: 1.0,
      },
      {
        regex: /\bproperties\s+of\b/i,
        keyword: 'properties of <concept>',
        weight: 0.9,
      },
    ],
  },

  applications: {
    keywords: ['applications', 'application', 'uses', 'use of', 'where is'],
    patterns: [
      {
        regex: /\bapplications?\b/i,
        keyword: 'applications keyword',
        weight: 1.0,
      },
      {
        regex: /\b(uses|use\s+of)\b/i,
        keyword: 'uses/use of',
        weight: 0.7,
      },
    ],
  },

  summary: {
    keywords: ['summary', 'summarize', 'short notes', 'recap', 'in short'],
    patterns: [
      {
        regex: /\b(summarize|summary|recap|in\s+short|short\s+notes)\b/i,
        keyword: 'summary/recap',
        weight: 1.0,
      },
    ],
  },
};

/**
 * Normalizes input text for consistent matching.
 * - lowercases
 * - collapses whitespace
 */
function normalizeQuestion(question) {
  return String(question ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deduplicates matched keywords while preserving insertion order.
 */
function uniquePreserveOrder(arr) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/**
 * Computes a confidence score for a matched intent.
 * Strategy (simple + deterministic):
 * - Regex hits add weighted confidence
 * - Keyword substring hits add a smaller amount
 * - Confidence is normalized to [0, 1]
 */
function computeConfidence({ regexHits, keywordHits }) {
  // Maximum possible contributions (tuned for deterministic behavior)
  const regexScore = regexHits.reduce((sum, h) => sum + (h.weight ?? 0.6), 0);
  const keywordScore = keywordHits.length * 0.15;

  // Convert to 0..1 using a saturating function.
  const raw = regexScore + keywordScore;
  const confidence = 1 - Math.exp(-raw);

  // Clamp for safety.
  return Math.max(0, Math.min(1, confidence));
}

/**
 * detectIntent(question)
 * --------------------------------
 * Applies:
 * 1) regex patterns (highest priority)
 * 2) keyword substring matching
 *
 * Returns:
 * { intent, confidence, matchedKeywords }
 */
function detectIntent(question) {
  const normalized = normalizeQuestion(question);

  // If empty input, return unknown.
  if (!normalized) {
    return {
      intent: 'unknown',
      confidence: 0,
      matchedKeywords: [],
    };
  }

  let bestIntent = 'unknown';
  let bestConfidence = 0;
  let bestMatchedKeywords = [];

  // Evaluate each intent definition.
  for (const [intent, def] of Object.entries(INTENT_DEFINITIONS)) {
    const regexHits = [];
    const matchedKeywords = [];

    // 1) Regex matching
    for (const p of def.patterns || []) {
      if (!p?.regex) continue;
      const m = normalized.match(p.regex);
      if (m) {
        regexHits.push({ keyword: p.keyword, weight: p.weight });
        if (p.keyword) matchedKeywords.push(p.keyword);
      }
    }

    // 2) Keyword substring matching
    const keywordList = Array.isArray(def.keywords) ? def.keywords : [];
    const keywordHits = [];

    for (const kw of keywordList) {
      if (!kw) continue;
      const kwNorm = String(kw).toLowerCase();
      // substring matching for natural language triggers
      if (normalized.includes(kwNorm)) {
        keywordHits.push(kwNorm);
        matchedKeywords.push(kwNorm);
      }
    }

    // Decide confidence
    const confidence = computeConfidence({ regexHits, keywordHits });

    // If no evidence, don't consider.
    const hasEvidence = regexHits.length > 0 || keywordHits.length > 0;
    if (!hasEvidence) continue;

    // Pick best intent deterministically
    if (confidence > bestConfidence) {
      bestIntent = intent;
      bestConfidence = confidence;
      bestMatchedKeywords = uniquePreserveOrder(matchedKeywords);
      continue;
    }

    // Tie-breaker (deterministic): prefer regex-based evidence, then shorter intent confidence
    if (confidence === bestConfidence && confidence > 0) {
      // Prefer the intent with more regex hits
      const bestRegexHitCount = (bestIntent !== 'unknown' ?
        (INTENT_DEFINITIONS[bestIntent]?.patterns || []).filter((p) => normalized.match(p.regex)).length : 0);

      const currentRegexHitCount = regexHits.length;

      if (currentRegexHitCount > bestRegexHitCount) {
        bestIntent = intent;
        bestMatchedKeywords = uniquePreserveOrder(matchedKeywords);
      }
    }
  }

  // Unknown threshold: avoid false positives on weak matches.
  // If the best confidence is too low, return unknown.
  if (bestIntent === 'unknown' || bestConfidence < 0.35) {
    return { intent: 'unknown', confidence: 0, matchedKeywords: [] };
  }

  return {
    intent: bestIntent,
    confidence: Number(bestConfidence.toFixed(3)),
    matchedKeywords: bestMatchedKeywords,
  };
}

module.exports = {
  detectIntent,
};

/* -------------------------------------------------------------------------
 * How it works (quick explanation)
 * -------------------------------------------------------------------------
 * 1) normalizeQuestion(question)
 *    - lowercases and trims
 * 2) For each intent:
 *    - run each regex in def.patterns; any match counts as a regex hit
 *    - scan def.keywords list; any substring match counts as a keyword hit
 * 3) computeConfidence()
 *    - regex hits add weighted score
 *    - keyword hits add smaller score
 *    - confidence = 1 - exp(-(regexScore + keywordScore))
 * 4) Best intent wins. If confidence < 0.35 => unknown.
 *
 * Notes on extensibility:
 * - Add a new intent by inserting a new key in INTENT_DEFINITIONS.
 * - No other code changes needed.
 * ------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------
 * Examples (input -> output)
 * -------------------------------------------------------------------------
 * These examples demonstrate every supported intent.
 * (Confidence values are deterministic given the scoring rules, but may vary
 * slightly if you later tune weights/thresholds.)
 * ------------------------------------------------------------------------- */

/* eslint-disable no-unused-vars */
const _examples = [
  // definition
  {
    input: 'What is Function?',
    output: { intent: 'definition' },
  },
  {
    input: 'Define Relation',
    output: { intent: 'definition' },
  },

  // explanation
  {
    input: 'Explain Function',
    output: { intent: 'explanation' },
  },

  // comparison
  {
    input: 'Difference between Relation and Function',
    output: { intent: 'comparison' },
  },
  {
    input: 'Compare Domain and Codomain',
    output: { intent: 'comparison' },
  },

  // examples
  {
    input: 'Give examples of Functions',
    output: { intent: 'examples' },
  },

  // worked_examples
  {
    input: 'Worked examples of Relations',
    output: { intent: 'worked_examples' },
  },

  // important_points
  {
    input: 'Important points of Domain',
    output: { intent: 'important_points' },
  },

  // revision_notes
  {
    input: 'Revision notes of Functions',
    output: { intent: 'revision_notes' },
  },

  // formula
  {
    input: 'Formula of Cartesian Product',
    output: { intent: 'formula' },
  },

  // properties
  {
    input: 'Properties of Equivalence Relation',
    output: { intent: 'properties' },
  },

  // applications
  {
    input: 'Applications of Functions',
    output: { intent: 'applications' },
  },

  // summary
  {
    input: 'Summarize Relations and Functions',
    output: { intent: 'summary' },
  },
];

// You can manually test in Node with:
// const { detectIntent } = require('./intentDetector');
// console.log(detectIntent('What is Function?'));
/* eslint-enable no-unused-vars */


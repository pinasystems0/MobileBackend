/**
 * Entity Extractor (Rule-Based)
 * --------------------------------
 * Purpose:
 *  Extract educational entities/topics mentioned in the student's question.
 *
 * Constraints (enforced by design):
 *  - No intent detection
 *  - No chapter JSON loading
 *  - No DB access
 *  - No access to StudentProfile
 *  - No calls to chatbotService/searchService/responseFormatter/intentDetector
 *  - Deterministic rule-based logic only (no AI/LLM/vector search)
 *
 * Output contract:
 *  {
 *    entities: string[],
 *    confidence: number // 0..1
 *  }
 */

// -----------------------------
// Centralized, extendable config
// -----------------------------


/**
 * STOP WORDS / FILLER PHRASES
 * These are removed/ignored to prevent them from interfering with phrase matching.
 * Note: we only ignore them; we do not remove meaningful math terms.
 */
const STOP_PHRASES = [
  // Common interrogatives / instruction words
  'what is',
  'what',
  'is',
  'define',
  'explain',
  'describe',
  'tell me about',
  'can you explain',
  'give',
  'give examples',
  'show examples',
  'list examples',
  'examples',
  'example',
  'important',
  'notes',
  'revision',
  'formula',
  'formulas',
  // Do NOT stop/remove 'properties' because it is a meaningful entity/topic trigger in this extractor.
  'applications',
  'application',
  'summarize',
  'summary',
  'summarize',
  'short notes',
  'recap',
  'difference',
  'compare',
  'comparison',
  'between',
  'and', // keep as token removal; phrase matching still uses original multi-word concepts
  'how to',
  'how does',
  'how',
  'help me',
];

/**
 * Known educational concepts.
 *
 * - Values are normalized canonical entity names.
 * - `patterns` are normalized phrase variants to match.
 *
 * This is intentionally not hardcoded only for Relations & Functions.
 * You can extend by adding entities here for future chapters/subjects.
 */
const CONCEPTS = [
  // Functions / Relations (common across math topics)
  { name: 'Function', patterns: ['function'] },
  { name: 'Relation', patterns: ['relation'] },
  { name: 'Domain', patterns: ['domain'] },
  { name: 'Codomain', patterns: ['codomain'] },

  // Relation/Function compound concepts
  { name: 'One-One Function', patterns: ['one-one function', 'one to one function', 'one-one', 'injective function'] },
  { name: 'Many-One Function', patterns: ['many-one function', 'many to one function', 'many-one', 'surjective function'] },
  { name: 'Onto Function', patterns: ['onto function', 'surjective function'] },
  { name: 'Into Function', patterns: ['into function'] },

  { name: 'Composite Function', patterns: ['composite function', 'function composition', 'composition of functions', 'composite'] },
  { name: 'Inverse Function', patterns: ['inverse function', 'inverse'] },
  { name: 'Identity Function', patterns: ['identity function', 'id function', 'identity'] },
  { name: 'Cartesian Product', patterns: ['cartesian product', 'product'] },

  // Reflexive / Equivalence relations
  { name: 'Reflexive Relation', patterns: ['reflexive relation', 'reflexive'] },
  { name: 'Equivalence Relation', patterns: ['equivalence relation', 'equivalence'] },

  // Generic-but-meaningful relation set of common terms
  { name: 'Equivalence', patterns: ['equivalence'] },
];

// To support entity-order extraction, we phrase-match in a single pass
// using all concept patterns sorted by phrase length (longest first).

/**
 * Escape regex special characters.
 */
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalization
 * - Lowercases
 * - Converts common punctuation to spaces
 * - Collapses whitespace
 *
 * We try to preserve multi-word concepts like "one-one function" by normalizing
 * hyphens into hyphen-surrounded tokens appropriately.
 */
function normalizeQuestion(question) {
  const raw = String(question ?? '');

  // Lowercase first
  const lowered = raw.toLowerCase();

  // Normalize hyphen variants (en-dash/em-dash to hyphen)
  const hyphenNormalized = lowered.replace(/[\u2010-\u2015]/g, '-');

  // Keep letters/numbers/spaces/hyphens; replace other punctuation with spaces.
  let t = hyphenNormalized.replace(/[^a-z0-9\s-]/g, ' ');

  // Collapse whitespace (helps canonicalization rules that assume spaced tokens)
  t = t.replace(/\s+/g, ' ').trim();

  // Canonicalize spacing/hyphen variants required by requirements
  // 1) codomain: co domain / co-domain / co  domain -> codomain
  //    Also handle multiple spaces around hyphen variants.
  t = t.replace(/\bco\s*-\s*domain\b/gi, 'codomain');
  t = t.replace(/\bco\s+domain\b/gi, 'codomain');

  // 2) one-one: one one / one-one / one—one -> one-one
  t = t.replace(/\bone\s*-\s*one\b/gi, 'one-one');
  t = t.replace(/\bone\s+one\b/gi, 'one-one');

  return t;
}

/**
 * Stop-word / filler removal
 * We remove common filler phrases to avoid contaminating the matching.
 *
 * Important:
 *  - We do this on the normalized text using phrase boundaries.
 *  - We DO NOT apply this aggressively to avoid removing part of a concept.
 */
function removeStopPhrases(normalizedText) {
  let t = ` ${normalizedText} `; // padding to simplify boundary replacements

  // Remove longer phrases first to avoid partial overlaps.
  const phrases = [...STOP_PHRASES].filter(Boolean).sort((a, b) => b.length - a.length);

  for (const phrase of phrases) {
    const p = phrase.trim();
    if (!p) continue;

    // Build regex for phrase as whole words sequence.
    // Allow multiple spaces where phrase might have had spaces.
    const parts = p.split(/\s+/).map(escapeRegExp);
    const pattern = parts.join('\\s+');

    // Replace with space.
    const re = new RegExp(`\\b${pattern}\\b`, 'gi');
    t = t.replace(re, ' ');
  }

  // Collapse whitespace again.
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * Phrase matching helpers
 */
function buildPhraseIndex() {
  // Create list of { name, phrase, length }
  const list = [];

  for (const c of CONCEPTS) {
    const patterns = Array.isArray(c.patterns) ? c.patterns : [];
    for (const p of patterns) {
      if (!p) continue;
      const normPhrase = normalizeQuestion(p);
      if (!normPhrase) continue;
      list.push({ name: c.name, phrase: normPhrase, length: normPhrase.length });
    }
  }

  // Deduplicate phrase entries by (name, phrase)
  const seen = new Set();
  const unique = [];
  for (const item of list) {
    const key = `${item.name}::${item.phrase}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  // Sort by phrase length desc so longer/more specific concepts match first.
  unique.sort((a, b) => b.length - a.length);

  return unique;
}

const PHRASE_INDEX = buildPhraseIndex();

/**
 * Extract entities in the exact order they appear.
 *
 * Strategy:
 *  1) Normalize and remove filler phrases.
 *  2) For each known concept pattern, find matches in the text.
 *  3) Collect matches with their start index.
 *  4) Sort matches by start index.
 *  5) Remove duplicate entity names while preserving first occurrence order.
 */
function extractEntities(question) {
  const normalized = normalizeQuestion(question);
  if (!normalized) {
    return { entities: [], confidence: 0 };
  }

  // Remove filler words/phrases to reduce noise.
  const textNoFiller = removeStopPhrases(normalized);

  // If removal empties too much, fallback to original normalized text.
  const effectiveText = textNoFiller || normalized;

  // Collect matches including span so we can enforce longest-match priority.
  /**
   * @typedef {{name:string, start:number, end:number, phraseLength:number}} Match
   */
  const matches = [];

  for (const { name, phrase } of PHRASE_INDEX) {
    const escaped = escapeRegExp(phrase);

    const phraseParts = phrase.split(' ').filter(Boolean);
    let re;

    if (phraseParts.length <= 1) {
      re = new RegExp(`\\b${escaped}\\b`, 'g');
    } else {
      const reParts = phraseParts.map(escapeRegExp);
      re = new RegExp(`\\b${reParts.join('\\s+')}\\b`, 'g');
    }

    let m;
    while ((m = re.exec(effectiveText)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      matches.push({ name, start, end, phraseLength: phrase.length });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }

  // Sort matches so longer phrases win first; tie-breaker by start index.
  matches.sort((a, b) => {
    if (b.phraseLength !== a.phraseLength) return b.phraseLength - a.phraseLength;
    if (a.start !== b.start) return a.start - b.start;
    // deterministic secondary key
    return a.name.localeCompare(b.name);
  });

  // Overlap resolution: never keep a shorter entity when a longer one overlaps.
  const accepted = [];
  for (const cand of matches) {
    const overlaps = accepted.some((a) => !(cand.end <= a.start || cand.start >= a.end));
    if (overlaps) continue;
    accepted.push(cand);
  }

  // Sort final matches by appearance.
  accepted.sort((a, b) => a.start - b.start);

  // Remove duplicates by entity name while preserving first occurrence order.
  const entities = [];
  const seen = new Set();
  for (const m of accepted) {
    if (seen.has(m.name)) continue;
    seen.add(m.name);
    entities.push(m.name);
  }

  if (entities.length === 0) {
    // Special-case: extractor should still return a useful trigger
    // for property-based questions.
    if (/\bproperties\b/i.test(question)) {
      return { entities: ['Properties'], confidence: 0.25 };
    }
    return { entities: [], confidence: 0 };
  }


  // -----------------------------
  // Confidence calculation
  // -----------------------------
  // If the question contains "properties" intent, it should still extract
  // the most relevant topic (if any). If no other entities were found,
  // extracting the generic "Properties" trigger helps downstream search.
  if (entities.length === 0) {
    const hasProperties = /\bproperties\b/i.test(question);
    if (hasProperties) {
      return { entities: ['Properties'], confidence: 0.25 };
    }
  }

  const perEntityScores = entities.map((e) => {
    // Base score
    let score = 0.35;

    const wordCount = e.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 2) score += 0.15;
    if (wordCount >= 3) score += 0.1;

    // Generic penalty for single-word broad concepts
    if (wordCount === 1 && (e === 'Function' || e === 'Relation' || e === 'Domain' || e === 'Codomain')) {
      score -= 0.05;
    }

    score = Math.max(0.1, Math.min(0.7, score));
    return score;
  });

  const combined = perEntityScores.reduce((a, b) => a + b, 0);
  const confidence = 1 - Math.exp(-combined);

  return {
    entities,
    confidence: Number(Math.max(0, Math.min(1, confidence)).toFixed(3)),
  };
}

module.exports = {
  extractEntities,
};

/* -------------------------------------------------------------------------
 * Example inputs/outputs (deterministic demonstration)
 * -------------------------------------------------------------------------
 *
 * 1) Single entity
 * extractEntities('What is Function?')
 * => { entities: ['Function'], confidence: ... }
 *
 * 2) Multiple entities (order preserved)
 * extractEntities('Difference between Relation and Function')
 * => { entities: ['Relation', 'Function'], confidence: ... }
 *
 * 3) Domain/Codomain comparison
 * extractEntities('Compare Domain and Codomain')
 * => { entities: ['Domain', 'Codomain'], confidence: ... }
 *
 * 4) One-One function
 * extractEntities('Explain One-One Function')
 * => { entities: ['One-One Function'], confidence: ... }
 *
 * 5) Composite function
 * extractEntities('Examples of Composite Function')
 * => { entities: ['Composite Function'], confidence: ... }
 *
 * 6) Multi-word relation
 * extractEntities('Equivalence Relation properties')
 * => { entities: ['Equivalence Relation'], confidence: ... }
 *
 * 7) Multiple multi-word entities in one question
 * extractEntities('Find the inverse of Identity Function')
 * => { entities: ['Inverse Function', 'Identity Function'], confidence: ... }
 * ------------------------------------------------------------------------- */


/**
 * searchService.js
 * -----------------
 * Simple stable retrieval over extracted JSON nodes.
 *
 * Inputs:
 * - studentQuestion
 * - intent
 * - entities
 * - nodes (extracted searchable nodes from jsonParser)
 *
 * Output:
 * - one matched node object (or null)
 *
 * Enhancement (May 2025):
 * - If entities are empty or entity search returns no results,
 *   falls back to keyword-based search across all node fields
 *   with weighted scoring (see normalizeQuestion + keywordSearch).
 */

// ============================================================
// Existing utility functions (unchanged)
// ============================================================

function toFirstEntityTopic(entities) {
  if (!Array.isArray(entities) || entities.length === 0) return null;
  const first = entities[0];
  if (first == null) return null;
  return String(first).trim();
}

function normalize(s) {
  if (s == null) return '';
  return String(s).trim().toLowerCase();
}

function scoreNodeForTarget({ node, targetTopic }) {
  if (!node || !targetTopic) return 0;

  const topic = normalize(targetTopic);
  const nodeText = normalize(node.text ?? '');
  const nodeName = normalize(node.name ?? '');
  const nodePath = normalize(node.path ?? '');

  let score = 0;

  // Exact name match gets the highest score
  if (nodeName && nodeName === topic) score += 5;

  // Text match
  if (nodeText) {
    if (nodeText === topic) score += 4;
    if (nodeText.includes(topic)) score += 2;
  }

  // Prefer glossary / important_terms_and_definitions nodes
  if (
    nodePath.includes('content.glossary') ||
    nodePath.includes('content.important_terms_and_definitions')
  ) {
    score += 1;
  }

  return score;
}

function selectTopNodes(nodes, targetTopic, topK = 5) {
  if (!Array.isArray(nodes) || nodes.length === 0) return [];

  const scored = [];
  for (const node of nodes) {
    const s = scoreNodeForTarget({ node, targetTopic });
    if (s > 0) scored.push({ node, score: s });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // deterministic tie-breaker
    return String(a.node.path ?? '').localeCompare(String(b.node.path ?? ''));
  });

  return scored.slice(0, topK);
}


function isTermOrGlossaryPath(path) {
  const p = String(path ?? "").toLowerCase();
  return (
    p.includes("content.glossary") ||
    p.includes("content.important_terms_and_definitions")
  );
}

function getParentEntryPath(node) {
  const path = String(node?.path ?? "");
  if (!path || !isTermOrGlossaryPath(path)) return null;

  // Already the array-item object node (e.g. content.glossary[3]).
  if (/content\.(glossary|important_terms_and_definitions)\[\d+\]$/.test(path)) {
    return path;
  }

  const parentPath = String(node?.parentPath ?? "");
  if (parentPath && isTermOrGlossaryPath(parentPath)) return parentPath;

  return null;
}

function findNodeByPath(nodes, path) {
  if (!path) return null;
  return nodes.find((n) => n.path === path) ?? null;
}

function attachMatchedObject(bestNode, nodes) {
  if (!bestNode || !isTermOrGlossaryPath(bestNode.path)) return bestNode;

  const entryPath = getParentEntryPath(bestNode);
  if (!entryPath) return bestNode;

  const entryNode = findNodeByPath(nodes, entryPath);
  const entry = entryNode?.value;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return bestNode;

  return {
    ...bestNode,
    matchedObject: entry,
    name: entry.term ?? entry.title ?? bestNode.name ?? null,
  };
}

// ============================================================
// NEW: Normalization, keyword extraction, and keyword scoring
// ============================================================

/**
 * INSTRUCTIONAL PHRASES to strip from the question before keyword extraction.
 * These are common question-starters that don't carry topic meaning.
 */
const INSTRUCTIONAL_PHRASES = [
  'what is',
  'what are',
  'what does',
  'what do',
  'define',
  'explain',
  'describe',
  'tell me about',
  'tell me',
  'give examples',
  'give example',
  'give',
  'list',
  'show',
  'summarize',
  'summarise',
  'notes on',
  'notes of',
  'revision of',
  'revision on',
  'meaning of',
  'introduction to',
  'introduction of',
  'can you explain',
  'can you tell',
  'i want to know about',
  'i want to learn',
  'difference between',
  'compare',
  'write about',
  'explain about',
  'what do you mean by',
  'what do you understand by',
];

/**
 * STOP WORDS to remove after stripping instructional phrases.
 */
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'to', 'for', 'with',
  'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be',
  'been', 'being', 'have', 'has', 'had', 'do', 'does',
  'did', 'will', 'would', 'shall', 'should', 'may', 'might',
  'can', 'could', 'this', 'that', 'these', 'those',
  'it', 'its', 'at', 'by', 'from', 'as', 'into', 'through',
  'during', 'before', 'after', 'above', 'below', 'between',
  'up', 'down', 'out', 'about', 'than', 'then', 'also',
  'very', 'just', 'each', 'any', 'all', 'both', 'each',
  'few', 'more', 'most', 'some', 'such', 'no', 'nor', 'not',
  'only', 'own', 'same', 'so', 'too', 'here', 'there',
  'when', 'where', 'why', 'how', 'which', 'who', 'whom',
]);

/**
 * Escape regex special characters.
 */
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * normalizeQuestion
 * ------------------
 * 1. Lowercase and trim
 * 2. Replace punctuation with spaces
 * 3. Strip common instructional phrases
 * 4. Collapse whitespace
 *
 * Example:
 *   "What is a matrix?"      → "matrix"
 *   "Explain the transpose of a matrix" → "transpose matrix"
 *   "Define one-one function" → "one-one function"
 */
function normalizeQuestion(question) {
  if (question == null) return '';

  let q = String(question).toLowerCase().trim();

  // Replace punctuation (keep hyphens and apostrophes for possessive)
  q = q.replace(/[^a-z0-9\s'-]/g, ' ');
  q = q.replace(/\s+/g, ' ').trim();

  // Strip instructional phrases (longest first to avoid partial matches)
  const sortedPhrases = [...INSTRUCTIONAL_PHRASES].sort((a, b) => b.length - a.length);
  for (const phrase of sortedPhrases) {
    const escaped = escapeRegExp(phrase);
    // Match as whole word sequence at start of string or after word boundary
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    q = q.replace(re, ' ');
  }

  // Collapse whitespace again
  q = q.replace(/\s+/g, ' ').trim();

  return q;
}

/**
 * splitIntoKeywords
 * ------------------
 * Tokenize normalized question and remove stop words.
 * Filters out very short tokens (< 2 chars).
 *
 * Example:
 *   "transpose matrix" → ["transpose", "matrix"]
 *   "matrix"           → ["matrix"]
 */
function splitIntoKeywords(normalizedText) {
  if (!normalizedText) return [];

  const tokens = normalizedText.split(/\s+/).filter(Boolean);

  const keywords = [];
  for (const token of tokens) {
    const clean = token.replace(/['']/g, '').trim();
    if (clean.length < 2) continue;
    if (STOP_WORDS.has(clean)) continue;
    keywords.push(clean);
  }

  return keywords;
}

/**
 * WEIGHT_MAP
 * -----------
 * Scoring weights based on node.type (inferred by jsonParser).
 */
const TYPE_WEIGHT = {
  definition: 70,
  explanation: 60,
  formula: 50,
  properties: 45,
  worked_examples: 40,
  examples: 40,
  important_points: 35,
  revision_notes: 30,
  applications: 25,
  comparison: 25,
  aliases: 20,
  related_topics: 15,
};

/**
 * scoreNodeForKeywords
 * ---------------------
 * Score a single node against an array of keywords.
 * Checks: name, text, field, path, type, aliases, relatedTopics.
 *
 * Weighting hierarchy per keyword hit:
 *   - Exact name match                     → 100
 *   - Alias contains keyword               → 90
 *   - Glossary/terms path match            → 80
 *   - Definition type match                → 70
 *   - Explanation type match               → 60
 *   - Formula type match                   → 50
 *   - Properties type match                → 45
 *   - Worked examples / examples type      → 40
 *   - Revision / notes type                → 30
 *   - name includes keyword                → 25
 *   - text includes keyword                → 20
 *   - field includes keyword               → 15
 *   - path includes keyword                → 10
 *   - relatedTopics includes keyword       → 10
 *
 * Scores from multiple keywords are summed.
 */
function scoreNodeForKeywords(node, keywords) {
  if (!node || !keywords || keywords.length === 0) return 0;

  const nodeName = normalize(node.name ?? '');
  const nodeText = normalize(node.text ?? '');
  const nodeField = normalize(node.field ?? '');
  const nodePath = normalize(node.path ?? '');
  const nodeType = node.type ? normalize(node.type) : '';
  const aliases = (node.aliases || []).map((a) => normalize(a));
  const relatedTopics = (node.relatedTopics || []).map((r) => normalize(r));

  const isGlossaryOrTerms =
    nodePath.includes('content.glossary') ||
    nodePath.includes('content.important_terms_and_definitions');

  let totalScore = 0;

  for (const kw of keywords) {
    const k = normalize(kw);
    if (!k || k.length < 2) continue;

    // --- High-value exact matches ---
    // Exact name match (highest)
    if (nodeName === k) {
      totalScore += 100;
      continue; // keyword fully satisfied
    }

    // Alias match
    if (aliases.some((a) => a === k || a.includes(k))) {
      totalScore += 90;
      continue;
    }

    // --- Path-based glossary boost ---
    if (isGlossaryOrTerms && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += 80;
      continue;
    }

    // --- Type-based scoring ---
    if (nodeType === 'definition' && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += TYPE_WEIGHT.definition; // 70
      continue;
    }
    if (nodeType === 'explanation' && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += TYPE_WEIGHT.explanation; // 60
      continue;
    }
    if (nodeType === 'formula' && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += TYPE_WEIGHT.formula; // 50
      continue;
    }
    if (nodeType === 'properties' && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += TYPE_WEIGHT.properties; // 45
      continue;
    }
    if ((nodeType === 'worked_examples' || nodeType === 'examples') && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += TYPE_WEIGHT.worked_examples; // 40
      continue;
    }
    if (nodeType === 'revision_notes' && (nodeName.includes(k) || nodeText.includes(k))) {
      totalScore += TYPE_WEIGHT.revision_notes; // 30
      continue;
    }

    // --- Generic field matches ---
    // Name contains keyword
    if (nodeName.includes(k)) {
      totalScore += 25;
      continue;
    }

    // Text contains keyword
    if (nodeText.includes(k)) {
      totalScore += 20;
      continue;
    }

    // Field contains keyword
    if (nodeField.includes(k)) {
      totalScore += 15;
      continue;
    }

    // Path contains keyword
    if (nodePath.includes(k)) {
      totalScore += 10;
      continue;
    }

    // Related topics match
    if (relatedTopics.some((r) => r.includes(k))) {
      totalScore += 10;
      continue;
    }
  }

  return totalScore;
}

/**
 * keywordSearch
 * --------------
 * Score all nodes against keywords and return topK.
 */
function keywordSearch(nodes, keywords, topK = 5) {
  if (!Array.isArray(nodes) || nodes.length === 0 || !keywords || keywords.length === 0) {
    return [];
  }

  const scored = [];
  for (const node of nodes) {
    const s = scoreNodeForKeywords(node, keywords);
    if (s > 0) scored.push({ node, score: s });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.node.path ?? '').localeCompare(String(b.node.path ?? ''));
  });

  return scored.slice(0, topK);
}

/**
 * formatResults
 * -------------
 * Shared helper to convert scored nodes into the output contract:
 *   [{ concept, score, curriculumObject }]
 */
function formatResults(scoredNodes, nodes, defaultConcept) {
  const results = [];
  for (const { node, score } of scoredNodes) {
    const attached = attachMatchedObject(node, nodes);
    const concept = attached?.name ?? node?.name ?? defaultConcept;
    const curriculumObject = pickMatchedObject(attached);

    if (curriculumObject) {
      results.push({ concept, score, curriculumObject });
    }
  }
  return results;
}

/**
 * searchNodesRanked
 * ------------------
 * Main entry point for ranked search.
 *
 * Strategy:
 *   1) If entities are present, run the existing entity-based search.
 *      If results found, return them immediately.
 *   2) If no entities or entity search returned nothing, fall back to
 *      keyword-based search on the normalized student question.
 *
 * Contract (unchanged):
 *   returns array of { concept: string, score: number, curriculumObject: object }
 */
function searchNodesRanked({ studentQuestion, intent, entities, nodes, topK = 5 }) {
  // ---- Phase 1: Entity-based search (unchanged) ----
  const targetTopic = toFirstEntityTopic(entities);
  if (targetTopic) {
    const topNodes = selectTopNodes(nodes, targetTopic, topK);
    if (topNodes.length) {
      // Entity search found results → return as before
      const results = formatResults(topNodes, nodes, targetTopic);
      console.log('[SEARCH] Mode: ENTITY | Topic:', targetTopic, '| Results:', results.length);
      return results;
    }
  }

  // ---- Phase 2: Keyword-based fallback ----
  const normalized = normalizeQuestion(studentQuestion);
  const keywords = splitIntoKeywords(normalized);

  if (keywords.length === 0) {
    console.log('[SEARCH] Mode: KEYWORD | No keywords extracted from:', studentQuestion);
    return [];
  }

  const scoredNodes = keywordSearch(nodes, keywords, topK);
  if (!scoredNodes.length) {
    console.log('[SEARCH] Mode: KEYWORD | Normalized:', normalized, '| Keywords:', JSON.stringify(keywords), '| No matches');
    return [];
  }

  const results = formatResults(scoredNodes, nodes, normalized);

  // Temporary debug logging
  console.log('[SEARCH] Mode: KEYWORD');
  console.log('[SEARCH] Normalized Question:', normalized);
  console.log('[SEARCH] Keywords:', JSON.stringify(keywords));
  console.log('[SEARCH] Top Results:');
  results.forEach((r, i) => {
    console.log(`  ${i + 1}. ${r.concept} (${r.score})`);
  });

  return results;
}

function pickMatchedObject(node) {
  if (!node) return null;
  if (node.matchedObject && typeof node.matchedObject === 'object') return node.matchedObject;
  if (node.value && typeof node.value === 'object') return node.value;
  return null;
}

// Backward-compatible: keep existing API that returns only a single best node.
function searchNodes({ studentQuestion, intent, entities, nodes }) {
  const ranked = searchNodesRanked({ studentQuestion, intent, entities, nodes, topK: 1 });
  if (!ranked.length) return null;

  // Convert ranked[{concept, score, curriculumObject}] back to the old shape.
  // We return an object that ContextRetriever can still pick matchedObject/value from.
  return {
    matchedObject: ranked[0].curriculumObject,
    name: ranked[0].concept,
  };
}

module.exports = {
  searchNodes,
  searchNodesRanked,
};



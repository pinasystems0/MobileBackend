/**
 * indexBasedChapterSelector.js
 * ----------------------------
 * Responsibility: pick the most relevant chapter using ONLY index.json.
 *
 * NEW: LLM-powered semantic chapter selector with keyword-based fallback.
 *
 * - Uses the existing LLMService.generate() to select the best chapter
 *   based on semantic understanding of the student's question.
 * - On any failure (OpenAI error, invalid JSON, invalid chapter),
 *   falls back to the existing keyword matcher.
 * - Never crashes.
 * - No topic matching, no chapter JSON parsing, no TOPIC_NOT_FOUND handling.
 */

const { generate } = require("./LLMService");

// ---------------------------------------------------------------------------
// Keyword-based matcher (kept as fallback)
// ---------------------------------------------------------------------------

function toLowerSafe(v) {
  return String(v ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text) {
  return toLowerSafe(text)
    .split(/[^a-z0-9]+/i)
    .map((t) => t.trim())
    .filter(Boolean);
}

function unique(arr) {
  return Array.from(new Set(arr));
}

function scoreByExactSubstringTokens({ question, questionTokens, candidateStrings }) {
  const qLower = toLowerSafe(question);
  if (!qLower) return 0;

  let best = 0;

  for (const s of candidateStrings) {
    const cLower = toLowerSafe(s);
    if (!cLower) continue;

    // exact
    if (qLower === cLower) best = Math.max(best, 100);

    // substring
    if (qLower.includes(cLower) || cLower.includes(qLower)) best = Math.max(best, 75);

    // token overlap
    const cTokens = unique(tokenize(cLower));
    if (cTokens.length === 0) continue;

    const cSet = new Set(cTokens);
    let overlap = 0;
    for (const qt of questionTokens) {
      if (cSet.has(qt)) overlap += 1;
    }

    const denom = Math.max(1, Math.min(cTokens.length, questionTokens.length));
    const ratio = overlap / denom; // 0..1
    const tokenScore = Math.round(ratio * 60);
    best = Math.max(best, tokenScore);
  }

  return best;
}

function getChapterCandidate(ch) {
  // Support multiple possible shapes without branching the caller.
  const chapterFilename = ch?.file ?? ch?.filename ?? ch?.chapterFilename ?? null;
  const chapterName = ch?.chapterName ?? ch?.name ?? ch?.chapter ?? null;
  const aliases = Array.isArray(ch?.aliases) ? ch.aliases : [];

  return {
    chapterFilename: chapterFilename != null ? String(chapterFilename) : null,
    chapterName: chapterName != null ? String(chapterName) : null,
    aliases: aliases.map((a) => String(a)),
  };
}

function normalizeConfidence(score) {
  const s = Number(score || 0);
  const c = Math.min(1, Math.max(0, s / 100));
  return Number(c.toFixed(2));
}

// ---------------------------------------------------------------------------
// Keyword fallback (extracted from original selectChapterFromIndex)
// ---------------------------------------------------------------------------

function keywordSelect({ question, indexJson }) {
  const questionStr = String(question ?? "").trim();
  const questionTokens = tokenize(questionStr);

  const chaptersArr = Array.isArray(indexJson?.chapters) ? indexJson.chapters : null;

  // Auto-select when only one chapter exists.
  if (chaptersArr && chaptersArr.length === 1) {
    const only = getChapterCandidate(chaptersArr[0]);
    return {
      chapterFilename: only.chapterFilename,
      matchedIndexTopicKey: null,
      score: 100,
      confidence: 1,
      reason: "SINGLE_CHAPTER_IN_INDEX",
    };
  }

  // Case 1: index.json has chapter-level metadata.
  if (chaptersArr && chaptersArr.length > 0) {
    let best = { chapterFilename: null, score: 0 };

    for (const ch of chaptersArr) {
      const cand = getChapterCandidate(ch);
      if (!cand.chapterFilename && !cand.chapterName) continue;

      const candidateStrings = [cand.chapterName, cand.chapterFilename, ...cand.aliases].filter(
        (x) => x != null && String(x).trim() !== ""
      );

      const score = scoreByExactSubstringTokens({
        question: questionStr,
        questionTokens,
        candidateStrings,
      });

      if (score > best.score) {
        best = { chapterFilename: cand.chapterFilename, score };
      }
    }

    return {
      chapterFilename: best.chapterFilename,
      matchedIndexTopicKey: null,
      score: best.score,
      confidence: normalizeConfidence(best.score),
      reason: best.chapterFilename ? "MATCHED_FROM_INDEX" : "NO_INDEX_MATCH",
    };
  }

  // Case 2 (fallback): legacy shape where indexJson.topics maps topicKey -> chapterFilename.
  const topicsObj = indexJson?.topics;
  if (topicsObj && typeof topicsObj === "object") {
    const byChapter = new Map();

    for (const [, chapterFilename] of Object.entries(topicsObj)) {
      if (!chapterFilename) continue;
      const cf = String(chapterFilename);
      if (!byChapter.has(cf)) byChapter.set(cf, { chapterFilename: cf });
    }

    const candidates = Array.from(byChapter.values());
    if (candidates.length === 0) {
      return {
        chapterFilename: null,
        matchedIndexTopicKey: null,
        score: 0,
        confidence: 0,
        reason: "INDEX_TOPICS_NOT_FOUND",
      };
    }

    let best = { chapterFilename: null, score: 0 };

    for (const c of candidates) {
      const score = scoreByExactSubstringTokens({
        question: questionStr,
        questionTokens,
        candidateStrings: [c.chapterFilename],
      });
      if (score > best.score) best = { chapterFilename: c.chapterFilename, score };
    }

    return {
      chapterFilename: best.chapterFilename,
      matchedIndexTopicKey: null,
      score: best.score,
      confidence: normalizeConfidence(best.score),
      reason: best.chapterFilename ? "MATCHED_FROM_INDEX" : "NO_INDEX_MATCH",
    };
  }

  return {
    chapterFilename: null,
    matchedIndexTopicKey: null,
    score: 0,
    confidence: 0,
    reason: "INDEX_TOPICS_NOT_FOUND",
  };
}

// ---------------------------------------------------------------------------
// Helper: build chapter list for LLM prompt
// ---------------------------------------------------------------------------

function buildChapterList(indexJson) {
  const chaptersArr = Array.isArray(indexJson?.chapters) ? indexJson.chapters : null;
  if (!chaptersArr || chaptersArr.length === 0) return null;

  return chaptersArr.map((ch) => {
    const chapterFilename = ch?.file ?? ch?.filename ?? ch?.chapterFilename ?? null;
    const chapterName = ch?.chapterName ?? ch?.name ?? ch?.chapter ?? null;
    return {
      chapterName: chapterName != null ? String(chapterName) : null,
      chapterFilename: chapterFilename != null ? String(chapterFilename) : null,
    };
  }).filter((c) => c.chapterName || c.chapterFilename);
}

function buildPrompt(studentQuestion, chapterList) {
  const lines = chapterList.map(
    (c, i) => `${i + 1}. ${c.chapterName || c.chapterFilename} → ${c.chapterFilename}`
  );

  return `You are a chapter selection assistant for a mathematics syllabus.

Given a student's question, select the most relevant chapter from the available list.
Use semantic understanding — a question about "functions" should match "Relations and Functions", etc.

Respond with STRICT JSON ONLY. No markdown. No explanation. Only JSON.

{
  "chapterFilename": "the exact chapter filename from the list",
  "confidence": 0.0 to 1.0
}

Example:
Question: "What is a function?"
Available chapters:
${lines.slice(0, 3).join("\n")}
...

Response:
{"chapterFilename":"chapter_01_relations_and_functions.json","confidence":0.98}

Now process:

Question: "${studentQuestion}"

Available chapters:
${lines.join("\n")}

Response:`;
}

// ---------------------------------------------------------------------------
// LLM-powered selector
// ---------------------------------------------------------------------------

async function llmSelect({ studentQuestion, indexJson }) {
  const chapterList = buildChapterList(indexJson);
  if (!chapterList || chapterList.length === 0) {
    console.log("[LLM_SELECTOR] No chapters found in index, skipping LLM");
    return null;
  }

  const prompt = buildPrompt(studentQuestion, chapterList);

  console.log("[LLM_SELECTOR] Question:", studentQuestion);
  console.log("[LLM_SELECTOR] Candidate chapters:", chapterList.map((c) => c.chapterName || c.chapterFilename).join(", "));

  try {
    const rawResponse = await generate(prompt);

    if (!rawResponse || typeof rawResponse !== "string") {
      console.log("[LLM_SELECTOR] Empty or invalid response from LLM");
      return null;
    }

    // Attempt to parse JSON from the response
    // First try direct parse
    let parsed = null;
    try {
      parsed = JSON.parse(rawResponse.trim());
    } catch {
      // Try to extract JSON from markdown code block if present
      const jsonMatch = rawResponse.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[1].trim());
        } catch {
          // Try to find any { } block
          const braceMatch = rawResponse.match(/\{[\s\S]*\}/);
          if (braceMatch) {
            try {
              parsed = JSON.parse(braceMatch[0]);
            } catch {
              return null;
            }
          } else {
            return null;
          }
        }
      } else {
        // Try to find any { } block as last resort
        const braceMatch = rawResponse.match(/\{[\s\S]*\}/);
        if (braceMatch) {
          try {
            parsed = JSON.parse(braceMatch[0]);
          } catch {
            return null;
          }
        } else {
          return null;
        }
      }
    }

    // Validate parsed object
    if (!parsed || typeof parsed !== "object") {
      console.log("[LLM_SELECTOR] Parsed response is not an object");
      return null;
    }

    const chapterFilename = parsed.chapterFilename;
    const confidence = typeof parsed.confidence === "number" ? parsed.confidence : 0;

    // Validate chapterFilename: must be a string and exist in the chapter list
    if (!chapterFilename || typeof chapterFilename !== "string") {
      console.log("[LLM_SELECTOR] Invalid chapterFilename in response:", chapterFilename);
      return null;
    }

    const validFilenames = new Set(chapterList.map((c) => c.chapterFilename).filter(Boolean));
    if (!validFilenames.has(chapterFilename)) {
      console.log("[LLM_SELECTOR] chapterFilename not in available chapters:", chapterFilename);
      return null;
    }

    // Clamp confidence
    const clampedConfidence = Math.min(1, Math.max(0, confidence));

    console.log("[LLM_SELECTOR] Chosen chapter:", chapterFilename);
    console.log("[LLM_SELECTOR] Confidence:", clampedConfidence);
    console.log("[LLM_SELECTOR] Fallback used: false");

    return {
      chapterFilename,
      matchedIndexTopicKey: null,
      score: Math.round(clampedConfidence * 100),
      confidence: clampedConfidence,
      reason: "LLM_SELECTED",
    };
  } catch (err) {
    console.log("[LLM_SELECTOR] OpenAI error:", err?.message || err);
    console.log("[LLM_SELECTOR] Fallback used: true");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main exported function
// ---------------------------------------------------------------------------

async function selectChapterFromIndex({ studentQuestion, indexJson }) {
  // Try LLM-powered selection first
  const llmResult = await llmSelect({ studentQuestion, indexJson });

  if (llmResult) {
    return llmResult;
  }

  // Fallback: keyword matcher
  console.log("[LLM_SELECTOR] Fallback: using keyword matcher");

  const keywordResult = keywordSelect({ question: studentQuestion, indexJson });

  // Log fallback result
  console.log("[LLM_SELECTOR] Question:", studentQuestion);
  console.log("[LLM_SELECTOR] Chosen chapter:", keywordResult.chapterFilename);
  console.log("[LLM_SELECTOR] Confidence:", keywordResult.confidence);
  console.log("[LLM_SELECTOR] Fallback used: true");

  return keywordResult;
}

module.exports = {
  selectChapterFromIndex,
};


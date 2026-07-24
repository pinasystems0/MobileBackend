/**
 * ContextRetriever
 * -----------------
 * Responsibility (Phase 2):
 * - Load chapter JSON (reuse jsonLoader)
 * - Retrieve top relevant curriculum objects from the chapter
 * - Return complete JSON objects (NO summarization)
 *
 * Inputs:
 *  - profile: { board, class, subject }
 *  - chapterFilename: string
 *  - question: string
 *  - intent?: string
 *  - entities?: string[]
 *
 * Output:
 *  - { chapterFilename, retrieved: Array<object>, retrievalMeta: object }
 */

const { loadSyllabusJson: loadChapterJsonFromFile } = require('./jsonLoader');
const { parseChapterJson } = require('./jsonParser');
const { searchNodesRanked } = require('./searchService');

function safeArray(v) {
  return Array.isArray(v) ? v : [];
}

function uniqRankedByCurriculumObject(ranked, max = 5) {
  const out = [];
  const seen = new Set();
  for (const r of ranked) {
    if (!r || !r.curriculumObject) continue;
    let key;
    try {
      key = JSON.stringify(r.curriculumObject);
    } catch {
      key = String(r.curriculumObject);
    }
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= max) break;
  }
  return out;
}

async function ContextRetriever({ profile, chapterFilename, question, intent, entities }) {

  if (!profile || !chapterFilename) {
    throw new Error('ContextRetriever: missing profile or chapterFilename');
  }

  const chapterJson = await loadChapterJsonFromFile({
    board: profile.board,
    class: profile.class,
    subject: profile.subject,
    chapterFilename,
  });

  const { nodes } = parseChapterJson({ chapterJson });

  // Initial retrieval strategy (incremental, minimal disruption):
  // reuse existing deterministic searchService to select the best node,
  // then return the full matched JSON object.
  // (Later stages can replace this ranking without changing the contract.)
  const rankedCurriculum = searchNodesRanked({
    studentQuestion: question,
    intent,
    entities,
    nodes,
    topK: 5,
  });

  // Thin orchestration layer: just cap and return the top 3–5 ranked items.
  const retrieved = uniqRankedByCurriculumObject(rankedCurriculum, 5);

  return {
    chapterFilename,
    retrieved,
    retrievalMeta: {
      rankedCount: Array.isArray(rankedCurriculum) ? rankedCurriculum.length : 0,
      topK: 5,
      retrievedCount: retrieved.length,
    },
  };
}


module.exports = {
  ContextRetriever,
};


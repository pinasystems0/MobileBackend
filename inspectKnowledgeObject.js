const { buildKnowledgeObjects } = require('./src/services/chatbot/searchIndexBuilder');
const { loadIndexJson } = require('./src/services/chatbot/jsonLoader');
const { loadChapterJsonFromFile } = require('./src/services/chatbot/jsonParser');
const { selectChapterFromIndex } = require('./src/services/chatbot/indexBasedChapterSelector');

async function main() {
  // Use the SAME loading flow as chatbotService:
  // 1) load index.json
  // 2) select chapter from index ONLY
  // 3) load selected chapter JSON from file
  //
  // IMPORTANT: no hardcoded file paths; we pass logical params.
  const profile = {
    board: 'CBSE',
    class: '12',
    subject: 'Mathematics',
  };

  const indexJson = await loadIndexJson({
    board: profile.board,
    class: String(profile.class ?? ''),
    subject: profile.subject,
  });

  // Select a chapter using index-only logic, using a deterministic educational query.
  // (We are not retrieving content by topic—only using this to obtain chapterFilename.)
  const selection = selectChapterFromIndex({
    studentQuestion: 'What is function?',
    indexJson,
  });

  const { chapterFilename } = selection || {};
  if (!chapterFilename) {
    throw new Error('Failed to resolve chapterFilename from index.json using chatbot flow.');
  }

  const chapterJson = await loadChapterJsonFromFile({
    board: profile.board,
    class: profile.class,
    subject: profile.subject,
    chapterFilename,
  });

  if (!chapterJson || typeof chapterJson !== 'object') {
    throw new Error('Chapter JSON did not load correctly.');
  }

  // Build Knowledge Objects exactly as chatbotService/search index builder does.
  const knowledgeObjects = buildKnowledgeObjects(chapterJson);

  // Print only the Knowledge Object whose concept is "Function".
  const functionKnowledgeObject = knowledgeObjects.find(
    (ko) => String(ko?.concept ?? '').trim().toLowerCase() === 'function'
  );

  console.log(JSON.stringify(functionKnowledgeObject ?? null, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});


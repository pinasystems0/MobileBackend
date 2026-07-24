function normalizeArray(v) {
  if (Array.isArray(v)) return v;
  if (v == null) return [];
  if (typeof v === "string") {
    const s = v.trim();
    return s ? [v] : [];
  }
  return [];
}

function normalizeText(v) {
  if (v == null) return null;
  if (typeof v === "string") {
    const s = v.trim();
    return s ? s : null;
  }
  return v;
}

function pickTopicName(topic) {
  return (
    topic?.title ||
    topic?.topic_name ||
    topic?.topicName ||
    topic?.name ||
    topic?.Topic ||
    null
  );
}

/**
 * formatTopicResponse
 * --------------------
 * Backward compatible with Flutter.
 *
 * - Accepts legacy matchedTopic objects OR new responseBuilder payloads.
 * - Always returns the legacy fields.
 */
function formatTopicResponse(matchedTopic) {
  console.log("[RESPONSE_FORMATTER] input matchedTopic:", matchedTopic);
  if (!matchedTopic) {
    const emptyResult = {
      topicName: null,
      definition: null,
      studyMaterial: [],
      importantPoints: [],
      workedExamples: [],
      revisionNotes: [],
      relatedTopics: [],
    };
    console.log("[RESPONSE_FORMATTER] returning empty result because matchedTopic is null");
    return emptyResult;
  }

  const definition =
    matchedTopic?.definition ?? matchedTopic?.Definition ?? matchedTopic?.def ?? null;

  const studyMaterial =
    matchedTopic?.studyMaterial ?? matchedTopic?.study_material ?? matchedTopic?.study_materials;

  const importantPoints =
    matchedTopic?.importantPoints ?? matchedTopic?.important_points ?? matchedTopic?.important_points_list;

  const workedExamples =
    matchedTopic?.workedExamples ?? matchedTopic?.worked_examples ?? matchedTopic?.worked_example ?? matchedTopic?.workedExample;

  const revisionNotes =
    matchedTopic?.revisionNotes ?? matchedTopic?.revision_notes ?? matchedTopic?.revision_note;

  const relatedTopics =
    matchedTopic?.relatedTopics ?? matchedTopic?.related_topics ?? matchedTopic?.related_topic;

  const formatted = {
    topicName: pickTopicName(matchedTopic),
    definition: normalizeText(definition),
    studyMaterial: normalizeArray(studyMaterial),
    importantPoints: normalizeArray(importantPoints),
    workedExamples: normalizeArray(workedExamples),
    revisionNotes: normalizeArray(revisionNotes),
    relatedTopics: normalizeArray(relatedTopics),
  };

  // Do NOT attach arbitrary extra objects to avoid leaking raw JSON to Flutter.
  // comparison payload is already converted into clean text in responseBuilder.
  for (const [k, v] of Object.entries(matchedTopic || {})) {
    if (k in formatted) continue;
    if (v && typeof v === 'object') continue; // skip raw JSON objects
    formatted[k] = v;
  }

  console.log("[RESPONSE_FORMATTER] returning formatted result:", formatted);

  return formatted;
}

module.exports = {
  formatTopicResponse,
};



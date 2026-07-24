/**
 * responseBuilder.js
 * -------------------
 * Index-based response builder.
 *
 * MUST NOT perform retrieval, searching, scoring, ranking,
 * parent selection, heuristic/entity matching, or entity matching.
 */

function buildEmptyResponse() {
  return {
    topicName: null,
    definition: null,
    studyMaterial: [],
    importantPoints: [],
    workedExamples: [],
    revisionNotes: [],
    relatedTopics: [],
  };
}

function pickTopicNameFromNode(node) {
  if (!node) return null;

  return (
    node.term ??
    node.title ??
    node.topicName ??
    node.property_name ??
    node.method_name ??
    node.term_name ??
    node.name ??
    node.known_as ??
    null
  );
}

function asArrayOrEmpty(v) {
  if (Array.isArray(v)) return v;
  return [];
}

function normalizeWorkedExamples(node) {
  const workedExamples = node?.workedExamples;
  if (Array.isArray(workedExamples)) return workedExamples;

  const examples = node?.examples;
  if (Array.isArray(examples)) return examples;

  return [];
}

function normalizeProcedureSteps(node) {
  // Depending on structure, return:
  // - steps
  // - method
  // - procedure
  // If unavailable: empty studyMaterial array
  const steps = node?.steps;
  if (Array.isArray(steps)) return steps;

  const method = node?.method;
  if (Array.isArray(method)) return method;

  if (method != null && typeof method !== 'object') return [method];

  const procedure = node?.procedure;
  if (Array.isArray(procedure)) return procedure;

  if (procedure != null && typeof procedure !== 'object') return [procedure];

  return [];
}

function pickDefinitionText(matchedNode) {
  const matchedObject = matchedNode?.matchedObject;
  if (matchedObject && typeof matchedObject === "object") {
    const fromObject =
      matchedObject.definition ??
      matchedObject.meaning ??
      matchedObject.explanation ??
      null;
    if (fromObject != null && String(fromObject).trim()) {
      return String(fromObject).trim();
    }
  }

  const text = matchedNode?.text ?? null;
  return text != null && String(text).trim() ? String(text).trim() : null;
}

function pickTopicName(matchedNode) {
  const matchedObject = matchedNode?.matchedObject;
  if (matchedObject && typeof matchedObject === "object") {
    const fromObject = matchedObject.term ?? matchedObject.title ?? null;
    if (fromObject != null && String(fromObject).trim()) {
      return String(fromObject).trim();
    }
  }

  return matchedNode?.name ?? null;
}

function buildResponse({ intent, matchedNode }) {
  if (!matchedNode) return buildEmptyResponse();

  const definitionText = pickDefinitionText(matchedNode);

  const response = {
    topicName: pickTopicName(matchedNode),
    definition: null,
    studyMaterial: [],
    importantPoints: [],
    workedExamples: [],
    revisionNotes: [],
    relatedTopics: [],
  };

  switch (intent) {
    case 'definition': {
      response.definition = definitionText;
      return response;
    }
    case 'explanation': {
      response.definition = definitionText;
      return response;
    }
    case 'examples': {
      response.workedExamples = [];
      return response;
    }
    default: {
      response.definition = definitionText;
      return response;
    }
  }
}



module.exports = { buildResponse };


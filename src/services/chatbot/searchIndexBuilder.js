 /**
 * searchIndexBuilder.js
 * ----------------------
 * Build an in-memory search index from a single chapter JSON.
 *
 * This module ONLY converts chapterJson into searchable index entries.
 * It does NOT search.
 *
 * Input:
 *   buildSearchIndex(chapterJson)
 *
 * Output:
 *   Array<SearchEntry>
 */

const ALL_KNOWLEDGE_SECTIONS = Object.freeze({
  // Provided by your chapter JSON schema
  chapter_overview: "chapter_overview",
  syllabus_scope: "syllabus_scope",
  learning_objectives: "learning_objectives",
  key_concepts: "key_concepts",
  detailed_explanation: "detailed_explanation",
  glossary: "glossary",
  important_terms_and_definitions: "important_terms_and_definitions",
  important_properties: "important_properties",
  methods_and_procedures: "methods_and_procedures",
  worked_examples: "worked_examples",
  common_mistakes: "common_mistakes",
  exam_notes: "exam-notes",
  quick_revision: "quick-revision",
  quick_revision_points: "quick_revision_points",
  revision_points: "revision_points",
  common_mistakes_points: "common_mistakes_points",
  final_summary: "final_summary",
});

// For grouping, we only aggregate known list/object sections.
const SECTION_KEYS_FOR_AGGREGATION = Object.freeze({
  glossary: "glossary",
  important_terms_and_definitions: "important_terms_and_definitions",
  key_concepts: "key_concepts",
  detailed_explanation: "detailed_explanation",
  important_properties: "important_properties",
  methods_and_procedures: "methods_and_procedures",
  worked_examples: "worked_examples",
  common_mistakes: "common_mistakes",
  exam_notes: "exam-notes",
  quick_revision_points: "quick-revision",
  revision_points: "quick_revision_points",
  final_summary: "final_summary",
});



function safeString(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  return String(value).trim();
}

function getTopicForSection(section, item) {
  if (!item || typeof item !== "object") return "";

  switch (section) {
    case SECTION_KEYS_FOR_AGGREGATION.glossary:
      return safeString(item.term);

    case SECTION_KEYS_FOR_AGGREGATION.important_terms_and_definitions:
      return safeString(item.term);

    case SECTION_KEYS_FOR_AGGREGATION.key_concepts:
      return safeString(item.title);

    case SECTION_KEYS_FOR_AGGREGATION.important_properties:
      // property_name is the required field name
      return safeString(item.property_name);

    case SECTION_KEYS_FOR_AGGREGATION.methods_and_procedures:
      return safeString(item.method_name);

    case SECTION_KEYS_FOR_AGGREGATION.worked_examples:
      return safeString(item.title);

    case SECTION_KEYS_FOR_AGGREGATION.common_mistakes:
      return safeString(item.mistake);

    default:
      return "";
  }
}

function getSupportedIntentsForSection(section) {
  switch (section) {
    case SECTION_KEYS_FOR_AGGREGATION.glossary:
      return ["definition", "explanation"];
    case SECTION_KEYS_FOR_AGGREGATION.important_terms_and_definitions:
      return ["definition"];
    case SECTION_KEYS_FOR_AGGREGATION.key_concepts:
      return ["explanation"];
    case SECTION_KEYS_FOR_AGGREGATION.important_properties:
      return ["properties"];
    case SECTION_KEYS_FOR_AGGREGATION.methods_and_procedures:
      return ["procedure", "steps"];
    case SECTION_KEYS_FOR_AGGREGATION.worked_examples:
      return ["example"];
    case SECTION_KEYS_FOR_AGGREGATION.common_mistakes:
      return ["mistake"];
    default:
      return [];
  }
}


function isValidChapterJson(chapterJson) {
  return Boolean(chapterJson && typeof chapterJson === "object");
}

function buildSearchIndex(chapterJson) {
  try {
    if (!isValidChapterJson(chapterJson)) return [];
    const content = chapterJson.content;
    if (!content || typeof content !== "object") return [];

    const entries = [];

    for (const section of Object.values(SECTION_KEYS_FOR_AGGREGATION)) {

      const list = content[section];
      if (!Array.isArray(list)) continue;

      const supportedIntents = getSupportedIntentsForSection(section);

      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const topic = getTopicForSection(section, item);
        if (!topic) continue; // Skip invalid entries if topic is missing

        entries.push({
          topic,
          aliases: [],
          section,
          index: i,
          supportedIntents,
        });
      }
    }

    return entries;
  } catch {
    return [];
  }
}

// ------------------------------
// Unified Knowledge Objects
// ------------------------------

function uniq(arr) {
  return Array.from(new Set(Array.isArray(arr) ? arr : []));
}

function safeGet(obj, path, fallback) {
  try {
    const parts = String(path).split('.');
    let cur = obj;
    for (const p of parts) cur = cur?.[p];
    return cur == null ? fallback : cur;
  } catch {
    return fallback;
  }
}

function toText(value) {
  if (value == null) return null;
  if (typeof value === 'string') {
    const t = value.trim();
    return t ? t : null;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const parts = value.map(toText).filter(Boolean);
    return parts.length ? parts.join('\n') : null;
  }
  if (typeof value === 'object') {
    // For unified knowledge, we keep as structured when possible.
    // Search ranking will use JSON.stringify in searchService.
    return JSON.stringify(value);
  }
  return null;
}

function getConceptKeyFromItem(section, item) {
  if (!item || typeof item !== 'object') return null;

  // PASS 1 ONLY: concept-defining sections
  if (section === SECTION_KEYS_FOR_AGGREGATION.glossary) {
    return safeString(item.term) || null;
  }

  if (section === SECTION_KEYS_FOR_AGGREGATION.important_terms_and_definitions) {
    const term = safeString(item.term);
    if (!term) return null;

    const lower = term.toLowerCase();
    if (lower.includes('injective')) return 'Injective Function';
    if (lower.includes('surjective')) return 'Surjective Function';
    if (lower.includes('bijective')) return 'Bijective Function';

    return term;
  }

  if (section === SECTION_KEYS_FOR_AGGREGATION.key_concepts) {
    return safeString(item.title) || null;
  }

  return null;
}

function getSupportingTextForItem(section, item) {
  if (!item || typeof item !== 'object') return '';
  switch (section) {
    case SECTION_KEYS_FOR_AGGREGATION.worked_examples:
      return [item.title, item.explanation].filter(Boolean).join(' ');
    case SECTION_KEYS_FOR_AGGREGATION.methods_and_procedures:
      return [item.method_name, item.procedure, item.steps, item.step, item.description].filter(Boolean).join(' ');
    case SECTION_KEYS_FOR_AGGREGATION.common_mistakes:
      return [item.mistake, item.correction].filter(Boolean).join(' ');
    case SECTION_KEYS_FOR_AGGREGATION.important_properties:
      return [item.property_name, item.statement, item.property, item.meaning].filter(Boolean).join(' ');
    case SECTION_KEYS_FOR_AGGREGATION.revision_points:
    case SECTION_KEYS_FOR_AGGREGATION.quick_revision_points:
    case SECTION_KEYS_FOR_AGGREGATION.exam_notes:
    case SECTION_KEYS_FOR_AGGREGATION.final_summary:
      return typeof item === 'string' ? item : [item.title, item.text, item.description].filter(Boolean).join(' ');
    default:
      return [item.title, item.term, item.mistake, item.property_name, item.method_name].filter(Boolean).join(' ');
  }
}

function findConceptByNameContained(conceptsMap, conceptName, supportingText) {
  if (!conceptName || !supportingText) return null;
  const cn = String(conceptName).trim();
  if (!cn) return null;

  // Match if concept name appears inside supporting text.
  // Case-insensitive, simple substring.
  if (supportingText.toLowerCase().includes(cn.toLowerCase())) {
    const canon = String(conceptName).trim().toLowerCase();
    // Prefer exact conceptKey match if exists
    if (conceptsMap.has(canon)) return conceptsMap.get(canon);

    // Otherwise fallback: scan values
    for (const [k, v] of conceptsMap.entries()) {
      if (k === canon) return v;
    }
  }

  return null;
}

function buildMatchingConcept(conceptsMap, supportingText) {
  // Iterate concepts and choose first whose concept name appears.
  if (!supportingText) return null;
  const st = supportingText.toLowerCase();

  for (const [canonKey, ko] of conceptsMap.entries()) {
    const name = ko?.concept;
    if (!name) continue;
    if (st.includes(String(name).toLowerCase())) return ko;
  }

  return null;
}


function getAliasesFromItem(section, item) {
  const aliases = [];
  if (!item || typeof item !== 'object') return aliases;

  // best-effort fields
  if (Array.isArray(item.aliases)) aliases.push(...item.aliases);

  // also accept known “term_name” / “name” patterns
  for (const k of ['term_name', 'name', 'known_as']) {
    if (item[k] != null) aliases.push(String(item[k]));
  }

  return uniq(aliases).filter(Boolean);
}

function buildKnowledgeObjects(chapterJson) {
  try {
    if (!isValidChapterJson(chapterJson)) return [];
    const content = chapterJson.content;
    if (!content || typeof content !== 'object') return [];

    // Concept map keyed by canonical concept key (lowercased)
    const map = new Map();

    const ensureConcept = (conceptKey, conceptName) => {
      const canon = String(conceptKey).trim().toLowerCase();
      if (!map.has(canon)) {
        map.set(canon, {
          concept: conceptName ?? conceptKey,
          conceptKey: canon,
          definition: null,
          explanation: null,
          properties: [],
          methods: [],
          workedExamples: [],
          commonMistakes: [],
          revisionPoints: [],
          glossaryMeaning: [],
          examNotes: [],
          relatedTopics: [],
          aliases: [],
        });
      }
      return map.get(canon);
    };

    // ---------------------------
    // PASS 1: create concepts ONLY from concept-defining sections
    // ---------------------------
    const CONCEPT_SECTIONS = [
      SECTION_KEYS_FOR_AGGREGATION.glossary,
      SECTION_KEYS_FOR_AGGREGATION.important_terms_and_definitions,
      SECTION_KEYS_FOR_AGGREGATION.key_concepts,
    ];

    for (const section of CONCEPT_SECTIONS) {
      const list = content[section];
      if (!Array.isArray(list)) continue;

      for (const item of list) {
        const conceptKey = getConceptKeyFromItem(section, item);
        if (!conceptKey) continue;

        const conceptObj = ensureConcept(conceptKey, safeString(conceptKey));

        const aliases = getAliasesFromItem(section, item);
        if (aliases.length) conceptObj.aliases = uniq(conceptObj.aliases.concat(aliases));

        // Aggregate ONLY for concept-defining sections
        switch (section) {
          case SECTION_KEYS_FOR_AGGREGATION.glossary: {
            const meaning = item.meaning;
            if (meaning != null) {
              conceptObj.glossaryMeaning.push({
                meaning,
                term: item.term ?? conceptObj.concept,
              });
            }
            break;
          }
          case SECTION_KEYS_FOR_AGGREGATION.important_terms_and_definitions: {
            if (item.definition != null) conceptObj.definition = item.definition;
            if (item.explanation != null && !conceptObj.explanation) conceptObj.explanation = item.explanation;
            break;
          }
          case SECTION_KEYS_FOR_AGGREGATION.key_concepts: {
            if (item.explanation != null && !conceptObj.explanation) conceptObj.explanation = item.explanation;
            break;
          }
          default:
            break;
        }
      }
    }

    // ---------------------------
    // PASS 2: attach remaining supporting sections to existing concepts
    // ---------------------------

    const SUPPORTING_SECTION_HANDLERS = {
      [SECTION_KEYS_FOR_AGGREGATION.important_properties]: (ko, item) => {
        ko.properties.push({
          property: item.property_name ?? ko.concept,
          statement: item.statement ?? item.property,
          meaning: item.meaning ?? null,
        });
      },
      [SECTION_KEYS_FOR_AGGREGATION.methods_and_procedures]: (ko, item) => {
        ko.methods.push({
          method: item.method_name ?? ko.concept,
          steps: item.steps ?? item.step ?? null,
          methodDetails: item,
        });
      },
      [SECTION_KEYS_FOR_AGGREGATION.worked_examples]: (ko, item) => {
        ko.workedExamples.push({
          title: item.title ?? ko.concept,
          explanation: item.explanation ?? null,
          steps: item.steps ?? null,
        });
      },
      [SECTION_KEYS_FOR_AGGREGATION.common_mistakes]: (ko, item) => {
        ko.commonMistakes.push({
          mistake: item.mistake ?? ko.concept,
          correction: item.correction ?? null,
        });
      },
      // These are not tied to a required strict schema in this file; attach by concept matching when possible
      [SECTION_KEYS_FOR_AGGREGATION.revision_points]: (ko, item) => {
        ko.revisionPoints.push(item);
      },
      [SECTION_KEYS_FOR_AGGREGATION.quick_revision_points]: (ko, item) => {
        ko.revisionPoints.push(item);
      },
      [SECTION_KEYS_FOR_AGGREGATION.exam_notes]: (ko, item) => {
        ko.examNotes.push(item);
      },
      [SECTION_KEYS_FOR_AGGREGATION.final_summary]: (ko, item) => {
        ko.relatedTopics.push(item);
      },
    };

    const SUPPORTING_SECTIONS = [
      SECTION_KEYS_FOR_AGGREGATION.important_properties,
      SECTION_KEYS_FOR_AGGREGATION.methods_and_procedures,
      SECTION_KEYS_FOR_AGGREGATION.worked_examples,
      SECTION_KEYS_FOR_AGGREGREGATION.common_mistakes,
      SECTION_KEYS_FOR_AGGREGATION.revision_points,
      SECTION_KEYS_FOR_AGGREGATION.quick_revision_points,
      SECTION_KEYS_FOR_AGGREGATION.exam_notes,
      SECTION_KEYS_FOR_AGGREGATION.final_summary,
    ];

    for (const section of SUPPORTING_SECTIONS) {
      const list = content[section];
      if (!Array.isArray(list)) continue;

      const handler = SUPPORTING_SECTION_HANDLERS[section];
      if (typeof handler !== 'function') continue;

      for (const item of list) {
        const supportingText = getSupportingTextForItem(section, item);
        const ko = buildMatchingConcept(map, supportingText);
        if (!ko) continue; // If no concept match, do NOT create standalone knowledge objects.
        handler(ko, item);
      }
    }

    // Validation printing (ONLY these 3 outputs)
    const all = Array.from(map.values());
    const functionKO = all.find((k) => k.concept === 'Function');
    const oneOneKO = all.find((k) => k.concept === 'One-One Function');

    console.log(`Total Knowledge Objects built: ${all.length}`);
    console.log(`Function Knowledge Object: ${functionKO ? JSON.stringify(functionKO) : 'null'}`);
    console.log(`One-One Function Knowledge Object: ${oneOneKO ? JSON.stringify(oneOneKO) : 'null'}`);

    return all;
  } catch {
    return [];
  }
}


function normalizeIntent(intent) {
  if (!intent) return null;
  return String(intent).trim().toLowerCase();
}

function inferSupportedIntentsForConcept(ko) {
  if (!ko) return [];

  const intents = [];
  if (ko.definition != null || ko.explanation != null) intents.push("definition");
  if (ko.explanation != null) intents.push("explanation");
  if (Array.isArray(ko.workedExamples) && ko.workedExamples.length) intents.push("examples");
  if (Array.isArray(ko.properties) && ko.properties.length) {
    intents.push("important_points");
    intents.push("properties");
  }
  if (Array.isArray(ko.methods) && ko.methods.length) {
    intents.push("procedure");
    intents.push("steps");
  }
  if (Array.isArray(ko.commonMistakes) && ko.commonMistakes.length) intents.push("mistake");
  if (
    (Array.isArray(ko.revisionPoints) && ko.revisionPoints.length) ||
    (Array.isArray(ko.examNotes) && ko.examNotes.length)
  ) {
    intents.push("revision_notes");
  }

  return intents;
}

function buildSearchIndex(chapterJson) {
  const knowledgeObjects = buildKnowledgeObjects(chapterJson);
  return knowledgeObjects.map((ko) => ({
    topic: ko.concept,
    conceptKey: ko.conceptKey,
    section: "knowledge_object",
    index: 0,
    supportedIntents: inferSupportedIntentsForConcept(ko),
    knowledge: ko,
  }));
}

module.exports = {
  buildSearchIndex,
  buildKnowledgeObjects,
};





# New Educational Tutor Pipeline (No LLM / No RAG)

This document explains the redesigned retrieval and response pipeline.

## Pipeline (Execution Flow)
1. **Intent Detection**: `intentDetector.js` (unchanged)
2. **Entity Extraction**: `entityExtractor.js` (unchanged)
3. **Chapter Selection**: `indexBasedChapterSelector.js`
4. **JSON Loading**: `jsonLoader.js`
5. **FULL Chapter Parsing** (recursive): `jsonParser.js`
   - Extracts **every** nested value into `nodes[]` with:
     - `path`, `parentPath`, `type`, `field`, `name`
     - `text` (string form), `aliases`, `relatedTopics`
6. **Ranked Search Across All Nodes**: `searchService.js`
   - Deterministic scoring using:
     - exact/substring matches
     - alias/related-topic literal matches
     - intent-specific type boosting
     - token overlap
     - path-depth preference
   - Returns `rankedResults[]` and `top`.
7. **Intent-based Response Building**: `responseBuilder.js` (NEW)
   - Produces payloads for:
     - definition, explanation, comparison, examples,
     - worked_examples, important_points, revision_notes,
     - formula, properties, applications, summary
8. **Backward-compatible Formatting**: `responseFormatter.js`
   - Keeps legacy Flutter payload fields.

## Response Contract
- Existing fields preserved:
  - `topicName`, `definition`, `studyMaterial`, `importantPoints`,
    `workedExamples`, `revisionNotes`, `relatedTopics`
- Extended fields may be included by responseBuilder, e.g. `comparison`, `formulas`, `properties`, `applications`, `summary`.

## Notes
- No embeddings/vector DB/RAG/LLM are used.
- Parsing is schema-agnostic and recursive.


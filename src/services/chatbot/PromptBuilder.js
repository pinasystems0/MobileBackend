/**
 * PromptBuilder
 * --------------
 * Builds a prompt that forces the LLM to answer ONLY from supplied curriculum JSON.
 */

function stableStringify(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function buildCurriculumBlock(retrievedObjects) {
  const arr = Array.isArray(retrievedObjects) ? retrievedObjects : [];
  // Keep complete curriculum objects, never summarize or modify.
  return arr
    .map((item, idx) => {
      const label = `CURRICULUM_OBJECT_${idx + 1}`;
      const concept = item?.concept ?? null;
      const score = item?.score ?? null;
      const curriculumObject = item?.curriculumObject;

      return `${label} (relevance):
concept: ${stableStringify(concept)}
score: ${stableStringify(score)}
curriculumObject:
${stableStringify(curriculumObject)}`;
    })
    .join('\n\n');
}

function PromptBuilder({ studentProfile, chapter, retrievedObjects, userQuestion }) {
  const student = studentProfile ? stableStringify(studentProfile) : '{}';
  const curriculum = buildCurriculumBlock(retrievedObjects);
  const chapterMeta = chapter ? stableStringify(chapter) : '{}';

  const prompt = `You are an educational tutor.

STUDENT_PROFILE:
${student}

CHAPTER:
${chapterMeta}

USER_QUESTION:
${userQuestion}

RETRIEVED_CONTEXT_WINDOW (Top 3–5 objects, answer source; you MUST use only this):
${curriculum || '[No curriculum objects retrieved]'}

INSTRUCTIONS:
1) Answer ONLY using the supplied curriculumObject JSON inside RETRIEVED_CONTEXT_WINDOW.
2) Never hallucinate facts or invent missing information.
3) If the answer is not present in the current syllabus (i.e., not contained in the supplied curriculumObject blocks), respond with exactly:
   "This information is not available in the current syllabus."
4) Preserve formulas, symbols, and examples exactly as they appear in the curriculum objects.
5) Output should be plain text.
`;

  return prompt;
}

module.exports = {
  PromptBuilder,
};


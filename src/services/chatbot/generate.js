'use strict';

const express = require('express');
const axios = require('axios');
const auth = require('../middleware/auth');
const ContentMaster = require('../models/contentMaster.model');
const StudentProfile = require('../models/studentProfile');
const StudentTimetable = require('../models/studentTimetable');
const TeacherStep2Profile = require('../models/teacherStep2Profile');
const TeacherStep3Levels = require('../models/teacherStep3Levels');
const TeacherStep4Subjects = require('../models/teacherStep4Subjects');
const GenerateOutput = require('../models/GenerateOutput');
const { resolveModel } = require('../utils/modelResolver');
const { sendGenerationCompletedEmail } = require('../utils/emailService');

const router = express.Router();

const DAY_MAP = { MON: 'monday', TUE: 'tuesday', WED: 'wednesday', THU: 'thursday', FRI: 'friday', SAT: 'saturday', SUN: 'sunday' };
const TYPE_MAP = { CLASS: 'class', HOBBY: 'hobby', SPORTS: 'sports', 'SELF STUDY': 'selfStudy', COACHING: 'selfStudy', TUITION: 'selfStudy' };

function normalizeRole(user) {
  return String(user?.category || user?.role || '').trim();
}

function requireGenerateRole(req, res, next) {
  const role = normalizeRole(req.user);
  if (role === 'Student' || role === 'Teacher') return next();
  return res.status(403).json({ success: false, message: 'Generate is available only for Student and Teacher users.' });
}

function estimateTokens(text = '') {
  return Math.ceil(String(text).length / 4);
}

function getStrictCompletionRules(params = {}) {
  return `
STRICT COMPLETION RULES:
- You are a content generation engine, not a chat assistant.
- Generate the complete requested output in this single response.
- Never ask for confirmation.
- Never say "continued in next response".
- Never say "would you like me to continue".
- Never write placeholders like "continue similarly", "remaining questions will cover", "questions omitted", or "more questions follow".
- If the user asks for a fixed count, generate exactly that count.
- If generating questions, number every question fully.
- Do not provide the answer key until all questions are completed.
- Do not stop early.
- The response is incomplete unless Question 100 and the full answer key are present.
`;
}

function compactContent(items) {
  return items.map((x) => ({
    _id: x._id,
    title: x.title,
    description: x.description,
    content_type: x.content_type,
    board: x.board,
    class: x.class,
    stream: x.stream,
    subject_name: x.subject_name,
    coverage: x.coverage,
    tags: x.tags,
  }));
}

function boardVariants(board = '') {
  const b = String(board).trim();
  const upper = b.toUpperCase();
  const variants = [b, upper, 'Both', 'Other'];
  if (upper === 'STATE BOARD') variants.push('MSBSHSE');
  return [...new Set(variants.filter(Boolean))];
}

function classVariants(standard = '') {
  const raw = String(standard || '').trim();
  const n = raw.replace(/^class\s*/i, '');
  const roman = {
    '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V', '6': 'VI',
    '7': 'VII', '8': 'VIII', '9': 'IX', '10': 'X', '11': 'XI', '12': 'XII',
  }[n];
  return [...new Set([raw, n, roman, `Class ${n}`, 'All'].filter(Boolean))];
}

async function fetchSyllabusContent({ board, standard, stream, subject, chapter, contentType }) {
  const filter = {
    is_active: true,
    board: { $in: boardVariants(board) },
    class: { $in: classVariants(standard) },
  };

  if (stream) filter.$or = [{ stream: String(stream).toLowerCase() }, { stream: 'all' }, { stream: null }];
  if (subject && subject !== 'All') filter.subject_name = { $regex: subject, $options: 'i' };

  if (contentType === 'study') {
    filter.content_type = { $in: ['textbook', 'guide', 'class_notes', 'revision_sheet', 'reference_book', 'other'] };
  }
  if (contentType === 'test') {
    filter.content_type = { $in: ['question_bank', 'sample_paper', 'exam_guide', 'worksheet', 'other'] };
  }

  if (chapter && chapter !== 'All') {
    filter.$and = [
      ...(filter.$and || []),
      {
        $or: [
          { 'coverage.chapter_name': { $regex: chapter, $options: 'i' } },
          { 'coverage.unit_name': { $regex: chapter, $options: 'i' } },
          { 'coverage.topics': { $regex: chapter, $options: 'i' } },
          { tags: { $regex: chapter, $options: 'i' } },
          { title: { $regex: chapter, $options: 'i' } },
          { description: { $regex: chapter, $options: 'i' } },
        ],
      },
    ];
  }

  return ContentMaster.find(filter).sort({ is_featured: -1, sort_order: 1, createdAt: -1 }).limit(8).lean();
}

async function callTextModel(modelConfig, prompt, { temperature = 0.7, maxTokens = 1400 } = {}) {
  const { apiKey, endpoint, modelIdentifier, apiType } = modelConfig;

  if (apiType === 'local' && endpoint && endpoint.includes('11434')) {
    const r = await axios.post(endpoint, {
      model: modelConfig.doc?.version || modelIdentifier || 'gemma3:1b',
      messages: [{ role: 'user', content: prompt }],
      temperature,
      stream: false,
      options: { num_predict: maxTokens },
    }, { headers: { 'Content-Type': 'application/json' } });
    return { output: r.data?.message?.content || '', inputTokens: r.data?.prompt_eval_count || estimateTokens(prompt), outputTokens: r.data?.eval_count || 0 };
  }

  if (modelIdentifier === 'deepseek-chat' || modelIdentifier.startsWith('deepseek')) {
    if (!apiKey) throw new Error('DeepSeek API key missing in llm_limits_master.');
    const r = await axios.post(endpoint, {
      model: 'deepseek-chat', messages: [{ role: 'user', content: prompt }], temperature, max_tokens: maxTokens, stream: false,
    }, { headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` } });
    const c = r.data?.choices?.[0];
    return { output: c?.message?.content || '', inputTokens: r.data?.usage?.prompt_tokens || estimateTokens(prompt), outputTokens: r.data?.usage?.completion_tokens || estimateTokens(c?.message?.content || '') };
  }

  if (modelIdentifier === 'mistral-small-latest' || modelIdentifier.startsWith('mistral')) {
    if (!apiKey) {
      throw new Error('Mistral API key missing in llm_limits_master.');
    }
  
    const r = await axios.post(
      endpoint,
      {
        model: modelIdentifier,
        messages: [{ role: 'user', content: prompt }],
        temperature,
        max_tokens: maxTokens,
        stream: false,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
      }
    );
  
    const c = r.data?.choices?.[0];
  
    return {
      output: c?.message?.content || '',
      inputTokens: r.data?.usage?.prompt_tokens || estimateTokens(prompt),
      outputTokens:
        r.data?.usage?.completion_tokens ||
        estimateTokens(c?.message?.content || ''),
    };
  }

  if (
    modelIdentifier === 'gpt-5.4-mini' ||
    modelIdentifier.startsWith('gpt-')
  ) {
    if (!apiKey) {
      throw new Error('OpenAI API key missing in llm_limits_master.');
    }
  
    console.log('[Generate] Calling OpenAI:', {
      model: modelIdentifier,
      endpoint,
      temperature,
      maxTokens,
      apiKeyPresent: !!apiKey,
    });
  
    try {
      const r = await axios.post(
        endpoint,
        {
          model: modelIdentifier,
          messages: [
            {
              role: 'user',
              content: prompt,
            },
          ],
          temperature,
          max_completion_tokens: maxTokens,
          stream: false,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
        }
      );
  
      const c = r.data?.choices?.[0];
      const output = c?.message?.content || '';
  
      return {
        output,
        inputTokens:
          r.data?.usage?.prompt_tokens ||
          estimateTokens(prompt),
  
        outputTokens:
          r.data?.usage?.completion_tokens ||
          estimateTokens(output),
      };
    } catch (err) {
      console.error('[Generate] OpenAI error:', {
        status: err.response?.status,
        data: err.response?.data,
        message: err.message,
      });
  
      throw new Error(
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'OpenAI request failed'
      );
    }
  }

  if (
    apiType === 'local' &&
    modelIdentifier === 'batiai/llama4-scout:iq3-ollama-local'
  ) {
    console.log('[Generate] Calling local Ollama Llama Scout:', {
      model: 'batiai/llama4-scout:iq3',
      endpoint,
      temperature,
      maxTokens,
    });
  
    try {
      const r = await axios.post(
        endpoint,
        {
          model: 'batiai/llama4-scout:iq3',
          messages: [{ role: 'user', content: prompt }],
          temperature,
          stream: false,
          options: {
            num_predict: maxTokens,
          },
        }
      );
    
      return {
        output: r.data?.message?.content || '',
        inputTokens:
          r.data?.prompt_eval_count ||
          estimateTokens(prompt),
        outputTokens:
          r.data?.eval_count ||
          estimateTokens(r.data?.message?.content || ''),
      };
    } catch (err) {
      console.error(
        '[LLAMA4 SCOUT ERROR]',
        err.response?.status,
        err.response?.data || err.message
      );
    
      throw err;
    }
  
    return {
      output: r.data?.message?.content || '',
      inputTokens: r.data?.prompt_eval_count || estimateTokens(prompt),
      outputTokens:
        r.data?.eval_count ||
        estimateTokens(r.data?.message?.content || ''),
    };
  }

  if (
    modelIdentifier &&
    (modelIdentifier.startsWith('gemini-') || modelIdentifier === 'google-gemini')
  ) {
    if (!apiKey) throw new Error('Gemini API key missing in llm_limits_master.');
    const url = endpoint.includes('?') ? `${endpoint}&key=${apiKey}` : `${endpoint}?key=${apiKey}`;
    const r = await axios.post(url, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    }, { headers: { 'Content-Type': 'application/json' } });
    const out = r.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return { output: out, inputTokens: r.data?.usageMetadata?.promptTokenCount || estimateTokens(prompt), outputTokens: r.data?.usageMetadata?.candidatesTokenCount || estimateTokens(out) };
  }

  throw new Error(`Unsupported text modelIdentifier "${modelIdentifier}". Add support in routes/generate.js or use deepseek/gemini/ollama text model.`);
}

function buildStudentPrompt({ context, params, matchedContent }) {
  const syllabusText = matchedContent.length
    ? JSON.stringify(compactContent(matchedContent), null, 2)
    : 'No exact content_master match found. Use the student details and general syllabus knowledge, but clearly mention that no matching DB syllabus record was found.';

  const typeInstruction = params.contentMode === 'test'
    ? `Create an exam/test. Include ${params.questionTypes?.join(', ') || 'MCQ'} questions, answer key, and short explanations. Test type: ${params.testType || 'Semester'}. Open book: ${params.openBook ? 'Yes' : 'No'}.`
    : 'Create clear study material with overview, key concepts, formulas/definitions, examples, and quick revision points.';

  return `You are Arthum AI's student content generator. Generate content strictly for the student's selected board/class/subject/chapter using the syllabus/context below.

  ${getStrictCompletionRules(params)}

STUDENT CONTEXT:
Class/Standard: ${context.standard}
Board: ${context.board}
Stream: ${context.stream || 'N/A'}
Career goals: ${context.careerGoals || 'N/A'}
Timetable: ${JSON.stringify(context.timetable || {})}

REQUEST:
Subject: ${params.subject}
Chapter: ${params.chapter}
Content type: ${params.contentMode}
${typeInstruction}
Additional instructions: ${params.additionalInstructions || 'None'}

SYLLABUS / CONTENT_MASTER MATCHES FROM DB:
${syllabusText}

Return a well-structured, student-friendly output. Do not fabricate DB records. If DB match is weak, still generate helpful content and mention assumptions briefly.`;
}

function buildTeacherPrompt({ context, params }) {
  const contentLabels = {
    lesson_plan: 'Lesson Plan', question_paper: 'Question Paper', worksheet: 'Worksheet', assessment: 'Assessment', revision_notes: 'Revision Notes', ppt_outline: 'PPT Outline',
  };
  return `You are Arthum AI's teacher content generator. Create classroom-ready teaching content.

TEACHER CONTEXT:
Teacher types: ${(context.teacherTypes || []).join(', ') || 'N/A'}
Teaching mode: ${(context.teachingMode || []).join(', ') || 'N/A'}
Languages: ${(context.languages || []).join(', ') || 'N/A'}
Boards: ${(context.boards || []).join(', ') || 'N/A'}
Location: ${context.location?.city || ''} ${context.location?.state || ''} ${context.location?.pincode || ''}
Institutions: ${(context.institutions || []).join(', ') || 'N/A'}
Education levels: ${(context.educationLevels || []).join(', ') || 'N/A'}
Classes taught: ${(context.classes || []).join(', ') || 'N/A'}
Subjects taught: ${(context.subjects || []).join(', ') || 'N/A'}

REQUEST:
Class / Standard: ${params.selectedClass}
Subject: ${params.subject}
Chapter / Topic: ${params.chapter}
Content Type: ${contentLabels[params.contentType] || params.contentType}
Teaching Goal: ${params.teachingGoal || 'N/A'}
Difficulty: ${params.difficultyLevel || 'Not set'}
Question Types: ${(params.questionTypes || []).join(', ') || 'Not applicable'}
Marks Distribution: ${params.marksDistribution || 'N/A'}
Additional Instructions: ${params.additionalInstructions || 'None'}

Return a polished, directly usable teacher resource. For question papers/assessments, include marks, answer key, and difficulty distribution.`;
}

function timetableToDocs(timetable = {}, userId) {
  const grouped = {};
  Object.entries(timetable || {}).forEach(([key, val]) => {
    const [rawType, rawDay] = key.split('-');
    const timetableType = TYPE_MAP[rawType] || 'class';
    const day = DAY_MAP[rawDay] || null;
    if (!day) return;
    if (!grouped[timetableType]) grouped[timetableType] = { userId, timetableType };
    const lectures = Array.isArray(val?.lectures) ? val.lectures : [];
    grouped[timetableType][day] = {};
    for (let i = 0; i < Math.min(15, lectures.length); i++) grouped[timetableType][day][`slot${i + 1}`] = lectures[i];
  });
  return Object.values(grouped);
}

async function saveStudentContext(user, context = {}) {
  const userId = user._id;

  const update = {
    userId,
    email: user.email,
    board: context.board,
    standard: context.standard || null,
    stream: context.stream || null,
  };

  await StudentProfile.findOneAndUpdate(
    { userId },
    { $set: update },
    { upsert: true, new: true, runValidators: true }
  );

  const docs = timetableToDocs(context.timetable, userId);
  for (const doc of docs) {
    await StudentTimetable.findOneAndUpdate(
      { userId, timetableType: doc.timetableType },
      { $set: doc },
      { upsert: true, new: true }
    );
  }
}

async function loadStudentContext(user) {
  const userId = user._id;
  const profile = await StudentProfile.findOne({ userId }).lean();
  return {
    standard: profile?.standard || '', board: profile?.board || '', stream: profile?.stream || '', careerGoals: user.careerTarget || '', timetable: {},
  };
}

async function saveTeacherContext(user, context = {}) {
  const userId = user._id;
  await TeacherStep2Profile.findOneAndUpdate({ userId }, { $set: {
    userId, email: user.email,
    teacherTypes: context.teacherTypes || [], teachingMode: context.teachingMode || [], languages: context.languages || [],
    location: context.location || {}, institutions: context.institutions || [], boards: context.boards || [],
  } }, { upsert: true, new: true, runValidators: true });

  await TeacherStep3Levels.findOneAndUpdate({ userId }, { $set: {
    userId, email: user.email,
    educationLevels: context.educationLevels || [], classes: context.classes || [], classesByLevel: context.classesByLevel || {},
    stepCompleted: true, isSkipped: false, stepCompletedAt: new Date(), profileCompletion: 100, status: 'active', lastUpdatedBy: 'user', version: 1,
  } }, { upsert: true, new: true, runValidators: true });

  await TeacherStep4Subjects.findOneAndUpdate({ userId }, { $set: {
    userId, email: user.email, subjects: context.subjects || [], totalSubjects: (context.subjects || []).length,
    stepCompleted: true, isSkipped: false, status: 'active',
  } }, { upsert: true, new: true, runValidators: true });
}

async function loadTeacherContext(user) {
  const userId = user._id;
  const [step2, step3, step4] = await Promise.all([
    TeacherStep2Profile.findOne({ userId }).lean(), TeacherStep3Levels.findOne({ userId }).lean(), TeacherStep4Subjects.findOne({ userId }).lean(),
  ]);
  return {
    teacherTypes: step2?.teacherTypes || [], teachingMode: step2?.teachingMode || [], languages: step2?.languages || [], boards: step2?.boards || [],
    location: step2?.location || {}, institutions: step2?.institutions || [],
    educationLevels: step3?.educationLevels || [], classes: step3?.classes || [], classesByLevel: step3?.classesByLevel || {},
    subjects: step4?.subjects || [], selectedClass: step3?.classes?.[0] || '', teachingGoal: '',
  };
}

router.get('/context', auth, requireGenerateRole, async (req, res) => {
  try {
    const role = normalizeRole(req.user);
    const context = role === 'Student' ? await loadStudentContext(req.user) : await loadTeacherContext(req.user);
    return res.json({ success: true, role, context });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

router.post('/context', auth, requireGenerateRole, async (req, res) => {
  try {
    const role = normalizeRole(req.user);
    const context = req.body?.context || {};
    if (role === 'Student') await saveStudentContext(req.user, context);
    else await saveTeacherContext(req.user, context);
    return res.json({ success: true, role, context });
  } catch (e) {
    return res.status(400).json({ success: false, message: e.message });
  }
});

router.post('/', auth, requireGenerateRole, async (req, res) => {
  let savedError = null;
  try {
    const role = normalizeRole(req.user);
    const { studentContext = {}, teacherContext = {}, params = {} } = req.body || {};

    if (role === 'Student') await saveStudentContext(req.user, studentContext);
    if (role === 'Teacher') await saveTeacherContext(req.user, teacherContext);

    let prompt;
    let matchedContent = [];
    if (role === 'Student') {
      if (!studentContext.board || !studentContext.standard) return res.status(400).json({ success: false, message: 'Student board and standard are required.' });
      if (!['study', 'test'].includes(params.contentMode)) return res.status(400).json({ success: false, message: 'contentMode must be study or test.' });
      matchedContent = await fetchSyllabusContent({
        board: studentContext.board, standard: studentContext.standard, stream: studentContext.stream,
        subject: params.subject, chapter: params.chapter, contentType: params.contentMode,
      });
      prompt = buildStudentPrompt({ context: studentContext, params, matchedContent });
    } else {
      if (!params.subject || !params.selectedClass || !params.chapter) return res.status(400).json({ success: false, message: 'Teacher subject, class and chapter are required.' });
      prompt = buildTeacherPrompt({ context: teacherContext, params });
    }

    let modelConfig;
    try {
      modelConfig = await resolveModel('text', 'text');

      console.log("[Generate] Selected model:", {
        modelIdentifier: modelConfig.modelIdentifier,
        llmName: modelConfig.llmName,
        companyName: modelConfig.companyName,
        apiType: modelConfig.apiType,
        endpoint: modelConfig.endpoint,
        preference: modelConfig.preference,
        maxTokensRequested: params.maxTokens,
      });
    } catch (e) {
      return res.status(503).json({ success: false, message: e.message });
    }

    const { output, inputTokens, outputTokens } = await callTextModel(modelConfig, prompt, {
      temperature: Number(params.temperature) || 0.7,
      maxTokens: Number(params.maxTokens) || 50000,
    });

    const questionCount =
      (output.match(/^\s*\d+\./gm) || []).length +
      (output.match(/^\s*Q\d+\./gim) || []).length;

    const containsContinuation =
      /continue similarly|continued in next response|would you like me to continue|would you like me to proceed|remaining questions will cover|questions omitted|more questions follow/i.test(output);

    console.log("[Generate] Output validation:", {
      questionCount,
      containsContinuation,
      outputChars: output.length,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
    });

    const doc = await GenerateOutput.create({
      userId: req.user._id, email: req.user.email, role,
      requestType: role === 'Student' ? 'student_generate' : 'teacher_generate',
      subject: params.subject || 'All', chapter: params.chapter || 'All', contentType: params.contentMode || params.contentType,
      studentContext: role === 'Student' ? studentContext : undefined,
      teacherContext: role === 'Teacher' ? teacherContext : undefined,
      parameters: params,
      matchedSyllabusContent: matchedContent.map(x => x._id),
      matchedSyllabusSnapshot: compactContent(matchedContent),
      prompt, output,
      model: { modelIdentifier: modelConfig.modelIdentifier, llmName: modelConfig.llmName, companyName: modelConfig.companyName, apiType: modelConfig.apiType },
      usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
      status: 'completed',
    });

    sendGenerationCompletedEmail({
      email: req.user.email,
      userName: req.user.name,
      contentType:
        role === "Student"
          ? params.contentMode
          : params.contentType,
      subject: params.subject,
      chapter: params.chapter,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      remainingBalance:
        req.user.balance ?? null,
      createdAt: new Date(),
    }).catch((e) =>
      console.error(
        "sendGenerationCompletedEmail failed:",
        e
      )
    );

    return res.json({ success: true, id: doc._id, output, matchedContent: compactContent(matchedContent), model: doc.model, usage: doc.usage });
  } catch (e) {
    savedError = e;
    try {
      await GenerateOutput.create({
        userId: req.user?._id, email: req.user?.email, role: normalizeRole(req.user) || 'Student', requestType: 'student_generate',
        contentType: req.body?.params?.contentMode || req.body?.params?.contentType || 'unknown', parameters: req.body?.params || {}, output: '', status: 'error', errorMessage: e.message,
      });
    } catch {}
    return res.status(500).json({ success: false, message: savedError.message });
  }
});

router.get('/history', auth, requireGenerateRole, async (req, res) => {
  try {
    const page = Math.max(Number(req.query.page || 1), 1);
    const limit = Math.min(Math.max(Number(req.query.limit || 10), 1), 50);
    const filter = { userId: req.user._id };
    const total = await GenerateOutput.countDocuments(filter);
    const data = await GenerateOutput.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
    return res.json({ success: true, data, total, page, pages: Math.ceil(total / limit) });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

module.exports = router;

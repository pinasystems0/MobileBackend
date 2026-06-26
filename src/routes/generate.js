const express = require('express');
const axios = require('axios');
const mongoose = require('mongoose');

const router = express.Router();

const LlmLimitsMaster = require("../models/llmLimitsMaster.model");

const {
  authenticateToken,
} = require('../utils/auth');

const fetchUserRole =
  require('../middleware/fetchUserRole');

const GenerateOutput =
  require('../models/GenerateOutput');

const { sendGenerationCompletedEmail } = require('../utils/emailService');

const NotificationService = require('../services/NotificationService');


const StudentProfile =
  require('../models/studentProfile');

const StudentTimetable =
  require('../models/studentTimetable');


function getContentMasterCollection() {
  // Uses SAME connected mongoose instance (MongoDB is already connected in server.js)
  return mongoose.connection?.collection?.('content_master');
}

function safeString(v) {
  return typeof v === 'string' ? v : (v === null || v === undefined ? '' : String(v));
}

function buildSyllabusMatchText(doc) {
  // Best-effort extraction without changing schemas.
  // content_master documents may have different key names, so try common ones.
  const candidates = [
    doc?.content,
    doc?.text,
    doc?.description,
    doc?.summary,
    doc?.body,
    doc?.details,
    doc?.chapter_content,
  ];

  const joined = candidates
    .map((x) => safeString(x).trim())
    .filter(Boolean)
    .join('\n\n');

  return joined || '';
}



// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// HELPERS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function estimateTokens(text = '') {

  return Math.ceil(
    String(text).length / 4,
  );
}

function normalizeRole(user) {

  return String(

    user?.category ||
    user?.role ||
    ''

  ).trim();
}

function requireGenerateRole(
  req,
  res,
  next,
) {

  const role =
    normalizeRole(
      req.appUser,
    );

  if (
    role.toLowerCase() === 'student' ||
    role.toLowerCase() === 'teacher'
  ) {
    return next();
  }

  return res.status(403).json({

    success: false,

    message:
      'Only Student or Teacher allowed.',
  });
}


function buildPrompt({

  studentContext,
  teacherContext,
  params,
  syllabusContentText,
  promptText,
  isTeacher,
}) {

  if (isTeacher) {
    return `

You are PINA AI.

Generate educational content.

━━━━━━━━━━━━━━━━━━

TEACHER DETAILS

Class:
${teacherContext?.selectedClass || teacherContext?.standard || 'Unknown'}

Board:
${teacherContext?.boards?.[0] || teacherContext?.board || 'Unknown'}

Teaching Goal:
${teacherContext?.teachingGoal || params?.teachingGoal || 'None'}

━━━━━━━━━━━━━━━━━━

CONTENT DETAILS

Subject:
${params.subject}

Chapter:
${params.chapter}

Content Type:
${params.contentType}

Difficulty Level:
${params.difficultyLevel || 'None'}

Question Types:
${(params.questionTypes || []).join(', ')}

━━━━━━━━━━━━━━━━━━

SYLLABUS CONTEXT (from content_master)

${syllabusContentText || 'No relevant syllabus content found.'}

━━━━━━━━━━━━━━━━━━

USER EXTRA INSTRUCTION

${promptText || 'Generate teacher-friendly classroom content.'}

━━━━━━━━━━━━━━━━━━

Generate a high-quality teacher-oriented classroom output.

`;
  }

  return `

You are PINA AI.

Generate educational content.


━━━━━━━━━━━━━━━━━━

STUDENT DETAILS

Class:
${studentContext?.standard || 'Unknown'}

Board:
${studentContext?.board || 'Unknown'}

Career Goals:
${studentContext?.careerGoals || 'None'}

━━━━━━━━━━━━━━━━━━

CONTENT DETAILS

Subject:
${params.subject}

Chapter:
${params.chapter}

Content Type:
${params.contentType}

Test Type:
${params.testType || 'None'}

Open Book:
${params.openBook ? 'Yes' : 'No'}

Question Types:
${(params.questionTypes || []).join(', ')}

━━━━━━━━━━━━━━━━━━

SYLLABUS CONTEXT (from content_master)

${syllabusContentText || 'No relevant syllabus content found.'}

━━━━━━━━━━━━━━━━━━

USER EXTRA INSTRUCTION

${promptText || 'Generate detailed educational content.'}

━━━━━━━━━━━━━━━━━━

Generate a high-quality, student-friendly answer.

`;
}




// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// CONTEXT
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━

router.get(

  '/context',

  authenticateToken,

  fetchUserRole,

  requireGenerateRole,

  async (req, res) => {

    try {

      const profile =
        await StudentProfile
          .findOne({

            userId:
              req.userId,
          })

          .lean();

      const timetable =
        await StudentTimetable
          .find({

            userId:
              req.userId,
          })

          .lean();

      return res.json({

        success: true,

        role: 'Student',

        context: {

          standard:
            profile?.standard ||
            '',

          board:
            profile?.board ||
            '',

          stream:
            profile?.stream ||
            '',

          careerGoals:
            profile?.careerGoals ||
            '',

          timetable,
        },
      });

    } catch (e) {

      return res.status(500).json({

        success: false,

        message: e.message,
      });
    }
  }
);



// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// GENERATE
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━

router.post(

  '/',

  authenticateToken,

  fetchUserRole,

  requireGenerateRole,

  async (req, res) => {

    try {

      const {
        studentContext,
        teacherContext,
        params,
      } = req.body;




      const role = normalizeRole(req.appUser);
      const isTeacher = role.toLowerCase() === 'teacher';
      const activeContext =
        isTeacher ? teacherContext : studentContext;

      // VALIDATION

      if (!activeContext) {

        return res.status(400).json({

          success: false,

          message:
            isTeacher
              ? 'teacherContext required'
              : 'studentContext required',
        });
      }


      if (!params) {

        return res.status(400).json({

          success: false,

          message:
            'params required',
        });
      }



      // PROMPT

      // SYLLABUS MATCH (content_master)
      const contentCollection = getContentMasterCollection();
      if (!contentCollection) {
        return res.status(500).json({
          success: false,
          message: 'Mongo collection content_master not available.',
        });
      }

      const board = safeString(
        activeContext?.board ||
        activeContext?.boards?.[0] ||
        params?.board
      );

      const standard = safeString(
        activeContext?.standard ||
        activeContext?.class ||
        activeContext?.selectedClass ||
        params?.class
      );

      const classKey = standard;
      const subjectName = safeString(params?.subject_name || params?.subject);
      const chapter = safeString(params?.chapter);

      const syllabusQuery = {
        ...(board ? { board } : {}),
        ...(classKey ? { class: classKey } : {}),
        ...(subjectName ? { subject_name: subjectName } : {}),
        ...(chapter ? { chapter } : {}),
      };

      const syllabusDocs = await contentCollection
        .find(syllabusQuery)
        .limit(6)
        .toArray();

      const syllabusContentText = syllabusDocs
        .map((d) => buildSyllabusMatchText(d))
        .filter(Boolean)
        .join('\n\n---\n\n');

      const promptText = safeString(req.body?.prompt);

      // PROMPT
      const finalPrompt = buildPrompt({
        studentContext: activeContext,
        teacherContext: activeContext,
        params,
        syllabusContentText,
        promptText,
        isTeacher,
      });


      // 🔥 Fetch ALL text→text models sorted by preference
      const models = await LlmLimitsMaster
        .find({
          "conversionType.from": "text",
          "conversionType.to": "text",
          isActive: true
        })
        .select("+apiKeyEncrypted")
        .sort({ preference: -1 });

      let aiResponse = null;
      let selectedModel = null;
      let lastError = null;

      for (const model of models) {
        try {
          let apiKey = null;

          try {
            apiKey = model.getApiKey();
          } catch (_) {}
          
          const endpoint = model.apiConfig?.endpoint || "";

          // Check if endpoint supports chat/completions format
          const isChatCompletion =
            endpoint.includes("/chat/completions") ||
            endpoint.includes("/messages");

          if (!isChatCompletion) {
            console.log(
              `⚠️ SKIPPING ${model.modelIdentifier}: not a chat completion endpoint`
            );
            continue;
          }

          console.log(
            "🔥 TRYING MODEL:",
            model.modelIdentifier
          );

          aiResponse = await axios.post(
            endpoint,
            {
              model: model.modelIdentifier,
              messages: [
                {
                  role: "user",
                  content: finalPrompt
                }
              ],
              temperature: params.temperature || 0.7,
              max_tokens: params.maxTokens || 1600
            },
            {
              headers: {
                ...model.apiConfig.headers,
                ...(apiKey
                  ? {
                      Authorization: `Bearer ${apiKey}`
                    }
                  : {})
              },
              timeout: 90000,
            }
          );

          // ✅ SUCCESS - got response
          selectedModel = model;
          console.log(
            "✅ SUCCESS MODEL:",
            model.modelIdentifier
          );
          break;

        } catch (err) {
          lastError = err;
          console.log(
            `❌ MODEL FAILED: ${model.modelIdentifier}`,
            err.message
          );
          continue;
        }
      }

      if (!aiResponse || !selectedModel) {
        return res.status(500).json({
          success: false,
          message: lastError?.message || "All text→text models failed"
        });
      }

      const output =
        aiResponse.data?.choices?.[0]
          ?.message?.content ||
        aiResponse.data?.output ||
        aiResponse.data?.content ||
        aiResponse.data?.response ||
        aiResponse.data?.text ||
        '';




      // SAVE

      const saved =
        await GenerateOutput.create({

          userId:
            req.userId,

          email:
            req.userEmail,

          role:
            isTeacher ? 'Teacher' : 'Student',

          requestType:
            isTeacher ? 'teacher_generate' : 'student_generate',

          subject:
            params.subject,

          chapter:
            params.chapter,

          contentType:
            params.contentType,

          studentContext:
            isTeacher ? undefined : studentContext,

          teacherContext:
            isTeacher ? teacherContext : undefined,

          parameters:
            params,

          prompt:
            finalPrompt,


          output,

          usage: {

            inputTokens:
              estimateTokens(
                finalPrompt,
              ),

            outputTokens:
              estimateTokens(
                output,
              ),

            totalTokens:

              estimateTokens(
                finalPrompt,
              ) +

              estimateTokens(
                output,
              ),
          },

          status:
            'completed',
        });



      // Send generation completion email (never block generation response)
      try {
        if (
          saved &&
          saved.status === 'completed' &&
          saved._id
        ) {
          let remainingBalance;

          try {
            // Best-effort: user balance stored in users.balance
            // Note: we avoid failing generation if user lookup fails.
            const User = require('../models/User');
            const user = await User.findById(saved.userId).lean();
            remainingBalance = user && user.balance !== undefined ? user.balance : undefined;
          } catch (_) {
            remainingBalance = undefined;
          }

          await sendGenerationCompletedEmail({

            email: req.userEmail,
            userName: req.appUser?.name || 'User',
            contentType: params.contentType,
            subject: params.subject,
            chapter: params.chapter,
            inputTokens: saved.usage?.inputTokens,
            outputTokens: saved.usage?.outputTokens,
            totalTokens: saved.usage?.totalTokens,
            remainingBalance,
            createdAt: saved.createdAt,
          });

          console.log('[GENERATE_EMAIL] Email sent successfully');
        }
      } catch (emailErr) {
        console.error('[GENERATE_EMAIL] Email failed:', emailErr?.message || emailErr);
      }

      // Send generation completion push notification (never block generation response)
      try {
        if (saved && saved._id) {
          const outputId = saved._id.toString();
          const requestType = saved.requestType;
          const screen = saved.requestType; // matches existing screen route identifiers

          const templateCode = isTeacher
            ? 'GENERATION_COMPLETE_TEACHER'
            : 'GENERATION_COMPLETE_STUDENT';

          await NotificationService.sendTemplate(
            templateCode,
            req.userEmail,
            {
              outputId,
              requestType,
              screen,
            }
          );
        }
      } catch (notifErr) {
        console.error('[GENERATE_PUSH] Notification failed:', notifErr?.message || notifErr);
      }

      return res.json({

        success: true,

        id:
          saved._id,

        output,

        usage:
          saved.usage,
      });


    } catch (e) {

      console.error(
        'GENERATE ERROR:',
        e,
      );

      return res.status(500).json({

        success: false,

        message:
          e.message ||
          'Generation failed',
      });
    }
  }
);



// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// HISTORY
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━

router.get(

  '/output/:outputId',

  authenticateToken,

  fetchUserRole,

  requireGenerateRole,

  async (req, res) => {

    try {

      const { outputId } = req.params;

      if (!outputId || !mongoose.Types.ObjectId.isValid(outputId)) {

        return res.status(400).json({

          success: false,

          message: 'Invalid outputId',

        });

      }

      const record = await GenerateOutput.findById(outputId).lean();

      if (!record) {

        return res.status(404).json({

          success: false,

          message: 'Output not found',

        });

      }

      // Enforce ownership

      if (String(record.userId) !== String(req.userId)) {

        return res.status(403).json({

          success: false,

          message: 'Forbidden',

        });

      }

      return res.json({

        success: true,

        output: record,

      });

    } catch (e) {

      return res.status(500).json({

        success: false,

        message: e.message,

      });

    }

  }

);


router.get(

  '/history',


  authenticateToken,

  fetchUserRole,

  requireGenerateRole,

  async (req, res) => {

    try {

      const data =
        await GenerateOutput
          .find({

            userId:
              req.userId,
          })

          .sort({
            createdAt: -1,
          })

          .limit(30);

      return res.json({

        success: true,

        history: data,
      });

    } catch (e) {

      return res.status(500).json({

        success: false,

        message: e.message,
      });
    }
  }
);

module.exports = router;
const express = require('express');
const { z } = require('zod');
const Anthropic = require('@anthropic-ai/sdk');
const { getAllMessages, getProfile, updateProject, logUsage, upsertProfileKey, invalidateProfileCache } = require('../db');
const { buildVoiceCheckPrompt, sanitizeVoiceCheck, VOICE_CHECK_SCHEMA } = require('../prompts/voiceCheck');
const { buildGeneratorPrompt, buildRewritePrompt, buildStyleOverrideExtractionPrompt, parseStyleOverrideResponse } = require('../prompts/generator');
const { docLimiter, docDailyLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');

const logger = require('../logger');

const router = express.Router();

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------
const projectIdField = z.number().int().positive().nullable().optional();
const docTypeField = z.string().max(100).optional();

const streamDocSchema = z.object({
  documentType: docTypeField,
  projectId: projectIdField,
  originalEmail: z.string().max(20000).optional(),
});

const updateDocSchema = z.object({
  instruction: z.string().min(1, 'instruction is required').max(2000, 'instruction too long (max 2000 chars)'),
  currentDocument: z.string().min(1, 'currentDocument is required').max(100000, 'currentDocument too long'),
  documentType: docTypeField,
  projectId: projectIdField,
  originalEmail: z.string().max(20000).optional(),
});

const critiqueDocSchema = z.object({
  documentContent: z.string().min(1, 'documentContent is required').max(100000, 'documentContent too long'),
  documentType: docTypeField,
});

const rewriteVoiceSchema = z.object({
  pastedText: z.string().min(1, 'pastedText is required').max(100000, 'text too long (max 100 000 chars)'),
  context:    z.string().max(500).optional(),
  projectId:  projectIdField,
});
const voiceCheckSchema = z.object({
  documentContent: z.string().min(1, 'documentContent is required').max(100000, 'documentContent too long'),
  documentType: docTypeField,
  projectId: projectIdField,
});

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const {
  WRITER_MODEL: MODEL,
  WRITER_PARAMS,
  WRITER_THINKING_HEADROOM,
  CHAT_MODEL: FAST_MODEL, // used for live voice updates, critique, and quick extractions
  CHAT_PARAMS,
  textOf,
  isRefusal,
} = require('../config/models');

function sendSSE(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// After a Refine instruction, check whether it represents a lasting voice/style
// preference (e.g. "remove the em dashes") rather than a one-off content edit
// (e.g. "add more about my design work"). If lasting, persist it to the user's
// profile so future generations — refines AND full regenerations — honor it
// without being asked again. Runs fire-and-forget; never blocks the refine response.
async function extractStyleOverride(userId, instruction, currentOverrides) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  let response;
  try {
    response = await anthropic.messages.create({
      model: FAST_MODEL,
      ...CHAT_PARAMS,
      max_tokens: 300,
      messages: [{ role: 'user', content: buildStyleOverrideExtractionPrompt(instruction, currentOverrides) }],
    }, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }

  logUsage(userId, 'style_override_extraction', {
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
    model: FAST_MODEL,
  }).catch(e => logger.error('[style override usage log error]', { message: e.message }));

  const rules = parseStyleOverrideResponse(textOf(response));
  if (!rules) return;

  await upsertProfileKey('style_overrides', rules, userId);
  invalidateProfileCache(userId);
}

// Enforce baseline grammar rules that are non-negotiable regardless of user typing style
function enforceGrammar(text) {
  return text
    // Capitalize standalone "I" pronoun — catches "i" and all contractions (i'm → I'm, i've → I've, etc.)
    // since "'" is a non-word char, \bi\b matches the "i" in "i'm", "i've", "i'll", "i'd"
    .replace(/\bi\b/g, 'I')
    // Capitalize the very first character of the document
    .replace(/^([a-z])/, c => c.toUpperCase())
    // Capitalize the first letter after a sentence-ending punctuation mark + whitespace
    // Skips known abbreviations (single-letter followed by period stays lowercase context)
    .replace(/([.!?][ \n]+)([a-z])/g, (_, punct, letter) => punct + letter.toUpperCase());
}

// POST /api/stream-document
router.post('/stream-document', docLimiter, docDailyLimiter, validate(streamDocSchema), async (req, res) => {
  const { documentType = 'essay', projectId = null, originalEmail } = req.body;
  const pid = projectId ? Number(projectId) : null;
  let streamController = null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    const profile = await getProfile(req.userId, pid);
    const conversation = await getAllMessages(req.userId, pid);

    const { system, user } = buildGeneratorPrompt({
      documentType,
      profile,
      conversation,
      originalEmail,
    });

    sendSSE(res, 'start', { documentType });

    streamController = new AbortController();
    const streamTimeout = setTimeout(() => streamController.abort(), 90_000 /* writer model thinks briefly first */);

    const stream = anthropic.beta.messages.stream({
      model: MODEL,
      ...WRITER_PARAMS,
      max_tokens: 2048 + WRITER_THINKING_HEADROOM,
      system,
      messages: [{ role: 'user', content: user }],
    }, { signal: streamController.signal });

    try {
      for await (const event of stream) {
        if (
          event.type === 'content_block_delta' &&
          event.delta?.type === 'text_delta'
        ) {
          sendSSE(res, 'token', { text: event.delta.text });
        }
      }
    } finally {
      clearTimeout(streamTimeout);
    }

    const finalMessage = await stream.finalMessage();

    logUsage(req.userId, 'document_stream', {
      input_tokens: finalMessage.usage.input_tokens,
      output_tokens: finalMessage.usage.output_tokens,
      model: finalMessage.model || MODEL, // fallback may have served it
    }).catch(e => logger.error('[stream-document usage log error]', { message: e.message }));

    // A safety-classifier decline that the fallback model also declined. Don't
    // save an empty/partial document over the user's existing one.
    if (isRefusal(finalMessage)) {
      sendSSE(res, 'error', { message: "Verova couldn't write this one. Try rephrasing what you're going for." });
      return;
    }

    // Persist the completed document to the database
    if (pid && textOf(finalMessage)) {
      const savedText = enforceGrammar(textOf(finalMessage));
      await updateProject(pid, { document_content: savedText }, req.userId).catch(err =>
        logger.error('[stream-document save error]', { message: err.message })
      );
    }

    sendSSE(res, 'done', {
      usage: finalMessage.usage,
      stopReason: finalMessage.stop_reason,
    });
  } catch (err) {
    const timedOut = streamController?.signal.aborted;
    logger.error('[stream-document error]', { message: timedOut ? 'LLM request timed out after 60s' : err.message, stack: err.stack });
    sendSSE(res, 'error', { message: timedOut ? 'Request timed out — try again' : 'Streaming failed' });
  } finally {
    res.end();
  }
});

// POST /api/update-document
router.post('/update-document', docLimiter, docDailyLimiter, validate(updateDocSchema), async (req, res) => {
  const { instruction, currentDocument, documentType = 'essay', projectId = null, originalEmail } = req.body;
  const pid = projectId ? Number(projectId) : null;
  let updateController = null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    const profile = await getProfile(req.userId, pid);
    const conversation = await getAllMessages(req.userId, pid);

    extractStyleOverride(req.userId, instruction.trim(), profile.style_overrides || []).catch(err =>
      logger.error('[style override extraction error]', { message: err.message, stack: err.stack })
    );

    const { system, user } = buildGeneratorPrompt({
      documentType,
      profile,
      conversation,
      instruction: instruction.trim(),
      currentDoc: currentDocument,
      originalEmail,
    });

    sendSSE(res, 'start', { documentType });

    // Detect client disconnect and abort the stream early
    let aborted = false;
    updateController = new AbortController();
    res.on('close', () => {
      aborted = true;
      updateController.abort();
    });
    const updateTimeout = setTimeout(() => updateController.abort(), 60_000);

    const stream = anthropic.messages.stream({
      model: FAST_MODEL,
      ...CHAT_PARAMS,
      max_tokens: 2048,
      system,
      messages: [{ role: 'user', content: user }],
    }, { signal: updateController.signal });

    try {
      for await (const event of stream) {
        if (aborted) break;
        if (
          event.type === 'content_block_delta' &&
          event.delta?.type === 'text_delta'
        ) {
          sendSSE(res, 'token', { text: event.delta.text });
        }
      }
    } finally {
      clearTimeout(updateTimeout);
    }

    if (!aborted) {
      const finalMessage = await stream.finalMessage();
      logUsage(req.userId, 'document_update', {
        input_tokens: finalMessage.usage.input_tokens,
        output_tokens: finalMessage.usage.output_tokens,
        model: FAST_MODEL,
      }).catch(e => logger.error('[update-document usage log error]', { message: e.message }));
      sendSSE(res, 'done', {
        usage: finalMessage.usage,
        stopReason: finalMessage.stop_reason,
      });
    }
  } catch (err) {
    const timedOut = updateController?.signal.aborted;
    logger.error('[update-document error]', { message: timedOut ? 'LLM request timed out after 60s' : err.message, stack: err.stack });
    sendSSE(res, 'error', { message: timedOut ? 'Request timed out — try again' : 'Streaming failed' });
  } finally {
    res.end();
  }
});

const CRITIQUE_CRITERIA = {
  essay: `Evaluate as a personal essay. Focus on:
- Opening hook — does it grab attention immediately?
- Voice authenticity — does it sound like a real person, not an AI?
- Specificity — are there real stories and concrete details, or vague generalizations?
- Structure — does each paragraph advance the argument?
- Emotional resonance — does the ending land?`,

  'cover letter': `Evaluate as a cover letter. Focus on:
- Specificity — does it name the company/role and explain WHY this one, or is it generic?
- The "fit" moment — is there one clear, compelling reason they're the right person?
- Tone — professional but not stiff, confident but not arrogant?
- Length and clarity — is it concise and easy to skim?
- Call to action — does it close with forward momentum?`,

  resume: `Evaluate as a resume. Focus on:
- Impact — do bullet points lead with strong action verbs and show results (numbers, outcomes)?
- Clarity — is it easy to scan in 6 seconds?
- Relevance — is every line earning its place?
- Formatting — consistent structure, clean sections?
- Summary — if present, does it actually say something specific?`,

  bio: `Evaluate as a professional bio. Focus on:
- Opening — does it establish who they are immediately?
- Voice — does it sound like them, or like a generic LinkedIn profile?
- Specificity — real details and accomplishments, not vague claims?
- Flow — does it read naturally in third person?
- Ending — does it close on something memorable?`,

  'email response': `Evaluate as an email reply. Focus on:
- Tone match — does the reply match the tone and register of the original context (formal/casual)?
- Directness — does it get to the point without unnecessary filler?
- Completeness — does it address all key points that needed a response?
- Natural voice — does it sound like a real person wrote it, not a template?
- Sign-off — is the closing appropriate and natural?`,

  other: `First, identify what type of writing this actually is (summary, analysis, rewrite, outline, etc.) and evaluate it on those terms — not as a personal essay. Focus on:
- Purpose — does it accomplish what this type of writing is supposed to do?
- Clarity — is it easy to follow and understand?
- Completeness — does it cover what it needs to, without padding?
- Accuracy and logic — are claims and structure sound?
- Usefulness — would the intended reader get real value from this?`,
};

// POST /api/critique-document
router.post('/critique-document', docLimiter, docDailyLimiter, validate(critiqueDocSchema), async (req, res) => {
  const { documentContent, documentType = 'essay' } = req.body;

  const criteriaBlock = CRITIQUE_CRITERIA[documentType?.toLowerCase()] || CRITIQUE_CRITERIA.essay;

  const critiqueController = new AbortController();
  const critiqueTimeout = setTimeout(() => critiqueController.abort(), 60_000);

  try {
    const response = await anthropic.messages.create({
      model: FAST_MODEL,
      ...CHAT_PARAMS,
      max_tokens: 512,
      system: `You are an encouraging but honest writing coach. Recognise genuine quality — don't invent problems to seem rigorous.

${criteriaBlock}

Return ONLY a valid JSON object with this exact structure:
{
  "strengths": ["specific thing working well", "another strength"],
  "weaknesses": ["structural or stylistic thing to improve", "another weakness"],
  "informationNeeded": ["specific fact, detail, or anecdote that is absent but would concretely strengthen the piece", "another missing piece"]
}

informationNeeded should be concrete and actionable — e.g. "the name of the professor you mentioned", "a specific challenge you overcame in that role", "what the outcome of the project was". If the document is already information-rich, return an empty array.
Return ONLY the JSON. No explanation, no markdown fences.`,
      messages: [{
        role: 'user',
        content: `Document type: ${documentType}\n\nDocument:\n${documentContent.trim()}`,
      }],
    }, { signal: critiqueController.signal });

    logUsage(req.userId, 'document_critique', {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      model: FAST_MODEL,
    }).catch(e => logger.error('[critique-document usage log error]', { message: e.message }));

    const raw = textOf(response).trim();
    const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

    let critique;
    try {
      critique = JSON.parse(jsonText);
    } catch {
      return res.status(500).json({ error: 'Failed to parse critique response' });
    }

    return res.json(critique);
  } catch (err) {
    const timedOut = critiqueController.signal.aborted;
    logger.error('[critique-document error]', { message: timedOut ? 'LLM request timed out after 60s' : err.message, stack: err.stack });
    return res.status(timedOut ? 503 : 500).json({ error: timedOut ? 'Request timed out — try again' : 'Failed to generate critique' });
  } finally {
    clearTimeout(critiqueTimeout);
  }
});

// POST /api/rewrite-in-voice
router.post('/rewrite-in-voice', docLimiter, docDailyLimiter, validate(rewriteVoiceSchema), async (req, res) => {
  const { pastedText, context, projectId = null } = req.body;
  let rewriteController = null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    // Always use global profile — rewrite projects have no conversation to build from
    const profile = await getProfile(req.userId, null);
    const thinProfile = !profile.traits || profile.traits.length < 3;

    const { system, user } = buildRewritePrompt({ pastedText, context, profile });

    sendSSE(res, 'start', {});

    rewriteController = new AbortController();
    const rewriteTimeout = setTimeout(() => rewriteController.abort(), 90_000 /* writer model thinks briefly first */);

    const stream = anthropic.beta.messages.stream({
      model: MODEL,
      ...WRITER_PARAMS,
      max_tokens: 4096 + WRITER_THINKING_HEADROOM,
      system,
      messages: [{ role: 'user', content: user }],
    }, { signal: rewriteController.signal });

    try {
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          sendSSE(res, 'token', { text: event.delta.text });
        }
      }
    } finally {
      clearTimeout(rewriteTimeout);
    }

    const finalMessage = await stream.finalMessage();

    logUsage(req.userId, 'rewrite_in_voice', {
      input_tokens: finalMessage.usage.input_tokens,
      output_tokens: finalMessage.usage.output_tokens,
      model: finalMessage.model || MODEL, // fallback may have served it
    }).catch(e => logger.error('[rewrite-in-voice usage log error]', { message: e.message }));

    sendSSE(res, 'done', {
      usage: finalMessage.usage,
      stopReason: finalMessage.stop_reason,
      thinProfile,
    });
  } catch (err) {
    const timedOut = rewriteController?.signal.aborted;
    logger.error('[rewrite-in-voice error]', { message: timedOut ? 'LLM timed out after 60s' : err.message, stack: err.stack });
    sendSSE(res, 'error', { message: timedOut ? 'Request timed out — try again' : 'Rewrite failed' });
  } finally {
    res.end();
  }
});

// POST /api/voice-check — "does this sound like me?"
// Scores the draft against the user's own interview answers + voice profile and
// flags the lines that read as generic, each with a question to fix it.
router.post('/voice-check', docLimiter, docDailyLimiter, validate(voiceCheckSchema), async (req, res) => {
  const { documentContent, documentType = 'essay', projectId = null } = req.body;
  const pid = projectId ? Number(projectId) : null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    const [profile, conversation] = await Promise.all([
      getProfile(req.userId, pid),
      getAllMessages(req.userId, pid),
    ]);
    const { system, user } = buildVoiceCheckPrompt({ documentContent, documentType, profile, conversation });

    const response = await anthropic.beta.messages.create({
      model: MODEL,
      ...WRITER_PARAMS,
      output_config: {
        ...WRITER_PARAMS.output_config,
        format: { type: 'json_schema', schema: VOICE_CHECK_SCHEMA },
      },
      max_tokens: 2000 + WRITER_THINKING_HEADROOM,
      system,
      messages: [{ role: 'user', content: user }],
    }, { signal: controller.signal });

    logUsage(req.userId, 'voice_check', {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      model: response.model || MODEL,
    }).catch(e => logger.error('[voice-check usage log error]', { message: e.message }));

    if (isRefusal(response)) {
      return res.status(422).json({ error: "Couldn't check this one — try again after an edit." });
    }

    let parsed;
    try {
      parsed = JSON.parse(textOf(response));
    } catch {
      return res.status(502).json({ error: 'Voice check came back garbled — try again.' });
    }
    return res.json(sanitizeVoiceCheck(parsed, documentContent));
  } catch (err) {
    const timedOut = controller.signal.aborted;
    logger.error('[voice-check error]', { message: timedOut ? 'timed out' : err.message, stack: err.stack });
    return res.status(timedOut ? 503 : 500).json({ error: timedOut ? 'Voice check timed out — try again' : 'Voice check failed' });
  } finally {
    clearTimeout(timeout);
  }
});

module.exports = router;

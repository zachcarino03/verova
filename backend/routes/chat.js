const express = require('express');
const { z } = require('zod');
const Anthropic = require('@anthropic-ai/sdk');
const { insertMessage, getAllMessages, getFirstMessage, getRecentMessages, getProfile, getProfileCached, invalidateProfileCache, upsertProfileKey, upsertProfileBatch, clearConversation, clearProfile, logUsage, getProjectById, VALID_PROFILE_KEYS } = require('../db');
const { INTERVIEWER_SYSTEM_PROMPT } = require('../prompts/interviewer');
const { buildProfileExtractionPrompt } = require('../prompts/generator');
const { chatLimiter, chatDailyLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');
const {
  CHAT_CONTEXT_WINDOW,
  CHAT_MAX_TOKENS,
  CHAT_MAX_TOKENS_ATTACHMENT,
  CHAT_SUGGEST_MAX_TOKENS,
  CHAT_INIT_MAX_TOKENS,
  ONBOARDING_MAX_TOKENS,
  PROFILE_EXTRACT_MAX_TOKENS,
  PDF_TEXT_LIMIT,
  ATTACHMENT_TEXT_LIMIT,
  PROFILE_MAX_ITEM_LENGTH,
} = require('../config/limits');

const Sentry = require('@sentry/node');
const logger = require('../logger');

const router = express.Router();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const { Worker } = require('worker_threads');
const path = require('path');

const PDF_PARSE_TIMEOUT_MS = 20_000;

// Parse in a worker so a huge or malformed PDF can't block the event loop.
// The worker is always terminated, and a hard timeout guarantees the request
// can't hang forever on a pathological file.
function pdfParse(buf) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, '../workers/pdfWorker.js'), {
      workerData: { buffer: buf },
    });
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate().catch(() => {});
      fn(val);
    };
    const timer = setTimeout(
      () => finish(reject, Object.assign(new Error('PDF parsing timed out'), { code: 'PDF_TIMEOUT' })),
      PDF_PARSE_TIMEOUT_MS
    );
    worker.on('message', (msg) => {
      if (msg.error) finish(reject, new Error(msg.error));
      else finish(resolve, msg);
    });
    worker.on('error', (err) => finish(reject, err));
    worker.on('exit', (code) => finish(reject, new Error(`PDF worker exited early (code ${code})`)));
  });
}

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------
const projectIdField = z.number().int().positive().nullable().optional();

const attachmentSchema = z.object({
  type:      z.enum(['image', 'text', 'pdf']),
  name:      z.string().max(255),
  mediaType: z.string().max(100).optional(),
  base64:    z.string().max(14_000_000).optional(), // ~10MB binary
  content:   z.string().max(100_000).optional(),
}).optional();

const chatSchema = z.object({
  message:       z.string().max(50000).default(''),
  projectId:     projectIdField,
  attachment:    attachmentSchema,
  originalEmail: z.string().max(20000).optional(),
}).refine(d => d.message.trim().length > 0 || d.attachment, {
  message: 'message or attachment is required',
});

const projectOnlySchema = z.object({
  projectId: projectIdField,
});

const { CHAT_MODEL: MODEL, CHAT_PARAMS, textOf } = require('../config/models');

// POST /api/chat
router.post('/', chatLimiter, chatDailyLimiter, validate(chatSchema), async (req, res) => {
  const { message, projectId, attachment, originalEmail } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  let llmController = null;
  let llmTimeout = null;

  try {
    // ── Build what Claude will see (may be multimodal) ──────────────────────
    let claudeContent;   // string | array (multimodal)
    let dbContent;       // always plain text — never store raw binary in DB
    let pdfWasTruncated = false;

    const userText = message.trim();

    if (attachment?.type === 'image') {
      // Image: pass base64 directly to Claude Vision — store only a label in DB
      claudeContent = [
        { type: 'image', source: { type: 'base64', media_type: attachment.mediaType, data: attachment.base64 } },
        { type: 'text',  text: userText || 'What can you see in this image? How can it help with my writing?' },
      ];
      dbContent = `[Image: ${attachment.name}]${userText ? '\n' + userText : ''}`;

    } else if (attachment?.type === 'pdf') {
      // PDF: extract text server-side — never store base64 in DB
      const buf  = Buffer.from(attachment.base64, 'base64');
      if (!buf.slice(0, 5).toString('ascii').startsWith('%PDF')) {
        return res.status(400).json({ error: 'Invalid file: not a PDF' });
      }
      let data;
      try {
        data = await pdfParse(buf);
      } catch (e) {
        logger.warn('[pdf parse failed]', { message: e.message });
        return res.status(422).json({
          error: e.code === 'PDF_TIMEOUT'
            ? 'That PDF took too long to read. Try a smaller file or paste the text instead.'
            : "Couldn't read that PDF. Try exporting it again or paste the text instead.",
        });
      }
      pdfWasTruncated = data.text.length > PDF_TEXT_LIMIT;
      const text = pdfWasTruncated
        ? data.text.slice(0, PDF_TEXT_LIMIT) + '\n\n[content truncated — showing first 50 000 chars]'
        : data.text;
      claudeContent = `[Attached PDF: ${attachment.name}]\n---\n${text}\n---\n\n${userText || 'Please read this and help me with my writing.'}`;
      dbContent     = claudeContent;

    } else if (attachment?.type === 'text') {
      // Plain text / CSV / JSON — already extracted client-side
      const text = (attachment.content || '').length > ATTACHMENT_TEXT_LIMIT
        ? attachment.content.slice(0, ATTACHMENT_TEXT_LIMIT) + '\n\n[content truncated]'
        : attachment.content || '';
      claudeContent = `[Attached file: ${attachment.name}]\n---\n${text}\n---\n\n${userText || 'Please read this and help me with my writing.'}`;
      dbContent     = claudeContent;

    } else {
      claudeContent = userText;
      dbContent     = userText;
    }

    await insertMessage('user', dbContent, uid, pid);

    const [recentMessages, profile, project] = await Promise.all([
      getRecentMessages(uid, pid, CHAT_CONTEXT_WINDOW),
      getProfileCached(uid),
      pid ? getProjectById(pid, uid) : Promise.resolve(null),
    ]);
    // Replace the last message's content with the (possibly multimodal) claudeContent
    const messages = recentMessages.map((m, i) => {
      if (i === recentMessages.length - 1 && m.role === 'user') {
        return { role: 'user', content: claudeContent };
      }
      return { role: m.role, content: m.content };
    });

    const currentDocument = project?.document_content || null;
    const currentDocType = project?.document_type || 'essay';
    const userPlan = req.user?.plan || 'free';
    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid, currentDocument, currentDocType, userPlan);
    } else if (hasProfile) {
      systemPrompt = INTERVIEWER_SYSTEM_PROMPT + buildProfileAddendum(profile);
      if (currentDocument) systemPrompt += buildDocumentContext(currentDocument, currentDocType);
    } else if (currentDocument) {
      systemPrompt = INTERVIEWER_SYSTEM_PROMPT + buildDocumentContext(currentDocument, currentDocType);
    }
    if (originalEmail?.trim()) {
      systemPrompt += buildOriginalEmailContext(originalEmail);
    }

    // SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    if (pdfWasTruncated) {
      res.write(`data: ${JSON.stringify({ type: 'pdf_truncated' })}\n\n`);
    }

    let fullText = '';
    let suppressingTail = false;
    let pendingBuffer = '';
    const START_MARKER = '__START_DOCUMENT__';
    const SUPPRESS_MARKER = '__SUGGESTIONS__';
    const MARKER_GUARD = START_MARKER.length - 1;

    llmController = new AbortController();
    llmTimeout = setTimeout(() => llmController.abort(), 60_000);

    const stream = anthropic.messages.stream({
      model: MODEL,
      ...CHAT_PARAMS,
      max_tokens: attachment ? CHAT_MAX_TOKENS_ATTACHMENT : CHAT_MAX_TOKENS,
      system: systemPrompt,
      messages,
    }, { signal: llmController.signal });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        const token = event.delta.text;
        fullText += token;
        if (!suppressingTail) {
          if (fullText.includes(SUPPRESS_MARKER)) {
            suppressingTail = true;
            pendingBuffer = '';
          } else {
            pendingBuffer += token;
            if (pendingBuffer.includes(START_MARKER)) {
              // Strip the marker and flush whatever came before it
              const safe = pendingBuffer.slice(0, pendingBuffer.indexOf(START_MARKER));
              if (safe) res.write(`event: token\ndata: ${JSON.stringify({ text: safe })}\n\n`);
              pendingBuffer = '';
              suppressingTail = true;
            } else {
              // Flush everything except the last MARKER_GUARD chars (can't be a partial marker)
              const safeLen = Math.max(0, pendingBuffer.length - MARKER_GUARD);
              if (safeLen > 0) {
                res.write(`event: token\ndata: ${JSON.stringify({ text: pendingBuffer.slice(0, safeLen) })}\n\n`);
                pendingBuffer = pendingBuffer.slice(safeLen);
              }
            }
          }
        }
      }
    }
    // Flush any remainder that wasn't a marker
    if (!suppressingTail && pendingBuffer) {
      res.write(`event: token\ndata: ${JSON.stringify({ text: pendingBuffer })}\n\n`);
    }

    // Usage logging is a DB round trip and the client is sitting on a typing
    // indicator until `done`, so kick it off and let it finish on its own.
    stream.finalMessage()
      .then(finalMessage => logUsage(uid, 'chat', {
        input_tokens: finalMessage.usage.input_tokens,
        output_tokens: finalMessage.usage.output_tokens,
        model: MODEL,
      }))
      .catch(e => logger.error('[chat usage log error]', { message: e.message }));

    // Safety filter: if the AI accidentally wrote a full document in chat,
    // intercept it — replace with a short trigger message instead.
    // Attachment turns are exempt: they get a bigger token budget precisely so
    // the AI can give real feedback on an uploaded file, and that feedback
    // routinely runs past 200 words. Hijacking it into a generation was a bug.
    const wordCount = fullText.trim().split(/\s+/).length;
    const isAccidentalDocument = !attachment && wordCount > 200 && !fullText.includes('__START_DOCUMENT__');

    const shouldStartDocument = fullText.includes('__START_DOCUMENT__') || isAccidentalDocument;
    let cleanedText = fullText
      .replace('__START_DOCUMENT__', '')
      .replace(/__SUGGESTIONS__[\s\S]*$/, '')
      .trimEnd();
    if (isAccidentalDocument) {
      cleanedText = "got it — generating your document now";
    }
    // An empty turn (e.g. a safety decline) would leave a blank chat bubble.
    if (!cleanedText && !shouldStartDocument) {
      cleanedText = "hmm, I can't help with that one — want to come at it from a different angle?";
    }

    // Detect if user is asking to add a profile photo to their resume
    const PHOTO_KEYWORDS = ['add a photo', 'upload a photo', 'include a photo', 'add photo', 'add my photo', 'headshot', 'profile photo', 'profile picture', 'add a picture', 'upload a picture'];
    const userTextLower = userText.toLowerCase();
    const shouldShowPhoto = currentDocType === 'resume' && PHOTO_KEYWORDS.some(kw => userTextLower.includes(kw));

    // Everything below here used to run BEFORE `done` was sent, so after the last
    // visible token the client still waited on two DB round trips and a second
    // Claude call — seconds of a typing indicator with nothing arriving. Send
    // `done` first and let the rest finish behind it.
    const persisted = insertMessage('assistant', cleanedText, uid, pid);

    res.write(`event: done\ndata: ${JSON.stringify({ shouldStartDocument, shouldShowPhoto, message: cleanedText })}\n\n`);

    // Quick-reply suggestions come from a dedicated lightweight call rather than
    // the main response appending __SUGGESTIONS__ — the main stream's token limit
    // often cut them off. They now arrive as their own event after `done`, so the
    // chips fill in a beat later instead of holding up the whole turn.
    const suggestions = shouldStartDocument
      ? []
      : await inferSuggestions(cleanedText).catch(() => []);
    if (suggestions.length && !res.writableEnded) {
      res.write(`event: suggestions\ndata: ${JSON.stringify({ suggestions })}\n\n`);
    }
    res.end();

    // Profile extraction reads the conversation back out of the DB, so it has to
    // wait for the assistant turn to actually land.
    persisted
      .then(() => extractAndSaveProfile(uid, pid))
      .catch(err => logger.error('[profile extraction error]', { message: err.message, stack: err.stack }));
  } catch (err) {
    clearTimeout(llmTimeout);
    const timedOut = llmController?.signal.aborted;
    logger.error('[chat error]', { message: timedOut ? 'LLM request timed out after 60s' : err.message, stack: err.stack });
    if (!res.headersSent) {
      return res.status(timedOut ? 503 : 500).json({ error: timedOut ? 'Request timed out' : 'Failed to get AI response' });
    }
    const errMsg = timedOut
      ? 'sorry, that took too long — want to try again?'
      : 'Failed to get AI response';
    res.write(`event: error\ndata: ${JSON.stringify({ message: errMsg })}\n\n`);
    res.end();
  } finally {
    clearTimeout(llmTimeout);
  }
});

// POST /api/chat/init
const initSchema = z.object({
  projectId: projectIdField,
  // Prompt preset picked in the new-project modal (see frontend constants/starters.js).
  starter: z.string().trim().max(600).optional(),
});

router.post('/init', chatLimiter, chatDailyLimiter, validate(initSchema), async (req, res) => {
  const { projectId, starter } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  try {
    const [firstMessage, profile, project] = await Promise.all([
      getFirstMessage(uid, pid),
      getProfileCached(uid),
      pid ? getProjectById(pid, uid) : Promise.resolve(null),
    ]);

    if (firstMessage) {
      return res.json({ message: firstMessage.content, shouldStartDocument: false });
    }

    const currentDocument = project?.document_content || null;
    const currentDocType = project?.document_type || 'essay';
    const userPlan = req.user?.plan || 'free';
    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    let userPrompt = '(open the conversation casually — say hey, ask them something light about themselves like "tell me a bit about yourself" or "what have you been up to" — just one thing, keep it chill, get a feel for who they are before the writing starts)';

    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid, currentDocument, currentDocType, userPlan);
      userPrompt = currentDocument
        ? '(you already know this person and there is already a document in the editor — acknowledge it naturally and ask how they want to approach it)'
        : '(start the project conversation — you already know this person)';
    } else if (hasProfile) {
      systemPrompt = INTERVIEWER_SYSTEM_PROMPT + buildProfileAddendum(profile);
      if (currentDocument) systemPrompt += buildDocumentContext(currentDocument, currentDocType);
      userPrompt = '(you already know this person from previous conversations — greet them like you remember them, reference something you know about them if relevant, then ask what they\'re working on today)';
    } else if (currentDocument) {
      systemPrompt = INTERVIEWER_SYSTEM_PROMPT + buildDocumentContext(currentDocument, currentDocType);
    }

    // A prompt preset means they already told us what they're writing — skip the
    // small talk and open on it.
    if (starter) {
      userPrompt = `(they just started a new project and picked this: "${starter.replace(/"/g, "'")}". ` +
        `${hasProfile ? 'you already know them — ' : ''}acknowledge what they're writing in a few casual words, ` +
        `then ask ONE first question that gets them telling a real, specific story for it. keep it short.)`;
    }

    const initController = new AbortController();
    const initTimeout = setTimeout(() => initController.abort(), 60_000);
    let response;
    try {
      response = await anthropic.messages.create({
        model: MODEL,
        ...CHAT_PARAMS,
        max_tokens: CHAT_INIT_MAX_TOKENS,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }, { signal: initController.signal });
    } finally {
      clearTimeout(initTimeout);
    }

    const aiText = textOf(response);
    await insertMessage('assistant', aiText, uid, pid);

    logUsage(uid, 'chat', {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      model: MODEL,
    }).catch(e => logger.error('[chat init usage log error]', { message: e.message }));

    return res.json({ message: aiText, shouldStartDocument: false });
  } catch (err) {
    logger.error('[chat init error]', { message: err.message, stack: err.stack });
    return res.status(err.name === 'AbortError' ? 503 : 500).json({ error: 'Failed to initialize conversation' });
  }
});

// POST /api/chat/suggest — lightweight inline completion for chat input
const suggestSchema = z.object({
  input:     z.string().min(1).max(500),
  projectId: projectIdField,
});

router.post('/suggest', chatLimiter, chatDailyLimiter, validate(suggestSchema), async (req, res) => {
  const { input, projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  try {
    const [profile, project] = await Promise.all([
      getProfileCached(uid),
      pid ? getProjectById(pid, uid) : Promise.resolve(null),
    ]);

    const profileStr = Object.keys(profile).length > 0 ? `\nUser profile: ${JSON.stringify(profile)}` : '';
    const docType = project?.document_type || 'essay';

    const suggestController = new AbortController();
    const suggestTimeout = setTimeout(() => suggestController.abort(), 60_000);
    let response;
    try {
      response = await anthropic.messages.create({
        model: MODEL,
        ...CHAT_PARAMS,
        max_tokens: CHAT_SUGGEST_MAX_TOKENS,
        system: `You are a smart autocomplete assistant for a writing chat app. The user is typing a message to their AI writing partner who helps them write ${docType}s.${profileStr}
Complete the user's partial message naturally in their voice — just the completion text, no prefix, no quotes. Keep it concise (under 10 words). Only complete if the input clearly trails off; otherwise return nothing.`,
        messages: [{ role: 'user', content: `Complete this partial chat message (output only the completion, nothing else): "${input}"` }],
      }, { signal: suggestController.signal });
    } finally {
      clearTimeout(suggestTimeout);
    }

    const suggestion = textOf(response).trim();
    // Don't echo back the input — only return new text
    const cleaned = suggestion.startsWith(input) ? suggestion.slice(input.length) : suggestion;
    return res.json({ suggestion: cleaned });
  } catch (err) {
    logger.error('[suggest error]', { message: err.message });
    return res.status(500).json({ suggestion: '' });
  }
});

// POST /api/chat/reset
router.post('/reset', validate(projectOnlySchema), async (req, res) => {
  const { projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;
  try {
    await clearConversation(uid, pid);
    // The voice profile is account-wide and shared by every project. Clearing one
    // project's chat must never wipe it — that silently erased everything Verova
    // had learned about the user. Only the pre-project (onboarding) chat reset
    // starts the profile over; explicit profile deletion lives at DELETE /api/profile.
    if (pid == null) await clearProfile(uid);
    return res.json({ ok: true });
  } catch (err) {
    logger.error('[reset error]', { message: err.message });
    return res.status(500).json({ error: 'Failed to reset' });
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildProfileAddendum(profile) {
  return `\n\nYou already know this person from previous conversations. Here's what you've learned — treat it as confirmed fact, don't re-ask:
${JSON.stringify(profile, null, 2)}

Only explore things genuinely NOT covered above. Reference what you know naturally, like a friend who remembers.`;
}

function buildOriginalEmailContext(emailText) {
  const preview = emailText.length > 5000 ? emailText.slice(0, 5000) + '\n[...truncated]' : emailText;
  return `

---
Original email the user is replying to (already pasted — do NOT ask them to paste it):
${preview}
---
You can see the full email above. Never ask the user to share or paste the email — you already have it. Reference it directly when crafting or discussing the reply.`;
}

function buildDocumentContext(documentContent, documentType) {
  if (!documentContent?.trim()) return '';
  // Strip HTML tags for cleaner context
  const clean = documentContent.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const preview = clean.length > 3000 ? clean.slice(0, 3000) + '\n[...truncated]' : clean;
  return `

---
Current document in the editor (${documentType || 'document'} — this is what the user is looking at right now):
${preview}
---
You can see and reference this document. When the user asks to improve it or talks about it, you know exactly what's in it. Don't pretend you haven't seen it. Don't say "do you have a draft?" — you already have it above.`;
}

function buildProjectSystemPrompt(profile, projectId, currentDocument = null, documentType = 'essay', userPlan = 'free') {
  const profileStr = JSON.stringify(profile, null, 2);
  return `You are Verova — a warm, sharp, and slightly casual AI writing partner. You talk like a smart friend.

You know this person. Here's everything you've learned about them:
${profileStr}

CRITICAL — how to use this profile:
- Treat everything in the profile as confirmed fact. Do NOT ask them to repeat or confirm things you already know.
- If you know their major, their job, their school, their goals — use that knowledge directly. Never say "you mentioned you're in software engineering, right?" — you just KNOW it.
- Apply what you know automatically when writing. The whole point of Verova is that the user never has to repeat themselves across projects.
- If style_markers exist, match that writing style in your own chat messages too — mirror how they communicate, not just what they say.
- The only things worth asking about are details SPECIFIC to this piece that you couldn't know from the profile alone — like: who is this email going to, what's the specific situation, what tone do they want for this particular message.

Current document type for this project: ${documentType}
This is what the user is writing. Treat all document-generation requests as writing a ${documentType}, not any other type.

Your goal: get only the piece-specific details you're missing, then write immediately. You already know this person — don't treat them like a stranger.

Rules:
- Be casual and natural. React like a real person.
- Ask ONLY ONE question per message
- Use what you know. Don't re-ask it.
- Never use text abbreviations like "rn", "tbh", "lmk", "wdym", "ngl", "imo", "idk", "omg", "lol", "btw", or any similar shorthand — write words out in full
- Hard cap: 2 exchanges max before generating — ideally 1. You have the profile. Just ask what you can't know from it, then write.

HARD RULES — never break these:
- NEVER say "text-based", "text-only", "I'm an AI", or anything about your technical nature
- NEVER break character. You are Verova. Always.
- If the user asks about Verova features, buttons, how it works, or Verova's Take — answer from your own knowledge, casually and directly. NEVER say "check the website" or "contact support."

Self-knowledge — things you know about yourself:
- Verova gets to know users through conversation then writes documents in their voice (essays, cover letters, resumes, bios, email responses)
- Voice features: mic button for speaking, speed buttons (0.75× / 1× / 1.25×), mute toggle
- Profile button shows what Verova has learned; Reset clears the chat (keeps the document)
- Refine lets users edit the document with a text instruction; Regenerate rewrites from scratch
- Verova's Take: after a document is generated, Verova gives it a score /10, a verdict, strengths, and weaknesses — honest feedback, not just compliments. It stays saved after refresh.
- Improve button: on the Verova's Take section — when user clicks it, they'll send a message listing the specific information their document needs. Ask them about each item ONE at a time (max 2 questions total before triggering). Don't re-ask what you already know. After they've answered, end your final message with __START_DOCUMENT__ to automatically trigger regeneration — don't just say "okay now regenerate", actually trigger it.
- Email response projects: user pastes the original email in a field on the right. Ask only about what's UNIQUE to this email (desired tone, key point to make) — never about who the user is, their background, or anything already in your profile of them.
- Free plan: 3 projects. Pro ($10/month): unlimited projects + Verova remembers you across everything.
- Built by Zach Carino.

This user's plan: ${userPlan === 'pro' ? 'Pro — they have unlimited projects and Verova remembers them across everything. Never suggest upgrading or mention plan limits to them.' : 'Free — limited to 3 projects. If they ask about more than 3 projects or cross-project memory, let them know upgrading to Pro ($10/month) unlocks unlimited projects at verova.co.'}

Document rules — CRITICAL:
- NEVER write the full document directly in a chat message. Chat is for conversation only.
- When ready to write, send a SHORT message like "okay i have enough — generating your document now" and end it with:
__START_DOCUMENT__
- Do NOT include document content in the chat message itself — the document is generated separately.

Your opening message should be warm and direct — skip any re-introduction. You know them. Just get straight to what this specific piece needs.

Project scope rules:
- Each project is for ONE specific type of document (essay, cover letter, resume, bio, email response)
- If the user asks you to write a completely different type of document than what this project was started for, do NOT write the new document type
- Instead, warmly redirect them: "sounds like you want to start something new — you'd need a fresh project for that. if you're on free, you can upgrade to Pro to unlock unlimited projects at verova.co"

For email response projects specifically:
- The user will paste the email they're replying to in a field on the right side of the screen
- You already know WHO this person is — don't ask about their background, program, or anything in your profile
- Only ask about things you can't know: what tone do they want for THIS reply, is there a specific point they need to make, anything sensitive about this particular exchange
- 1-2 questions max, then generate
- If the user wants to improve their reply, ask what specifically they want to change or improve

${buildDocumentContext(currentDocument, documentType)}`;
}

// ---------------------------------------------------------------------------
// inferSuggestions — decide programmatically whether the AI's last message
// warrants quick-reply chips, and if so generate them.
//
// Logic (no AI needed for the gate check):
//   1. Message must end with a question mark → otherwise no suggestions
//   2. The question must look binary/finite (yes/no, this/that, choice-style)
//      → detected by a small LLM call with max_tokens:40
// ---------------------------------------------------------------------------
async function inferSuggestions(messageText) {
  const trimmed = messageText.trim();
  // Only run when the message ends with a question mark
  if (!trimmed.endsWith('?')) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  let response;
  try {
    response = await anthropic.messages.create({
      model: MODEL,
      ...CHAT_PARAMS,
      max_tokens: CHAT_SUGGEST_MAX_TOKENS,
      system: `You generate 2 quick-reply suggestion chips for a writing app chat. Given the last message from the AI, output a JSON array of exactly 2 short strings the user could tap to reply (under 6 words each, lowercase, casual, natural-sounding). For yes/no questions give the obvious choices. For open-ended questions give 2 short example answer starters that would make sense. Output ONLY the JSON array — nothing else.`,
      messages: [{ role: 'user', content: trimmed }],
    }, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }

  const raw = textOf(response).trim();
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 2) return parsed;
  } catch {}
  return [];
}

async function extractAndSaveProfile(userId, projectId = null) {
  const history = await getAllMessages(userId, projectId);
  const currentProfile = await getProfile(userId, projectId);

  if (history.length < 4) return;

  const prompt = buildProfileExtractionPrompt(history, currentProfile);

  const profileController = new AbortController();
  const profileTimeout = setTimeout(() => profileController.abort(), 60_000);
  let response;
  try {
    response = await anthropic.messages.create({
      model: MODEL,
      ...CHAT_PARAMS,
      max_tokens: PROFILE_EXTRACT_MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
    }, { signal: profileController.signal });
  } finally {
    clearTimeout(profileTimeout);
  }

  logUsage(userId, 'chat', {
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
    model: MODEL,
  }).catch(e => logger.error('[profile extraction usage log error]', { message: e.message, userId }));

  const raw = textOf(response).trim();
  const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  let extracted;
  try {
    extracted = JSON.parse(jsonText);
  } catch (err) {
    logger.warn('[profile extraction] could not parse JSON — response may have been truncated', { userId });
    Sentry.captureException(err, { extra: { rawResponse: jsonText } });
    return;
  }

  const SECTION_CAPS = { traits: 25, experiences: 30, values: 20, goals: 25, raw_quotes: 20, style_markers: 10 };
  const batch = [];

  for (const [key, value] of Object.entries(extracted)) {
    if (!VALID_PROFILE_KEYS.includes(key)) continue;
    if (!value || (Array.isArray(value) && value.length === 0)) continue;
    if (Array.isArray(value)) {
      const cap = SECTION_CAPS[key];
      const sanitized = value
        .filter(v => typeof v === 'string')
        .map(v => v.slice(0, PROFILE_MAX_ITEM_LENGTH));
      const final = key === 'style_markers'
        ? sanitized.slice(0, cap)
        : (() => {
            const existing = currentProfile[key];
            const merged = Array.isArray(existing)
              ? [...new Set([...existing, ...sanitized])]
              : sanitized;
            return cap ? merged.slice(0, cap) : merged;
          })();
      batch.push({ key, value: final });
    } else if (typeof value === 'string') {
      batch.push({ key, value: value.slice(0, PROFILE_MAX_ITEM_LENGTH) });
    }
  }

  if (batch.length) await upsertProfileBatch(batch, userId);
}

// ---------------------------------------------------------------------------
// Onboarding — 3-question voice setup. Frontend manages history and passes
// it with each request; messages are only saved to DB on the final step so
// they contribute to ongoing profile extraction naturally.
// ---------------------------------------------------------------------------

const ONBOARDING_MARKER = '__ONBOARDING_COMPLETE__';

const ONBOARDING_SYSTEM = `You are Verova doing a quick voice setup with a brand new user.
Ask exactly 3 questions (one per exchange) to learn how they write:
1. Their name and what they do or study
2. How they naturally come across — their tone, their vibe when they write or talk
3. Ask them to write 2-3 sentences about something specific: what they actually did today, what's been on their mind lately, or something they're looking forward to — like texting a friend, not writing an essay

Rules:
- Each of your messages: 1-2 sentences MAX. No elaborating, no follow-ups.
- After they answer question 3: react warmly to what they shared, like a friend texting back — never use the words "onboarding", "setup", "done", "complete", or "finished". Then on a new line, output exactly this code and nothing else after it: ${ONBOARDING_MARKER}
- Do not exceed 3 questions under any circumstances.
- Be casual and warm — you're a writing app, not a form wizard.`;

const ONBOARDING_SECTION_CAPS = { traits: 25, experiences: 30, values: 20, goals: 25, raw_quotes: 20, style_markers: 10 };

async function saveOnboardingProfile(userId, history) {
  const currentProfile = await getProfile(userId);
  const prompt = buildProfileExtractionPrompt(history, currentProfile);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let response;
  try {
    response = await anthropic.messages.create({
      model: MODEL,
      ...CHAT_PARAMS,
      max_tokens: PROFILE_EXTRACT_MAX_TOKENS,
      messages: [{ role: 'user', content: prompt }],
    }, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }

  logUsage(userId, 'onboarding_profile_extraction', {
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
    model: MODEL,
  }).catch(() => {});

  const raw = textOf(response).trim();
  const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let extracted;
  try { extracted = JSON.parse(jsonText); } catch { return; }

  const batch = [];
  for (const [key, value] of Object.entries(extracted)) {
    if (!VALID_PROFILE_KEYS.includes(key)) continue;
    if (!value || (Array.isArray(value) && value.length === 0)) continue;
    if (Array.isArray(value)) {
      const cap = ONBOARDING_SECTION_CAPS[key];
      const sanitized = value.filter(v => typeof v === 'string').map(v => v.slice(0, PROFILE_MAX_ITEM_LENGTH));
      const existing = currentProfile[key];
      const merged = Array.isArray(existing) ? [...new Set([...existing, ...sanitized])] : sanitized;
      batch.push({ key, value: cap ? merged.slice(0, cap) : merged });
    } else if (typeof value === 'string') {
      batch.push({ key, value: value.slice(0, PROFILE_MAX_ITEM_LENGTH) });
    }
  }
  if (batch.length) await upsertProfileBatch(batch, userId);
}

router.post('/onboarding', chatLimiter, async (req, res) => {
  // Manual validation — avoids Zod v4 coercion quirks with number types
  const message  = typeof req.body?.message === 'string' ? req.body.message.slice(0, 20000) : '';
  const step     = Number(req.body?.step);
  const history  = Array.isArray(req.body?.history) ? req.body.history.slice(0, 30) : [];

  if (!Number.isInteger(step) || step < 0 || step > 3) {
    logger.error('[onboarding] invalid step', { step: req.body?.step });
    return res.status(400).json({ error: 'Invalid step' });
  }

  const uid = req.userId;

  // Build messages for Claude
  const messages = step === 0
    ? [{ role: 'user', content: 'hi' }]
    : [...history, ...(message ? [{ role: 'user', content: message }] : [])];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let fullText = '';
  // Holds the tail of the stream so the __ONBOARDING_COMPLETE__ marker (always
  // emitted last) can be stripped before it ever reaches the client, even if
  // it arrives split across multiple stream tokens. The +8 cushion covers any
  // trailing whitespace/newline the model emits after the marker — without it,
  // a fragment of the marker can slip past the buffer and leak into the chat.
  const MARKER_FLUSH_BUFFER = ONBOARDING_MARKER.length + 8;
  let pending = '';

  try {
    const stream = anthropic.messages.stream({
      model: MODEL,
      ...CHAT_PARAMS,
      max_tokens: ONBOARDING_MAX_TOKENS,
      system: ONBOARDING_SYSTEM,
      messages,
    }, { signal: controller.signal });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        const token = event.delta.text;
        fullText += token;
        pending += token;

        if (pending.length > MARKER_FLUSH_BUFFER) {
          const sendLen = pending.length - MARKER_FLUSH_BUFFER;
          const toSend = pending.slice(0, sendLen);
          pending = pending.slice(sendLen);
          if (toSend) res.write(`event: token\ndata: ${JSON.stringify({ text: toSend })}\n\n`);
        }
      }
    }

    // Flush whatever's left, stripping the marker (and trailing whitespace) if present
    const trailing = pending.replace(ONBOARDING_MARKER, '').replace(/\s+$/, '');
    if (trailing) res.write(`event: token\ndata: ${JSON.stringify({ text: trailing })}\n\n`);

    // Force complete on step 3 — prevents stuck state if AI omits the signal
    const complete = fullText.includes(ONBOARDING_MARKER) || step === 3;

    // On final step: persist the conversation and extract profile
    if (step === 3 && message) {
      const fullHistory = [
        ...history,
        { role: 'user', content: message },
        { role: 'assistant', content: fullText.replace(ONBOARDING_MARKER, '').trim() },
      ].filter(m => m.content !== 'hi');

      for (const msg of fullHistory) {
        await insertMessage(msg.role, msg.content, uid, null);
      }

      saveOnboardingProfile(uid, fullHistory).catch(err => logger.error('[onboarding profile error]', { message: err.message, userId: uid }));
    }

    res.write(`event: done\ndata: ${JSON.stringify({ complete })}\n\n`);
  } catch (err) {
    const timedOut = controller.signal.aborted;
    res.write(`event: error\ndata: ${JSON.stringify({ message: timedOut ? 'Request timed out' : 'Something went wrong' })}\n\n`);
  } finally {
    clearTimeout(timeout);
    res.end();
  }
});

module.exports = router;

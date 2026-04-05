const express = require('express');
const { z } = require('zod');
const Anthropic = require('@anthropic-ai/sdk');
const { insertMessage, getAllMessages, getProfile, upsertProfileKey, clearConversation, clearProfile, logUsage, getProjectById } = require('../db');
const { INTERVIEWER_SYSTEM_PROMPT } = require('../prompts/interviewer');
const { buildProfileExtractionPrompt } = require('../prompts/generator');
const { chatLimiter, chatDailyLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');

const router = express.Router();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// PDF parser — loaded lazily so startup isn't blocked
let _pdfParse;
async function pdfParse(buf) {
  if (!_pdfParse) _pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default;
  return _pdfParse(buf);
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
  message:    z.string().max(4000).default(''),
  projectId:  projectIdField,
  attachment: attachmentSchema,
}).refine(d => d.message.trim().length > 0 || d.attachment, {
  message: 'message or attachment is required',
});

const projectOnlySchema = z.object({
  projectId: projectIdField,
});

const MODEL = 'claude-haiku-4-5-20251001';

// POST /api/chat
router.post('/', chatLimiter, chatDailyLimiter, validate(chatSchema), async (req, res) => {
  const { message, projectId, attachment } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  try {
    // ── Build what Claude will see (may be multimodal) ──────────────────────
    let claudeContent;   // string | array (multimodal)
    let dbContent;       // always plain text — never store raw binary in DB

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
      const data = await pdfParse(buf);
      const MAX  = 50_000;
      const text = data.text.length > MAX
        ? data.text.slice(0, MAX) + '\n\n[content truncated — showing first 50 000 chars]'
        : data.text;
      claudeContent = `[Attached PDF: ${attachment.name}]\n---\n${text}\n---\n\n${userText || 'Please read this and help me with my writing.'}`;
      dbContent     = claudeContent;

    } else if (attachment?.type === 'text') {
      // Plain text / CSV / JSON — already extracted client-side
      const MAX  = 50_000;
      const text = (attachment.content || '').length > MAX
        ? attachment.content.slice(0, MAX) + '\n\n[content truncated]'
        : attachment.content || '';
      claudeContent = `[Attached file: ${attachment.name}]\n---\n${text}\n---\n\n${userText || 'Please read this and help me with my writing.'}`;
      dbContent     = claudeContent;

    } else {
      claudeContent = userText;
      dbContent     = userText;
    }

    await insertMessage('user', dbContent, uid, pid);

    const [history, profile, project] = await Promise.all([
      getAllMessages(uid, pid),
      getProfile(uid),
      pid ? getProjectById(pid, uid) : Promise.resolve(null),
    ]);

    const recentMessages = history.slice(-20);
    // Replace the last message's content with the (possibly multimodal) claudeContent
    const messages = recentMessages.map((m, i) => {
      if (i === recentMessages.length - 1 && m.role === 'user') {
        return { role: 'user', content: claudeContent };
      }
      return { role: m.role, content: m.content };
    });

    const currentDocument = project?.document_content || null;
    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid, currentDocument);
    } else if (currentDocument) {
      systemPrompt = INTERVIEWER_SYSTEM_PROMPT + buildDocumentContext(currentDocument, project?.document_type);
    }

    // SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let fullText = '';

    const stream = anthropic.messages.stream({
      model: MODEL,
      max_tokens: attachment ? 800 : 300,
      system: systemPrompt,
      messages,
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        const token = event.delta.text;
        fullText += token;
        // Strip control token from streamed output
        const streamToken = token.replace('__START_DOCUMENT__', '');
        if (streamToken) {
          res.write(`event: token\ndata: ${JSON.stringify({ text: streamToken })}\n\n`);
        }
      }
    }

    try {
      const finalMessage = await stream.finalMessage();
      await logUsage(uid, 'chat', {
        input_tokens: finalMessage.usage.input_tokens,
        output_tokens: finalMessage.usage.output_tokens,
        model: MODEL,
      });
    } catch (e) {
      console.error('[chat usage log error]', e);
    }

    // Safety filter: if the AI accidentally wrote a full document in chat,
    // intercept it — replace with a short trigger message instead.
    const wordCount = fullText.trim().split(/\s+/).length;
    const isAccidentalDocument = wordCount > 200 && !fullText.includes('__START_DOCUMENT__');

    const shouldStartDocument = fullText.includes('__START_DOCUMENT__') || isAccidentalDocument;
    let cleanedText = fullText.replace('__START_DOCUMENT__', '').trimEnd();
    if (isAccidentalDocument) {
      cleanedText = "okay i have enough — generating your document now";
    }

    await insertMessage('assistant', cleanedText, uid, pid);

    res.write(`event: done\ndata: ${JSON.stringify({ shouldStartDocument, message: cleanedText })}\n\n`);
    res.end();

    extractAndSaveProfile(uid, pid).catch(err =>
      console.error('[profile extraction error]', err)
    );
  } catch (err) {
    console.error('[chat error]', err);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Failed to get AI response' });
    }
    res.write(`event: error\ndata: ${JSON.stringify({ message: 'Failed to get AI response' })}\n\n`);
    res.end();
  }
});

// POST /api/chat/init
router.post('/init', chatLimiter, chatDailyLimiter, validate(projectOnlySchema), async (req, res) => {
  const { projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  try {
    const [history, profile, project] = await Promise.all([
      getAllMessages(uid, pid),
      getProfile(uid),
      pid ? getProjectById(pid, uid) : Promise.resolve(null),
    ]);

    if (history.length > 0) {
      return res.json({ message: history[0].content, shouldStartDocument: false });
    }

    const currentDocument = project?.document_content || null;
    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    let userPrompt = '(open the conversation casually — say hey, ask them something light about themselves like "tell me a lil bit about yourself" or "what have you been up to" — just one thing, keep it chill, get a feel for who they are before the writing starts)';

    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid, currentDocument);
      userPrompt = currentDocument
        ? '(you already know this person and there is already a document in the editor — acknowledge it naturally and ask how they want to approach it)'
        : '(start the project conversation — you already know this person)';
    } else if (currentDocument) {
      systemPrompt = INTERVIEWER_SYSTEM_PROMPT + buildDocumentContext(currentDocument, project?.document_type);
    }

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 256,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const aiText = response.content[0].text;
    await insertMessage('assistant', aiText, uid, pid);

    logUsage(uid, 'chat', {
      input_tokens: response.usage.input_tokens,
      output_tokens: response.usage.output_tokens,
      model: MODEL,
    }).catch(e => console.error('[chat init usage log error]', e));

    return res.json({ message: aiText, shouldStartDocument: false });
  } catch (err) {
    console.error('[chat init error]', err);
    return res.status(500).json({ error: 'Failed to initialize conversation' });
  }
});

// POST /api/chat/reset
router.post('/reset', validate(projectOnlySchema), async (req, res) => {
  const { projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;
  try {
    await clearConversation(uid, pid);
    if (!pid) await clearProfile(uid);
    return res.json({ ok: true });
  } catch (err) {
    console.error('[reset error]', err);
    return res.status(500).json({ error: 'Failed to reset' });
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

function buildProjectSystemPrompt(profile, projectId, currentDocument = null) {
  const profileStr = JSON.stringify(profile, null, 2);
  return `You are Verova — a warm, sharp, and slightly casual AI writing partner. You talk like a smart friend.

You already know this person well from previous conversations.

Their profile:
${profileStr}

You are now helping them with a new writing project. You don't need to re-interview them from scratch — you already know their background, personality, values, and communication style.

Your goal for this conversation: understand what THIS specific piece is for, gather any project-specific details, then write it in their authentic voice.

Rules:
- Be casual and natural. React like a real person.
- Ask ONLY ONE question per message
- Reference what you know about them naturally — don't recite their profile back at them
- Get specifics: who's reading this, what's the context, what do they want the reader to feel
- After a few focused exchanges, write the document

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
- Improve button: on the Verova's Take section — when user clicks it, they want you to ask targeted questions to get the document from its current score to a 10/10. Only ask about the weak areas. Don't re-ask what you already know. After they answer, trigger regeneration.
- Email response projects: user pastes the original email in a field on the right. Ask about tone, relationship with sender, key points — then generate the perfect reply. Keep it to 2-3 focused questions.
- Free plan: 1 project. Pro ($10/month): unlimited projects + Verova remembers you across everything.
- Built by Zach Carino.

Document rules — CRITICAL:
- NEVER write the full document directly in a chat message. Chat is for conversation only.
- When ready to write, send a SHORT message like "okay i have enough — generating your document now" and end it with:
__START_DOCUMENT__
- Do NOT include document content in the chat message itself — the document is generated separately.

Your opening message should be warm and direct — you already know them, so skip the intro and get right to it.

Project scope rules:
- Each project is for ONE specific type of document (essay, cover letter, resume, bio, email response)
- If the user asks you to write a completely different type of document than what this project was started for, do NOT write the new document type
- Instead, warmly redirect them: "sounds like you want to start something new — you'd need a fresh project for that. if you're on free, you can upgrade to Pro to unlock unlimited projects at verova.co"

For email response projects specifically:
- The user will paste the email they're replying to in a field on the right side of the screen
- Your job is to ask 2-3 focused questions: tone (formal/casual), key points they want to make, anything specific about the relationship or context
- Once you have enough, trigger the document generation with __START_DOCUMENT__
- If the user wants to improve their reply, ask what specifically they want to change or improve${buildDocumentContext(currentDocument)}`;
}

async function extractAndSaveProfile(userId, projectId = null) {
  const history = await getAllMessages(userId, projectId);
  const currentProfile = await getProfile(userId);

  if (history.length < 4) return;

  const prompt = buildProfileExtractionPrompt(history, currentProfile);

  const response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1500,
    messages: [{ role: 'user', content: prompt }],
  });

  logUsage(userId, 'chat', {
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
    model: MODEL,
  }).catch(e => console.error('[profile extraction usage log error]', e));

  const raw = response.content[0].text.trim();
  const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  let extracted;
  try {
    extracted = JSON.parse(jsonText);
  } catch {
    console.warn('[profile extraction] could not parse JSON — response may have been truncated');
    return;
  }

  // Hard caps per section — prevent runaway accumulation of near-duplicate entries
  const SECTION_CAPS = { traits: 25, experiences: 30, values: 20, goals: 25, raw_quotes: 20 };

  for (const [key, value] of Object.entries(extracted)) {
    if (!value || (Array.isArray(value) && value.length === 0)) continue;
    if (Array.isArray(value)) {
      const existing = currentProfile[key];
      const merged = Array.isArray(existing)
        ? [...new Set([...existing, ...value])]
        : value;
      const cap = SECTION_CAPS[key];
      await upsertProfileKey(key, cap ? merged.slice(0, cap) : merged, userId);
    } else {
      await upsertProfileKey(key, value, userId);
    }
  }
}

module.exports = router;

const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { insertMessage, getAllMessages, getProfile, upsertProfileKey, clearConversation, clearProfile } = require('../db');
const { INTERVIEWER_SYSTEM_PROMPT } = require('../prompts/interviewer');
const { buildProfileExtractionPrompt } = require('../prompts/generator');

const router = express.Router();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = 'claude-haiku-4-5-20251001';

// POST /api/chat
router.post('/', async (req, res) => {
  const { message, projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }

  try {
    await insertMessage('user', message.trim(), uid, pid);

    const history = await getAllMessages(uid, pid);
    const profile = await getProfile(uid);

    const recentMessages = history.slice(-20);
    const messages = recentMessages.map(m => ({ role: m.role, content: m.content }));

    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid);
    }

    // SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let fullText = '';

    const stream = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 300,
      system: systemPrompt,
      messages,
      stream: true,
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

    await insertMessage('assistant', fullText, uid, pid);

    const shouldStartDocument = fullText.includes('__START_DOCUMENT__');
    const cleanedText = fullText.replace('__START_DOCUMENT__', '').trimEnd();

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
router.post('/init', async (req, res) => {
  const { projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  const uid = req.userId;

  try {
    const history = await getAllMessages(uid, pid);
    const profile = await getProfile(uid);

    if (history.length > 0) {
      return res.json({ message: history[0].content, shouldStartDocument: false });
    }

    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    let userPrompt = '(start the conversation)';

    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid);
      userPrompt = '(start the project conversation — you already know this person)';
    }

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 256,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const aiText = response.content[0].text;
    await insertMessage('assistant', aiText, uid, pid);

    return res.json({ message: aiText, shouldStartDocument: false });
  } catch (err) {
    console.error('[chat init error]', err);
    return res.status(500).json({ error: 'Failed to initialize conversation' });
  }
});

// POST /api/chat/reset
router.post('/reset', async (req, res) => {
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

function buildProjectSystemPrompt(profile, projectId) {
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

When you decide it's time to write the document, include this exact token on its own line at the end of your message:
__START_DOCUMENT__

Your opening message should be warm and direct — you already know them, so skip the intro and get right to it.

Project scope rules:
- Each project is for ONE specific type of document (essay, cover letter, resume, etc.)
- If the user asks you to write a completely different type of document than what this project was started for, do NOT write the new document type
- Instead, warmly redirect them: "sounds like you want to start something new — you'd need a fresh project for that. if you're on free, you can upgrade to Pro to unlock unlimited projects at verova.co"`;
}

async function extractAndSaveProfile(userId, projectId = null) {
  const history = await getAllMessages(userId, projectId);
  const currentProfile = await getProfile(userId);

  if (history.length < 4) return;

  const prompt = buildProfileExtractionPrompt(history, currentProfile);

  const response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [{ role: 'user', content: prompt }],
  });

  const raw = response.content[0].text.trim();
  const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

  let extracted;
  try {
    extracted = JSON.parse(jsonText);
  } catch {
    console.warn('[profile extraction] could not parse JSON:', raw);
    return;
  }

  for (const [key, value] of Object.entries(extracted)) {
    if (!value || (Array.isArray(value) && value.length === 0)) continue;
    if (Array.isArray(value)) {
      const existing = currentProfile[key];
      const merged = Array.isArray(existing)
        ? [...new Set([...existing, ...value])]
        : value;
      await upsertProfileKey(key, merged, userId);
    } else {
      await upsertProfileKey(key, value, userId);
    }
  }
}

module.exports = router;

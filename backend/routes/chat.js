const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { insertMessage, getAllMessages, getProfile, upsertProfileKey, getProjectById } = require('../db');
const { INTERVIEWER_SYSTEM_PROMPT } = require('../prompts/interviewer');
const { buildProfileExtractionPrompt } = require('../prompts/generator');

const router = express.Router();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = 'claude-sonnet-4-20250514';

// POST /api/chat
router.post('/', async (req, res) => {
  const { message, projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }

  try {
    await insertMessage('user', message.trim(), 1, pid);

    const history = await getAllMessages(1, pid);
    const profile = await getProfile();

    const messages = history.map(m => ({ role: m.role, content: m.content }));

    // Build system prompt — use project-aware version if we have a profile
    const hasProfile = Object.keys(profile).length > 0;
    let systemPrompt = INTERVIEWER_SYSTEM_PROMPT;
    if (hasProfile && pid) {
      systemPrompt = buildProjectSystemPrompt(profile, pid);
    }

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: systemPrompt,
      messages,
    });

    const aiText = response.content[0].text;
    await insertMessage('assistant', aiText, 1, pid);

    const shouldStartDocument = aiText.includes('__START_DOCUMENT__');
    const cleanedText = aiText.replace('__START_DOCUMENT__', '').trimEnd();

    extractAndSaveProfile(pid).catch(err =>
      console.error('[profile extraction error]', err)
    );

    return res.json({ message: cleanedText, shouldStartDocument });
  } catch (err) {
    console.error('[chat error]', err);
    return res.status(500).json({ error: 'Failed to get AI response' });
  }
});

// POST /api/chat/init
router.post('/init', async (req, res) => {
  const { projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;

  try {
    const history = await getAllMessages(1, pid);
    const profile = await getProfile();

    if (history.length > 0) {
      return res.json({ message: history[0].content, shouldStartDocument: false });
    }

    // Choose opening message based on whether user has a profile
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
    await insertMessage('assistant', aiText, 1, pid);

    return res.json({ message: aiText, shouldStartDocument: false });
  } catch (err) {
    console.error('[chat init error]', err);
    return res.status(500).json({ error: 'Failed to initialize conversation' });
  }
});

// POST /api/chat/reset
router.post('/reset', async (req, res) => {
  const { clearConversation, clearProfile } = require('../db');
  const { projectId } = req.body;
  const pid = projectId ? Number(projectId) : null;
  try {
    await clearConversation(1, pid);
    if (!pid) await clearProfile(); // only clear profile on full reset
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
  return `You are Verve — a warm, sharp, and slightly casual AI writing partner. You talk like a smart friend.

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
- NEVER break character. You are Verve. Always.

When you decide it's time to write the document, include this exact token on its own line at the end of your message:
__START_DOCUMENT__

Your opening message should be warm and direct — you already know them, so skip the intro and get right to it.`;
}

async function extractAndSaveProfile(projectId = null) {
  const history = await getAllMessages(1, projectId);
  const currentProfile = await getProfile();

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
      await upsertProfileKey(key, merged);
    } else {
      await upsertProfileKey(key, value);
    }
  }
}

module.exports = router;

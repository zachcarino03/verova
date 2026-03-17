const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { insertMessage, getAllMessages, getProfile, upsertProfileKey } = require('../db');
const { INTERVIEWER_SYSTEM_PROMPT } = require('../prompts/interviewer');
const { buildProfileExtractionPrompt } = require('../prompts/generator');

const router = express.Router();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = 'claude-sonnet-4-20250514';

// POST /api/chat
router.post('/', async (req, res) => {
  const { message } = req.body;

  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }

  try {
    // 1. Save the user message
    await insertMessage('user', message.trim());

    // 2. Load full conversation history for context
    const history = await getAllMessages();

    // 3. Build messages array for Claude
    const messages = history.map(m => ({
      role: m.role,
      content: m.content,
    }));

    // 4. Call Claude with interviewer system prompt
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: INTERVIEWER_SYSTEM_PROMPT,
      messages,
    });

    const aiText = response.content[0].text;

    // 5. Save AI response
    await insertMessage('assistant', aiText);

    // 6. Check if AI is signalling document generation
    const shouldStartDocument = aiText.includes('__START_DOCUMENT__');
    const cleanedText = aiText.replace('__START_DOCUMENT__', '').trimEnd();

    // 7. Async profile extraction — don't block the response
    extractAndSaveProfile().catch(err =>
      console.error('[profile extraction error]', err)
    );

    return res.json({
      message: cleanedText,
      shouldStartDocument,
    });
  } catch (err) {
    console.error('[chat error]', err);
    return res.status(500).json({ error: 'Failed to get AI response' });
  }
});

// POST /api/chat/init
router.post('/init', async (req, res) => {
  try {
    const history = await getAllMessages();

    if (history.length > 0) {
      return res.json({
        message: history[0].content,
        shouldStartDocument: false,
      });
    }

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 256,
      system: INTERVIEWER_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: '(start the conversation)' }],
    });

    const aiText = response.content[0].text;
    await insertMessage('assistant', aiText);

    return res.json({
      message: aiText,
      shouldStartDocument: false,
    });
  } catch (err) {
    console.error('[chat init error]', err);
    return res.status(500).json({ error: 'Failed to initialize conversation' });
  }
});

// POST /api/chat/reset
router.post('/reset', async (req, res) => {
  const { clearConversation, clearProfile } = require('../db');
  try {
    await clearConversation();
    await clearProfile();
    return res.json({ ok: true });
  } catch (err) {
    console.error('[reset error]', err);
    return res.status(500).json({ error: 'Failed to reset' });
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function extractAndSaveProfile() {
  const history = await getAllMessages();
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

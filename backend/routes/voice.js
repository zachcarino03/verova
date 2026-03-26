const express = require('express');
const cors = require('cors');
const { z } = require('zod');
const { voiceLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');

const router = express.Router();

const ALLOWED_ORIGINS = [
  'https://app.verova.co',
  'http://localhost:5173',
  'http://localhost:5174',
];

const voiceCors = cors({
  origin: (origin, cb) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

// Handle preflight for all voice routes
router.options('*', voiceCors);
router.use(voiceCors);

const speakSchema = z.object({
  text: z.string().min(1, 'text is required').max(1000, 'text too long (max 1000 chars)'),
});

// ---------------------------------------------------------------------------
// Deepgram project ID cache — fetched once, reused for all token requests
// ---------------------------------------------------------------------------
let _dgProjectId = null;
async function getDgProjectId(apiKey) {
  if (_dgProjectId) return _dgProjectId;
  const res = await fetch('https://api.deepgram.com/v1/projects', {
    headers: { Authorization: `Token ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Deepgram projects fetch failed: ${res.status}`);
  const data = await res.json();
  _dgProjectId = data.projects?.[0]?.project_id;
  if (!_dgProjectId) throw new Error('No Deepgram projects found');
  return _dgProjectId;
}

// GET /api/deepgram-token
// Returns a short-lived (60s) Deepgram token for direct browser use.
// The real DEEPGRAM_API_KEY never leaves the server.
router.get('/deepgram-token', async (req, res) => {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Deepgram not configured' });

  try {
    const projectId = await getDgProjectId(apiKey);
    const tokenRes = await fetch(
      `https://api.deepgram.com/v1/projects/${projectId}/keys`,
      {
        method: 'POST',
        headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comment: 'browser-session',
          scopes: ['usage:write'],
          time_to_live_in_seconds: 60,
        }),
      }
    );
    if (!tokenRes.ok) throw new Error(`Token creation failed: ${tokenRes.status}`);
    const data = await tokenRes.json();
    res.json({ token: data.key });
  } catch (err) {
    console.error('[deepgram-token]', err.message);
    res.status(500).json({ error: 'Failed to generate token' });
  }
});

// POST /api/speak
// Uses OpenAI TTS to synthesize speech and streams audio/mpeg back to the client.
// Voice: "nova" — warm, natural, conversational.
router.post('/speak', voiceLimiter, validate(speakSchema), async (req, res) => {
  const { text } = req.body;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('[voice] OPENAI_API_KEY is not set in .env');
    return res.status(503).json({ error: 'OpenAI API key not configured' });
  }

  try {
    const openaiRes = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'tts-1',
        input: text.trim(),
        voice: 'nova',
        response_format: 'mp3',
      }),
    });

    if (!openaiRes.ok) {
      const err = await openaiRes.text();
      console.error('[voice] OpenAI TTS error', openaiRes.status, err);
      return res.status(openaiRes.status).json({ error: 'OpenAI TTS request failed' });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Transfer-Encoding', 'chunked');

    const reader = openaiRes.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    console.error('[speak error]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to generate speech' });
    } else {
      res.end();
    }
  }
});

module.exports = router;

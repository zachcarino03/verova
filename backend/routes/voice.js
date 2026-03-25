const express = require('express');
const { z } = require('zod');
const { voiceLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');

const router = express.Router();

const speakSchema = z.object({
  text: z.string().min(1, 'text is required').max(1000, 'text too long (max 1000 chars)'),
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

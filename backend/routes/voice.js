const express = require('express');
const { z } = require('zod');
const { voiceLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');

const router = express.Router();

const speakSchema = z.object({
  text: z.string().min(1, 'text is required').max(1000, 'text too long (max 1000 chars)'),
});

// POST /api/speak
// Proxies OpenAI TTS — key stays server-side, streams audio directly to browser.
router.post('/speak', voiceLimiter, validate(speakSchema), async (req, res) => {
  const { text } = req.body;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('[voice] OPENAI_API_KEY is not set');
    return res.status(503).json({ error: 'TTS not configured' });
  }

  try {
    const ttsRes = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'tts-1',
        voice: 'nova',
        input: text.trim(),
        response_format: 'mp3',
      }),
    });

    if (!ttsRes.ok) {
      const err = await ttsRes.text();
      console.error('[voice] OpenAI TTS error', ttsRes.status, err);
      return res.status(ttsRes.status).json({ error: 'TTS request failed' });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Transfer-Encoding', 'chunked');
    res.setHeader('Cache-Control', 'no-cache');

    // Pipe OpenAI's stream directly — no buffering, browser gets bytes as they arrive.
    const reader = ttsRes.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
    } finally {
      res.end();
    }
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

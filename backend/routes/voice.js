const express = require('express');
const { z } = require('zod');
const { voiceLimiter } = require('../middleware/rateLimiter');
const { validate } = require('../middleware/validate');

const router = express.Router();

const speakSchema = z.object({
  text: z.string().min(1, 'text is required').max(1000, 'text too long (max 1000 chars)'),
});

// POST /api/speak
// Proxies Deepgram Aura TTS — key stays server-side, browser gets raw audio.
router.post('/speak', voiceLimiter, validate(speakSchema), async (req, res) => {
  const { text } = req.body;

  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    console.error('[voice] DEEPGRAM_API_KEY is not set');
    return res.status(503).json({ error: 'TTS not configured' });
  }

  try {
    const dgRes = await fetch(
      'https://api.deepgram.com/v1/speak?model=aura-asteria-en&encoding=mp3',
      {
        method: 'POST',
        headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim() }),
      }
    );

    if (!dgRes.ok) {
      const err = await dgRes.text();
      console.error('[voice] Deepgram TTS error', dgRes.status, err);
      return res.status(dgRes.status).json({ error: 'Deepgram TTS request failed' });
    }

    // Buffer the full response before sending — iOS Safari's arrayBuffer() can
    // mishandle chunked transfer encoding, causing silent decode failures.
    const reader = dgRes.body.getReader();
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
    const audio = Buffer.concat(chunks.map(c => Buffer.from(c)));

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', totalLength);
    res.setHeader('Cache-Control', 'no-cache');
    res.end(audio);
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

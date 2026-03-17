const express = require('express');
const router = express.Router();

const ELEVENLABS_API_URL = 'https://api.elevenlabs.io/v1/text-to-speech';

// Default to "Rachel" — warm, natural, conversational female voice.
// Override with ELEVENLABS_VOICE_ID env var.
const DEFAULT_VOICE_ID = '21m00Tcm4TlvDq8ikWAM';

// POST /api/speak
// Proxies text to ElevenLabs TTS and streams audio/mpeg back to the client.
// Keeps the API key server-side.
//
// Body: { text: string, voiceId?: string }
router.post('/speak', async (req, res) => {
  const { text, voiceId } = req.body;

  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'text is required' });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error('[voice] ELEVENLABS_API_KEY is not set in .env');
    return res.status(503).json({ error: 'ElevenLabs API key not configured' });
  }

  const voice = voiceId || process.env.ELEVENLABS_VOICE_ID || DEFAULT_VOICE_ID;
  console.log(`[voice] speak → voice=${voice} text="${text.slice(0, 60)}..."`);

  try {
    const elevenRes = await fetch(`${ELEVENLABS_API_URL}/${voice}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        'Accept': 'audio/mpeg',
      },
      body: JSON.stringify({
        text: text.trim(),
        model_id: 'eleven_turbo_v2',
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.82,
          use_speaker_boost: true,
        },
      }),
    });

    if (!elevenRes.ok) {
      const err = await elevenRes.text();
      console.error('[voice] ElevenLabs error', elevenRes.status, err);
      return res.status(elevenRes.status).json({ error: 'ElevenLabs request failed' });
    }

    console.log('[voice] streaming audio back to client');
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Transfer-Encoding', 'chunked');

    // Pipe the audio stream directly to the client
    const reader = elevenRes.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    console.error('[speak error]', err);
    // Only send error header if headers haven't been sent yet
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to generate speech' });
    } else {
      res.end();
    }
  }
});

module.exports = router;

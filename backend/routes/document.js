const express = require('express');
const Anthropic = require('@anthropic-ai/sdk');
const { getAllMessages, getProfile } = require('../db');
const { buildGeneratorPrompt } = require('../prompts/generator');

const router = express.Router();
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = 'claude-sonnet-4-20250514';
const FAST_MODEL = 'claude-haiku-4-5-20251001'; // used for live voice updates

function sendSSE(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// POST /api/stream-document
router.post('/stream-document', async (req, res) => {
  const { documentType = 'essay', projectId = null } = req.body;
  const pid = projectId ? Number(projectId) : null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    const profile = await getProfile(req.userId);
    const conversation = await getAllMessages(req.userId, pid);

    const { system, user } = buildGeneratorPrompt({
      documentType,
      profile,
      conversation,
    });

    sendSSE(res, 'start', { documentType });

    const stream = anthropic.messages.stream({
      model: MODEL,
      max_tokens: 2048,
      system,
      messages: [{ role: 'user', content: user }],
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta?.type === 'text_delta'
      ) {
        sendSSE(res, 'token', { text: event.delta.text });
      }
    }

    const finalMessage = await stream.finalMessage();
    sendSSE(res, 'done', {
      usage: finalMessage.usage,
      stopReason: finalMessage.stop_reason,
    });
  } catch (err) {
    console.error('[stream-document error]', err);
    sendSSE(res, 'error', { message: err.message || 'Streaming failed' });
  } finally {
    res.end();
  }
});

// POST /api/update-document
router.post('/update-document', async (req, res) => {
  const { instruction, currentDocument, documentType = 'essay', projectId = null } = req.body;
  const pid = projectId ? Number(projectId) : null;

  if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
    return res.status(400).json({ error: 'instruction is required' });
  }
  if (!currentDocument || typeof currentDocument !== 'string') {
    return res.status(400).json({ error: 'currentDocument is required' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    const profile = await getProfile(req.userId);
    const conversation = await getAllMessages(req.userId, pid);

    const { system, user } = buildGeneratorPrompt({
      documentType,
      profile,
      conversation,
      instruction: instruction.trim(),
      currentDoc: currentDocument,
    });

    sendSSE(res, 'start', { documentType, instruction });

    // Detect client disconnect and abort the stream early
    let aborted = false;
    res.on('close', () => { aborted = true; });

    const stream = anthropic.messages.stream({
      model: FAST_MODEL,
      max_tokens: 2048,
      system,
      messages: [{ role: 'user', content: user }],
    });

    for await (const event of stream) {
      if (aborted) break;
      if (
        event.type === 'content_block_delta' &&
        event.delta?.type === 'text_delta'
      ) {
        sendSSE(res, 'token', { text: event.delta.text });
      }
    }

    if (!aborted) {
      const finalMessage = await stream.finalMessage();
      sendSSE(res, 'done', {
        usage: finalMessage.usage,
        stopReason: finalMessage.stop_reason,
      });
    }
  } catch (err) {
    console.error('[update-document error]', err);
    sendSSE(res, 'error', { message: err.message || 'Streaming failed' });
  } finally {
    res.end();
  }
});

module.exports = router;

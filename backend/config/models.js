// Central registry of every Claude model Verova calls and how it calls it.
// Change a model here and it changes everywhere.

// Conversation model — interviews, quick replies, profile extraction, live voice
// edits. Latency matters most here (it streams into a chat bubble and is read
// aloud in voice mode), so thinking is off and effort is low. Haiku 5.5 accepts
// `disabled` at effort low/medium/high.
const CHAT_MODEL = 'claude-haiku-5-5';
const CHAT_PARAMS = {
  thinking: { type: 'disabled' },
  output_config: { effort: 'low' },
};

// Writer model — full document generation, Refine, rewrite-in-your-voice and
// the voice-match check. Quality matters most here. Sonnet 5.5 can't turn
// thinking fully off, so it runs adaptive thinking at low effort (a short
// think before writing), with room in max_tokens for it.
//
// Requests go through the beta endpoint so a safety-classifier decline is
// retried server-side on a fallback model instead of failing the user's draft.
const WRITER_MODEL = 'claude-sonnet-5-5';
const WRITER_PARAMS = {
  thinking: { type: 'adaptive' },
  output_config: { effort: 'low' },
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
};
// Extra output budget added to every writer call so thinking never crowds out
// the document itself.
const WRITER_THINKING_HEADROOM = 4000;

// Per-token prices (USD) used by the admin cost dashboard.
const PRICING = {
  'claude-haiku-5-5':          { input: 0.10 / 1e6, output: 0.50 / 1e6 },
  'claude-sonnet-5-5':         { input: 2.00 / 1e6, output: 10.00 / 1e6 },
  // Legacy rows so historical usage still prices correctly.
  'claude-haiku-4-5-20251001': { input: 1.00 / 1e6, output: 5.00 / 1e6 },
  'claude-sonnet-4-20250514':  { input: 3.00 / 1e6, output: 15.00 / 1e6 },
  'claude-sonnet-4-6':         { input: 3.00 / 1e6, output: 15.00 / 1e6 },
};

// Join every text block. Responses can now start with (empty) thinking blocks,
// so `content[0].text` is no longer safe.
function textOf(message) {
  if (!message?.content) return '';
  return message.content
    .filter(b => b.type === 'text')
    .map(b => b.text)
    .join('');
}

function isRefusal(message) {
  return message?.stop_reason === 'refusal';
}

module.exports = {
  CHAT_MODEL,
  CHAT_PARAMS,
  WRITER_MODEL,
  WRITER_PARAMS,
  WRITER_THINKING_HEADROOM,
  PRICING,
  textOf,
  isRefusal,
};

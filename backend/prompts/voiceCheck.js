/**
 * "Sounds like you" check.
 *
 * Compares a draft against everything the user actually told Verova — their
 * interview answers and their voice profile — and reports which lines trace
 * back to them and which read as generic filler. Generic lines come with one
 * concrete question that would let the user replace them with something real.
 */

// Keep the evidence bounded: the most recent interview answers matter most,
// and a 1M-token context doesn't mean we should pay to send all of it.
const MAX_USER_MESSAGES = 60;
const MAX_MESSAGE_CHARS = 1200;

const VOICE_CHECK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['score', 'summary', 'lines'],
  properties: {
    score: {
      type: 'integer',
      description: '0-100: how much of the draft is grounded in the writer\'s own stories, details, and phrasing.',
    },
    summary: {
      type: 'string',
      description: 'One short, encouraging sentence in second person about how much this sounds like them.',
    },
    lines: {
      type: 'array',
      description: 'The 4-8 most telling sentences from the draft, in document order.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['quote', 'verdict', 'why', 'question'],
        properties: {
          quote: {
            type: 'string',
            description: 'A sentence copied EXACTLY, character for character, from the draft.',
          },
          verdict: { type: 'string', enum: ['yours', 'generic'] },
          why: {
            type: 'string',
            description: 'For "yours": what it traces back to (paraphrase their words). For "generic": why it could be anyone\'s.',
          },
          question: {
            type: 'string',
            description: 'For "generic": one specific question that would replace it with something only they could say. Empty string for "yours".',
          },
        },
      },
    },
  },
};

function formatEvidence(profile, conversation) {
  const parts = [];

  const userTurns = (conversation || [])
    .filter(m => m.role === 'user' && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_USER_MESSAGES)
    .map(m => `- ${m.content.trim().slice(0, MAX_MESSAGE_CHARS)}`);
  if (userTurns.length) {
    parts.push(`=== WHAT THEY SAID IN THE INTERVIEW (their own words) ===\n${userTurns.join('\n')}`);
  }

  const list = (label, v) => {
    if (Array.isArray(v) && v.length) parts.push(`${label}:\n${v.map(x => `- ${typeof x === 'string' ? x : JSON.stringify(x)}`).join('\n')}`);
    else if (typeof v === 'string' && v.trim()) parts.push(`${label}: ${v.trim()}`);
  };
  list('Their exact quotes', profile.raw_quotes);
  list('Experiences', profile.experiences);
  list('Values', profile.values);
  list('Goals', profile.goals);
  list('Traits', profile.traits);
  list('Tone', profile.tone);
  list('Writing style markers', profile.style_markers);

  return parts.join('\n\n') || '(No interview or profile yet.)';
}

function buildVoiceCheckPrompt({ documentContent, documentType = 'essay', profile = {}, conversation = [] }) {
  const system = `You check whether a ${documentType} actually sounds like the person it belongs to.

You get two things: evidence of who they are (their own interview answers and a profile distilled from them) and the draft.

A line is "yours" when it carries a specific story, detail, opinion, or turn of phrase that traces back to the evidence.
A line is "generic" when it could appear in anyone's ${documentType} — vague claims ("I have always been passionate about…"), stock transitions, abstract virtues without a moment behind them.

Be fair: don't invent problems, and don't praise filler. Quote sentences exactly as they appear in the draft so they can be highlighted. For each generic line, ask ONE short, specific question in a warm, casual tone that would let them replace it with something real (e.g. "what was the exact moment you realized you liked fixing things?").

Score = roughly the share of the draft that is grounded in their own material. If there is no evidence at all, score on specificity alone and say so in the summary.`;

  const user = `${formatEvidence(profile, conversation)}

=== THE DRAFT ===
${documentContent.trim()}`;

  return { system, user };
}

// Defensive post-processing: keep only quotes that really appear in the draft
// (so the UI can highlight them) and clamp the score.
function sanitizeVoiceCheck(result, documentContent) {
  const doc = documentContent.replace(/\s+/g, ' ');
  const lines = Array.isArray(result?.lines) ? result.lines : [];
  return {
    score: Math.max(0, Math.min(100, Math.round(Number(result?.score) || 0))),
    summary: String(result?.summary || '').slice(0, 300),
    lines: lines
      .filter(l => l && typeof l.quote === 'string' && l.quote.trim().length > 8)
      .filter(l => doc.includes(l.quote.replace(/\s+/g, ' ').trim()))
      .slice(0, 8)
      .map(l => ({
        quote: l.quote.trim(),
        verdict: l.verdict === 'yours' ? 'yours' : 'generic',
        why: String(l.why || '').slice(0, 300),
        question: l.verdict === 'yours' ? '' : String(l.question || '').slice(0, 300),
      })),
  };
}

module.exports = { buildVoiceCheckPrompt, sanitizeVoiceCheck, VOICE_CHECK_SCHEMA };

/**
 * Rate limiting middleware (OWASP A05: Security Misconfiguration)
 *
 * Tiered limiters protect against brute-force and DoS:
 *   - generalLimiter  : broad IP-based cap on all /api routes
 *   - chatLimiter     : per-user per-minute cap on AI chat (costly Claude calls)
 *   - chatDailyLimiter: per-user daily cap on AI chat (bill protection)
 *   - docLimiter      : per-user per-minute cap on document generation/refinement
 *   - docDailyLimiter : per-user daily cap on document generation (bill protection)
 *   - voiceLimiter    : per-user cap on TTS synthesis
 *   - healthLimiter   : IP-based cap on the public health endpoint
 *
 * All limiters are disabled in test environments (NODE_ENV === 'test').
 * Authenticated limiters key on req.userId (set by userSync middleware),
 * so shared IPs (NAT, office networks) don't penalise individual users.
 */

const { default: rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { RATE } = require('../config/limits');

const isTest = process.env.NODE_ENV === 'test';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Standard 429 response body */
function handler(req, res) {
  const retryAfter = Math.ceil(res.getHeader('Retry-After') || 60);
  res.status(429).json({
    error: 'Too many requests — please slow down.',
    retryAfter,
  });
}

/** Skip all limits during automated testing */
const skip = () => isTest;

// ---------------------------------------------------------------------------
// General limiter — applied to ALL /api/* routes (IP-based)
// Catches unauthenticated probing before userSync runs.
// ---------------------------------------------------------------------------
const generalLimiter = rateLimit({
  ...RATE.GENERAL,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip,
  handler,
  message: undefined,
});

// ---------------------------------------------------------------------------
// Chat limiter — POST /api/chat (per authenticated user)
// Claude calls are expensive; 20 messages/min is generous for normal use.
// Daily cap of 200 prevents a single user from burning budget overnight.
// ---------------------------------------------------------------------------
const chatLimiter = rateLimit({
  ...RATE.CHAT_PER_MIN,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

const chatDailyLimiter = rateLimit({
  ...RATE.CHAT_DAILY,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => `daily:${req.userId || ipKeyGenerator(req)}`,
  skip,
  handler,
});

// ---------------------------------------------------------------------------
// Doc limiter — document generation/refinement routes (per authenticated user)
// Daily cap of 50 prevents bulk generation abuse.
// ---------------------------------------------------------------------------
const docLimiter = rateLimit({
  ...RATE.DOC_PER_MIN,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

const docDailyLimiter = rateLimit({
  ...RATE.DOC_DAILY,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => `daily:${req.userId || ipKeyGenerator(req)}`,
  skip,
  handler,
});

const voiceLimiter = rateLimit({
  ...RATE.VOICE_PER_MIN, // sentence streaming sends ~5-8 requests per AI response
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

const healthLimiter = rateLimit({
  ...RATE.HEALTH,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip,
  handler,
});

// Public shared-project view — IP-based, tighter than general to prevent scraping
const sharedLimiter = rateLimit({
  ...RATE.SHARED,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip,
  handler,
});

// Admin endpoints — tight cap since these are internal-only
const adminLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

module.exports = { generalLimiter, chatLimiter, chatDailyLimiter, docLimiter, docDailyLimiter, voiceLimiter, healthLimiter, sharedLimiter, adminLimiter };

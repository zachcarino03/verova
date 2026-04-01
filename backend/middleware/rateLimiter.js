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
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200,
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
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

const chatDailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 hours
  max: 200,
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
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

const docDailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 hours
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => `daily:${req.userId || ipKeyGenerator(req)}`,
  skip,
  handler,
});

const voiceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60, // sentence streaming sends ~5-8 requests per AI response
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  keyGenerator: (req) => req.userId || ipKeyGenerator(req),
  skip,
  handler,
});

const healthLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip,
  handler,
});

// Public shared-project view — IP-based, tighter than general to prevent scraping
const sharedLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  skip,
  handler,
});

module.exports = { generalLimiter, chatLimiter, chatDailyLimiter, docLimiter, docDailyLimiter, voiceLimiter, healthLimiter, sharedLimiter };

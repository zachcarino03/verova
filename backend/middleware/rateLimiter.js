/**
 * Rate limiting middleware (OWASP A05: Security Misconfiguration)
 *
 * Tiered limiters protect against brute-force and DoS:
 *   - generalLimiter : broad IP-based cap on all /api routes
 *   - chatLimiter    : per-user cap on AI chat (costly Claude calls)
 *   - docLimiter     : per-user cap on document generation/refinement
 *   - voiceLimiter   : per-user cap on TTS synthesis
 *   - healthLimiter  : IP-based cap on the public health endpoint
 *
 * All limiters are disabled in test environments (NODE_ENV === 'test').
 * Authenticated limiters key on req.userId (set by userSync middleware),
 * so shared IPs (NAT, office networks) don't penalise individual users.
 */

const rateLimit = require('express-rate-limit');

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
  standardHeaders: true, // Return RateLimit-* headers (RFC 6585)
  legacyHeaders: false,
  skip,
  handler,
  message: undefined, // handled by `handler`
});

// ---------------------------------------------------------------------------
// Chat limiter — POST /api/chat (per authenticated user)
// Claude calls are expensive; 20 messages/min is generous for normal use.
// ---------------------------------------------------------------------------
const chatLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  // Key by userId after auth — fallback to IP for unauthenticated requests
  keyGenerator: (req) => req.userId || req.ip,
  skip,
  handler,
});

// ---------------------------------------------------------------------------
// Document limiter — stream/update/critique endpoints (per authenticated user)
// Generation is the heaviest operation; 10/min is still comfortable.
// ---------------------------------------------------------------------------
const docLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId || req.ip,
  skip,
  handler,
});

// ---------------------------------------------------------------------------
// Voice limiter — POST /api/speak (per authenticated user)
// ---------------------------------------------------------------------------
const voiceLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId || req.ip,
  skip,
  handler,
});

// ---------------------------------------------------------------------------
// Health limiter — GET /api/health (IP-based, public endpoint)
// ---------------------------------------------------------------------------
const healthLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip,
  handler,
});

module.exports = { generalLimiter, chatLimiter, docLimiter, voiceLimiter, healthLimiter };

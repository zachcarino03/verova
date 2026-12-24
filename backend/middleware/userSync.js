const { verifyToken, createClerkClient } = require('@clerk/backend');
const { upsertUser } = require('../db');
const logger = require('../logger');

const clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

// ---------------------------------------------------------------------------
// Resolved-user cache
//
// Resolving a Clerk ID to a local user row costs three sequential round trips
// to Postgres (and a Clerk API call whenever the JWT carries no email claim).
// That ran on EVERY authenticated request, so a chat turn paid it before the
// handler even started. The mapping changes ~never, so cache it.
//
// TTL is deliberately short: under PM2 cluster mode each worker holds its own
// copy, so an invalidation from a webhook only reaches the worker that handled
// it. 60s means any staleness the other workers see expires on its own. Nothing
// gated on entitlement reads req.user.plan — routes/projects.js re-queries the
// plan directly — so the only thing a stale row affects is prompt wording.
// ---------------------------------------------------------------------------
const USER_CACHE_TTL = 60_000;
const USER_CACHE_MAX = 5_000;
const _userCache = new Map();

function cacheGet(clerkUserId) {
  const hit = _userCache.get(clerkUserId);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    _userCache.delete(clerkUserId);
    return null;
  }
  return hit.user;
}

function cacheSet(clerkUserId, user) {
  // Cheapest possible bound: the map is insertion-ordered, so the first key is
  // the oldest write. Evict a few at a time rather than on every single set.
  if (_userCache.size >= USER_CACHE_MAX) {
    for (const key of _userCache.keys()) {
      _userCache.delete(key);
      if (_userCache.size < USER_CACHE_MAX * 0.9) break;
    }
  }
  _userCache.set(clerkUserId, { user, expiresAt: Date.now() + USER_CACHE_TTL });
}

/** Drop a cached user so the next request re-reads the row (e.g. after a plan change). */
function invalidateUser(clerkUserId) {
  if (clerkUserId) _userCache.delete(String(clerkUserId));
}

/** The user's primary email if verified, else any verified one, else null. */
function verifiedEmail(clerkUser) {
  const verified = (clerkUser.emailAddresses ?? []).filter(e => e.verification?.status === 'verified');
  const primary = verified.find(e => e.id === clerkUser.primaryEmailAddressId);
  return (primary ?? verified[0])?.emailAddress ?? null;
}

/**
 * Verifies the Clerk Bearer token and resolves to a local integer user ID.
 * Sets req.userId (integer) for use in all route handlers.
 */
async function userSync(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const token = authHeader.slice(7);
    const result = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });

    // verifyToken returns { data, errors } — handle both throw and return patterns
    const payload = result?.data ?? result;
    const errors = result?.errors;

    if (errors?.length || !payload?.sub) {
      logger.warn('[userSync] token verification failed', { errorCount: errors?.length ?? 0 });
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const clerkUserId = payload.sub;

    const cached = cacheGet(clerkUserId);
    if (cached) {
      req.userId = cached.id;
      req.user = cached;
      return next();
    }

    // upsertUser hands an existing account to whoever holds its email, so only a
    // verified address may reach it. Trust the token's email only when it also
    // carries email_verified; otherwise ask Clerk. Adding both claims to the JWT
    // template skips this round trip (at most once per TTL per user).
    let email = payload.email_verified === true ? payload.email || null : null;

    if (!email) {
      try {
        const clerkUser = await clerkClient.users.getUser(clerkUserId);
        email = verifiedEmail(clerkUser);
      } catch (e) {
        logger.warn('[userSync] could not fetch email from Clerk', { clerkUserId });
      }
    }

    const user = await upsertUser(clerkUserId, email);
    if (!user) {
      logger.error('[userSync] upsertUser returned null');
      return res.status(500).json({ error: 'Failed to resolve user' });
    }

    cacheSet(clerkUserId, user);

    req.userId = user.id;
    req.user = user;
    next();
  } catch (err) {
    logger.error('[userSync error]', { message: err.message });
    res.status(500).json({ error: 'Failed to resolve user' });
  }
}

module.exports = { userSync, invalidateUser };

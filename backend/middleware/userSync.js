const { verifyToken, createClerkClient } = require('@clerk/backend');
const { upsertUser } = require('../db');
const logger = require('../logger');

const clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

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
    let email = payload.email || null;

    // If email not in token, fetch from Clerk API so the email-based merge works
    if (!email) {
      try {
        const clerkUser = await clerkClient.users.getUser(clerkUserId);
        email = clerkUser.emailAddresses?.[0]?.emailAddress || null;
      } catch (e) {
        logger.warn('[userSync] could not fetch email from Clerk', { clerkUserId });
      }
    }

    const user = await upsertUser(clerkUserId, email);
    if (!user) {
      logger.error('[userSync] upsertUser returned null');
      return res.status(500).json({ error: 'Failed to resolve user' });
    }

    req.userId = user.id;
    req.user = user;
    next();
  } catch (err) {
    logger.error('[userSync error]', { message: err.message });
    res.status(500).json({ error: 'Failed to resolve user' });
  }
}

module.exports = { userSync };

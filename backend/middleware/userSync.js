const { verifyToken } = require('@clerk/backend');
const { upsertUser } = require('../db');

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
      console.error('[userSync] token verify failed:', JSON.stringify(errors), 'payload:', JSON.stringify(payload));
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const clerkUserId = payload.sub;
    const email = payload.email || null;

    const user = await upsertUser(clerkUserId, email);
    if (!user) {
      console.error('[userSync] upsertUser returned null for', clerkUserId);
      return res.status(500).json({ error: 'Failed to resolve user' });
    }

    req.userId = user.id;
    next();
  } catch (err) {
    console.error('[userSync error]', err.message, err.stack);
    res.status(500).json({ error: 'Failed to resolve user' });
  }
}

module.exports = { userSync };

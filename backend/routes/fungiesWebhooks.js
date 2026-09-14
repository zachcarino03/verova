const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { archiveExcessProjects } = require('./webhooks');
const logger = require('../logger');
const { invalidateUser } = require('../middleware/userSync');

const router = express.Router();

// POST /api/webhooks/fungies
// Raw body required for HMAC-SHA256 signature verification.
// Must be mounted in server.js BEFORE express.json().
router.post('/fungies', express.raw({ type: '*/*' }), async (req, res) => {
  const secret = process.env.FUNGIES_WEBHOOK_SECRET;
  if (!secret) {
    logger.error('[fungies webhook] FUNGIES_WEBHOOK_SECRET not set');
    return res.status(503).json({ error: 'Webhook not configured' });
  }

  const sigHeader = req.headers['x-fngs-signature'];
  if (!sigHeader) return res.status(400).json({ error: 'Missing x-fngs-signature header' });

  const hmac = crypto.createHmac('sha256', secret).update(req.body.toString()).digest('hex');
  const digest = `sha256_${hmac}`;

  let valid = false;
  try {
    valid = crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(sigHeader));
  } catch {
    valid = false;
  }
  if (!valid) {
    logger.warn('[fungies webhook] Invalid signature');
    return res.status(401).json({ error: 'Invalid signature' });
  }

  let payload;
  try {
    payload = JSON.parse(req.body.toString());
  } catch {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  const { idempotencyKey, type, data } = payload;

  // Deduplicate — Fungies retries on failure; ignore already-processed events
  try {
    await pool.query('INSERT INTO webhook_events (fungies_id) VALUES ($1)', [idempotencyKey]);
  } catch {
    logger.info('[fungies webhook] Duplicate event ignored', { idempotencyKey });
    return res.json({ ok: true });
  }

  logger.info('[fungies webhook] event', { type });

  try {
    const ACTIVE_EVENTS = ['subscription_created', 'subscription_updated', 'subscription_interval'];
    const INACTIVE_EVENTS = ['subscription_cancelled'];

    if (ACTIVE_EVENTS.includes(type)) {
      await upsertFungiesSubscription({
        fungiesUserId: data?.user?.id,
        clerkUserId: extractClerkUserId(data),
        subscriptionId: data?.subscription?.id,
        plan: 'pro',
        currentPeriodEndsAt: msToIso(data?.subscription?.currentIntervalEnd),
      });
    } else if (INACTIVE_EVENTS.includes(type)) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const userId = await upsertFungiesSubscription({
          fungiesUserId: data?.user?.id,
          clerkUserId: extractClerkUserId(data),
          subscriptionId: data?.subscription?.id,
          plan: 'free',
          currentPeriodEndsAt: msToIso(data?.subscription?.currentIntervalEnd),
        }, client);
        if (userId) await archiveExcessProjects(userId, client);
        await client.query('COMMIT');
      } catch (txErr) {
        await client.query('ROLLBACK');
        throw txErr;
      } finally {
        client.release();
      }
    } else {
      logger.info('[fungies webhook] Unhandled event, ignoring', { type });
    }

    res.json({ ok: true });
  } catch (err) {
    logger.error('[fungies webhook] Processing error', { message: err.message, stack: err.stack });
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Fungies' documented example payloads don't show where the checkout's
// clerk_user_id customField actually lands on the webhook body, so this
// checks every plausible location defensively.
function extractClerkUserId(data) {
  return data?.customFields?.clerk_user_id
    || data?.subscription?.customFields?.clerk_user_id
    || data?.user?.customFields?.clerk_user_id
    || data?.user?.internalId
    || null;
}

function msToIso(ms) {
  return ms ? new Date(ms).toISOString() : null;
}

// Looks up the user by fungies_user_id first (set on prior events), falling
// back to the clerk_user_id custom field for first-time activation.
async function upsertFungiesSubscription({ fungiesUserId, clerkUserId, subscriptionId, plan, currentPeriodEndsAt }, db = pool) {
  let user;
  if (fungiesUserId) {
    const r = await db.query('SELECT id, clerk_user_id FROM users WHERE fungies_user_id = $1', [fungiesUserId]);
    user = r.rows[0];
  }
  if (!user && clerkUserId) {
    const r = await db.query('SELECT id, clerk_user_id FROM users WHERE clerk_user_id = $1', [clerkUserId]);
    user = r.rows[0];
  }
  if (!user) {
    logger.warn('[fungies webhook] No matching user found', { fungiesUserId, clerkUserId, subscriptionId });
    return;
  }

  await db.query(
    `UPDATE users
     SET plan = $1, fungies_subscription_id = $2, fungies_user_id = $3, current_period_ends_at = $4
     WHERE id = $5`,
    [plan, subscriptionId, fungiesUserId, currentPeriodEndsAt, user.id]
  );

  // The plan just changed under userSync's cached copy of this row.
  invalidateUser(user.clerk_user_id);

  logger.info('[fungies webhook] User plan updated', { userId: user.id, plan });
  return user.id;
}

module.exports = router;

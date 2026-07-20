const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { archiveExcessProjects } = require('./webhooks');
const logger = require('../logger');

const router = express.Router();

// POST /api/webhooks/paddle
// Raw body required for HMAC-SHA256 signature verification.
// Must be mounted in server.js BEFORE express.json().
router.post('/paddle', express.raw({ type: '*/*' }), async (req, res) => {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!secret) {
    logger.error('[paddle webhook] PADDLE_WEBHOOK_SECRET not set');
    return res.status(503).json({ error: 'Webhook not configured' });
  }

  const sigHeader = req.headers['paddle-signature'];
  if (!sigHeader) return res.status(400).json({ error: 'Missing paddle-signature header' });

  const parts = Object.fromEntries(sigHeader.split(';').map(p => p.split('=')));
  const { ts, h1 } = parts;
  if (!ts || !h1) return res.status(400).json({ error: 'Malformed paddle-signature header' });

  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(`${ts}:${req.body}`);
  const digest = hmac.digest('hex');

  let valid = false;
  try {
    valid = crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(h1));
  } catch {
    valid = false;
  }
  if (!valid) {
    logger.warn('[paddle webhook] Invalid signature');
    return res.status(401).json({ error: 'Invalid signature' });
  }

  let payload;
  try {
    payload = JSON.parse(req.body.toString());
  } catch {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  const event = payload.event_type;
  const data = payload.data;
  const eventId = payload.event_id;

  logger.info('[paddle webhook] event', { event });

  // Deduplicate — Paddle retries on failure; ignore already-processed events
  try {
    await pool.query('INSERT INTO webhook_events (paddle_id) VALUES ($1)', [eventId]);
  } catch {
    logger.info('[paddle webhook] Duplicate event ignored', { eventId });
    return res.json({ ok: true });
  }

  try {
    const ACTIVE_EVENTS = ['subscription.created', 'subscription.activated', 'subscription.updated', 'subscription.resumed', 'subscription.trialing', 'subscription.imported'];
    const INACTIVE_EVENTS = ['subscription.canceled', 'subscription.paused'];

    if (ACTIVE_EVENTS.includes(event)) {
      const isPro = ['active', 'trialing'].includes(data?.status);
      await upsertPaddleSubscription({
        clerkUserId: data?.custom_data?.clerk_user_id,
        subscriptionId: data?.id,
        customerId: data?.customer_id,
        plan: isPro ? 'pro' : 'free',
        currentPeriodEndsAt: data?.current_billing_period?.ends_at || null,
      });
    } else if (INACTIVE_EVENTS.includes(event)) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const userId = await upsertPaddleSubscription({
          clerkUserId: data?.custom_data?.clerk_user_id,
          subscriptionId: data?.id,
          customerId: data?.customer_id,
          plan: 'free',
          currentPeriodEndsAt: data?.current_billing_period?.ends_at || null,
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
      logger.info('[paddle webhook] Unhandled event, ignoring', { event });
    }

    res.json({ ok: true });
  } catch (err) {
    logger.error('[paddle webhook] Processing error', { message: err.message, stack: err.stack });
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

async function upsertPaddleSubscription({ clerkUserId, subscriptionId, customerId, plan, currentPeriodEndsAt }, db = pool) {
  if (!clerkUserId) {
    logger.warn('[paddle webhook] No clerk_user_id in custom_data', { subscriptionId });
    return;
  }

  const r = await db.query('SELECT id FROM users WHERE clerk_user_id = $1', [clerkUserId]);
  const user = r.rows[0];
  if (!user) {
    logger.warn('[paddle webhook] No matching user found', { clerkUserId });
    return;
  }

  await db.query(
    `UPDATE users
     SET plan = $1, paddle_subscription_id = $2, paddle_customer_id = $3, current_period_ends_at = $4
     WHERE id = $5`,
    [plan, subscriptionId, customerId, currentPeriodEndsAt, user.id]
  );

  logger.info('[paddle webhook] User plan updated', { userId: user.id, plan });
  return user.id;
}

module.exports = router;

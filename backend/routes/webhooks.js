const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');

const router = express.Router();

// POST /api/webhooks/lemonsqueezy
// Raw body required for HMAC-SHA256 signature verification.
// Must be mounted in server.js BEFORE express.json() middleware.
router.post('/lemonsqueezy', express.raw({ type: '*/*' }), async (req, res) => {
  const secret = process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[webhook] LEMON_SQUEEZY_WEBHOOK_SECRET not set');
    return res.status(503).json({ error: 'Webhook not configured' });
  }

  const signature = req.headers['x-signature'];
  if (!signature) return res.status(400).json({ error: 'Missing x-signature header' });

  // Verify HMAC-SHA256
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(req.body);
  const digest = hmac.digest('hex');

  let valid = false;
  try {
    valid = crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(signature));
  } catch {
    valid = false;
  }
  if (!valid) {
    console.warn('[webhook] Invalid signature');
    return res.status(401).json({ error: 'Invalid signature' });
  }

  let payload;
  try {
    payload = JSON.parse(req.body.toString());
  } catch {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }

  const event = payload.meta?.event_name;
  const attrs = payload.data?.attributes;
  const customData = payload.meta?.custom_data;

  console.log('[webhook] Lemon Squeezy event:', event);

  try {
    const ACTIVE_EVENTS = ['subscription_created', 'subscription_updated', 'subscription_resumed', 'subscription_unpaused'];
    const INACTIVE_EVENTS = ['subscription_cancelled', 'subscription_expired', 'subscription_paused'];

    if (ACTIVE_EVENTS.includes(event)) {
      const isPro = ['active', 'trialing'].includes(attrs?.status);
      await upsertSubscription({
        clerkUserId: customData?.user_id,
        customerEmail: attrs?.user_email,
        subscriptionId: String(payload.data?.id),
        customerId: String(attrs?.customer_id),
        plan: isPro ? 'pro' : 'free',
        currentPeriodEndsAt: attrs?.renews_at || attrs?.ends_at || null,
      });
    } else if (INACTIVE_EVENTS.includes(event)) {
      const userId = await upsertSubscription({
        clerkUserId: customData?.user_id,
        customerEmail: attrs?.user_email,
        subscriptionId: String(payload.data?.id),
        customerId: String(attrs?.customer_id),
        plan: 'free',
        currentPeriodEndsAt: attrs?.ends_at || null,
      });
      if (userId) await archiveExcessProjects(userId);
    } else {
      console.log('[webhook] Unhandled event, ignoring:', event);
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('[webhook] Processing error:', err.message);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

async function upsertSubscription({ clerkUserId, customerEmail, subscriptionId, customerId, plan, currentPeriodEndsAt }) {
  // Find user by Clerk ID (from custom checkout data) or fall back to email
  let user = null;

  if (clerkUserId) {
    const r = await pool.query('SELECT id FROM users WHERE clerk_user_id = $1', [clerkUserId]);
    user = r.rows[0] ?? null;
  }

  if (!user && customerEmail) {
    const r = await pool.query('SELECT id FROM users WHERE email = $1', [customerEmail]);
    user = r.rows[0] ?? null;
  }

  if (!user) {
    console.warn('[webhook] No matching user found for clerk_id:', clerkUserId, 'email:', customerEmail);
    return;
  }

  await pool.query(
    `UPDATE users
     SET plan = $1, ls_subscription_id = $2, ls_customer_id = $3, current_period_ends_at = $4
     WHERE id = $5`,
    [plan, subscriptionId, customerId, currentPeriodEndsAt, user.id]
  );

  console.log('[webhook] User', user.id, '→ plan:', plan);
  return user.id;
}

async function archiveExcessProjects(userId) {
  const result = await pool.query(
    `UPDATE projects
     SET archived = TRUE, updated_at = NOW()
     WHERE user_id = $1
       AND archived = FALSE
       AND id != (
         SELECT id FROM projects
         WHERE user_id = $1 AND archived = FALSE
         ORDER BY updated_at DESC
         LIMIT 1
       )`,
    [userId]
  );
  const count = result.rowCount ?? 0;
  if (count > 0) console.log('[webhook] Archived', count, 'excess project(s) for user', userId);
}

module.exports = router;

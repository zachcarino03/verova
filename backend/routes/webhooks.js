const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { Resend } = require('resend');
const logger = require('../logger');
const { invalidateUser } = require('../middleware/userSync');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const router = express.Router();

// POST /api/webhooks/lemonsqueezy
// Raw body required for HMAC-SHA256 signature verification.
// Must be mounted in server.js BEFORE express.json() middleware.
router.post('/lemonsqueezy', express.raw({ type: '*/*' }), async (req, res) => {
  const secret = process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  if (!secret) {
    logger.error('[webhook] LEMON_SQUEEZY_WEBHOOK_SECRET not set');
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
    logger.warn('[webhook] Invalid signature');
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
  const lemonId = `${event}:${payload.data?.id}`;

  logger.info('[webhook] Lemon Squeezy event', { event });

  // Deduplicate — LemonSqueezy retries on failure; ignore already-processed events
  try {
    await pool.query('INSERT INTO webhook_events (lemon_id) VALUES ($1)', [lemonId]);
  } catch {
    logger.info('[webhook] Duplicate event ignored', { lemonId });
    return res.json({ ok: true });
  }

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
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const userId = await upsertSubscription({
          clerkUserId: customData?.user_id,
          customerEmail: attrs?.user_email,
          subscriptionId: String(payload.data?.id),
          customerId: String(attrs?.customer_id),
          plan: 'free',
          currentPeriodEndsAt: attrs?.ends_at || null,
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
      logger.info('[webhook] Unhandled event, ignoring', { event });
    }

    res.json({ ok: true });
  } catch (err) {
    logger.error('[webhook] Processing error', { message: err.message, stack: err.stack });
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

async function upsertSubscription({ clerkUserId, customerEmail, subscriptionId, customerId, plan, currentPeriodEndsAt }, db = pool) {
  // Find user by Clerk ID (from custom checkout data) or fall back to email
  let user = null;

  if (clerkUserId) {
    const r = await db.query('SELECT id, clerk_user_id FROM users WHERE clerk_user_id = $1', [clerkUserId]);
    user = r.rows[0] ?? null;
  }

  if (!user && customerEmail) {
    const r = await db.query('SELECT id, clerk_user_id FROM users WHERE email = $1', [customerEmail]);
    user = r.rows[0] ?? null;
  }

  if (!user) {
    logger.warn('[webhook] No matching user found', { clerkUserId, customerEmail });
    return;
  }

  await db.query(
    `UPDATE users
     SET plan = $1, ls_subscription_id = $2, ls_customer_id = $3, current_period_ends_at = $4
     WHERE id = $5`,
    [plan, subscriptionId, customerId, currentPeriodEndsAt, user.id]
  );

  // The plan just changed under userSync's cached copy of this row.
  invalidateUser(user.clerk_user_id);

  logger.info('[webhook] User plan updated', { userId: user.id, plan });
  return user.id;
}

async function archiveExcessProjects(userId, db = pool) {
  const result = await db.query(
    `UPDATE projects
     SET archived = TRUE, updated_at = NOW()
     WHERE user_id = $1
       AND archived = FALSE
       AND id NOT IN (
         SELECT id FROM projects
         WHERE user_id = $1 AND archived = FALSE
         ORDER BY updated_at DESC
         LIMIT 3
       )`,
    [userId]
  );
  const count = result.rowCount ?? 0;
  if (count === 0) return;

  logger.info('[webhook] Archived excess projects', { count, userId });

  // Set in-app notice flag (uses same db handle so it's inside the transaction if one is active)
  await db.query(`UPDATE users SET show_archive_notice = TRUE WHERE id = $1`, [userId]);

  // Send email if Resend is configured
  if (!resend) return;
  try {
    const { rows } = await pool.query(`SELECT email FROM users WHERE id = $1`, [userId]);
    const email = rows[0]?.email;
    if (!email) return;

    await resend.emails.send({
      from: 'Verova <hello@verova.co>',
      to: email,
      subject: 'Your extra projects have been archived',
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:0 auto;color:#1a1a2e;padding:40px 24px">
          <p style="font-size:22px;font-weight:600;margin-bottom:8px">Your projects have been archived</p>
          <p style="color:#555;line-height:1.6;margin-bottom:20px">
            Since your Pro subscription has ended, your account is now on the free plan,
            which includes <strong>3 active projects</strong>. Your 3 most recently
            updated projects are still active — the rest have been archived.
          </p>
          <p style="color:#555;line-height:1.6;margin-bottom:20px">
            Archived projects aren't deleted. You can access them anytime from your
            project list, or upgrade back to Pro to restore everything instantly.
          </p>
          <a href="https://app.verova.co" style="display:inline-block;background:#f5a623;color:#0a0a0f;text-decoration:none;padding:12px 28px;border-radius:100px;font-weight:600;font-size:15px">
            Open Verova →
          </a>
          <p style="color:#aaa;font-size:13px;margin-top:32px">
            Questions? Reply to this email or reach us at verova.info@gmail.com
          </p>
        </div>
      `,
    });
    logger.info('[webhook] Archive notice email sent', { email });
  } catch (err) {
    logger.error('[webhook] Failed to send archive email', { message: err.message });
  }
}

module.exports = router;
module.exports.archiveExcessProjects = archiveExcessProjects;

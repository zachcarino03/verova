const crypto = require('crypto');

async function createUser(pool, clerkUserId, { email = null, plan = 'free' } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO users (clerk_user_id, email, plan)
     VALUES ($1, $2, $3)
     ON CONFLICT (clerk_user_id) DO UPDATE
       SET plan = EXCLUDED.plan, email = COALESCE(EXCLUDED.email, users.email)
     RETURNING *`,
    [clerkUserId, email, plan]
  );
  return rows[0];
}

async function deleteUser(pool, clerkUserId) {
  await pool.query('DELETE FROM users WHERE clerk_user_id = $1', [clerkUserId]);
}

// Build a raw body + HMAC signature for a LemonSqueezy webhook payload.
function makeWebhook(payload) {
  const secret = process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
  const body = JSON.stringify(payload);
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return { body, sig };
}

// Build a raw body + Paddle-Signature header ("ts=...;h1=...") for a Paddle webhook payload.
function makePaddleWebhook(payload) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  const body = JSON.stringify(payload);
  const ts = Math.floor(Date.now() / 1000);
  const h1 = crypto.createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex');
  return { body, sig: `ts=${ts};h1=${h1}` };
}

module.exports = { createUser, deleteUser, makeWebhook, makePaddleWebhook };

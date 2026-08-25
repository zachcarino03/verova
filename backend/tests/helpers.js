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

// Build a raw body + X-Fngs-Signature header ("sha256_<hex>") for a Fungies webhook payload.
function makeFungiesWebhook(payload) {
  const secret = process.env.FUNGIES_WEBHOOK_SECRET;
  const body = JSON.stringify(payload);
  const sig = `sha256_${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
  return { body, sig };
}

module.exports = { createUser, deleteUser, makeWebhook, makeFungiesWebhook };

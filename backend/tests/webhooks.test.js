const request = require('supertest');
const app = require('../server');
const { pool, init } = require('../db');
const { createUser, deleteUser, makeWebhook } = require('./helpers');

const CLERK_ID = `test_wh_${Date.now()}`;
const EMAIL    = `webhook-${Date.now()}@test.example`;

// Builds a minimal LemonSqueezy subscription payload.
function subEvent(eventName, { status = 'active', subId = null } = {}) {
  return {
    meta: { event_name: eventName, custom_data: { user_id: CLERK_ID } },
    data: {
      id: subId ?? `sub_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      attributes: {
        status,
        user_email: EMAIL,
        customer_id: 'cust_test',
        renews_at: new Date(Date.now() + 30 * 86400000).toISOString(),
        ends_at: new Date(Date.now() + 30 * 86400000).toISOString(),
      },
    },
  };
}

function post(body, sig) {
  return request(app)
    .post('/api/webhooks/lemonsqueezy')
    .set('Content-Type', 'application/json')
    .set('x-signature', sig ?? 'bad')
    .send(body);
}

beforeAll(async () => {
  await init();
  // Clear leftover webhook_events so deduplication tests start clean
  await pool.query('DELETE FROM webhook_events');
  await createUser(pool, CLERK_ID, { email: EMAIL, plan: 'free' });
});

afterAll(async () => {
  await deleteUser(pool, CLERK_ID);
  await pool.query('DELETE FROM webhook_events');
});

describe('webhook signature verification', () => {
  test('missing x-signature → 400', async () => {
    const res = await request(app)
      .post('/api/webhooks/lemonsqueezy')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(subEvent('subscription_created')));
    expect(res.status).toBe(400);
  });

  test('wrong signature → 401', async () => {
    const res = await post(JSON.stringify(subEvent('subscription_created')), 'deadbeef');
    expect(res.status).toBe(401);
  });
});

describe('subscription lifecycle', () => {
  test('subscription_created (active) upgrades user to pro', async () => {
    const payload = subEvent('subscription_created', { status: 'active' });
    const { body, sig } = makeWebhook(payload);

    const res = await post(body, sig);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const { rows } = await pool.query(
      'SELECT plan FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('pro');
  });

  test('subscription_cancelled downgrades user to free', async () => {
    await pool.query("UPDATE users SET plan = 'pro' WHERE clerk_user_id = $1", [CLERK_ID]);

    const payload = subEvent('subscription_cancelled');
    const { body, sig } = makeWebhook(payload);

    const res = await post(body, sig);
    expect(res.status).toBe(200);

    const { rows } = await pool.query(
      'SELECT plan FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('free');
  });

  test('subscription_cancelled archives projects beyond the free limit', async () => {
    // Give the user pro so they can have more than 3 active projects
    await pool.query("UPDATE users SET plan = 'pro' WHERE clerk_user_id = $1", [CLERK_ID]);
    const { rows: userRows } = await pool.query(
      'SELECT id FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    const userId = userRows[0].id;

    // Create 5 projects directly
    for (let i = 0; i < 5; i++) {
      await pool.query(
        'INSERT INTO projects (user_id, title) VALUES ($1, $2)',
        [userId, `Archive Test Project ${i}`]
      );
    }

    const payload = subEvent('subscription_cancelled');
    const { body, sig } = makeWebhook(payload);
    await post(body, sig);

    const { rows: active } = await pool.query(
      'SELECT id FROM projects WHERE user_id = $1 AND archived = FALSE', [userId]
    );
    const { rows: archived } = await pool.query(
      'SELECT id FROM projects WHERE user_id = $1 AND archived = TRUE', [userId]
    );

    expect(active.length).toBe(3);
    expect(archived.length).toBe(2);
  });

  test('unknown event type is ignored gracefully', async () => {
    const payload = { meta: { event_name: 'order_created' }, data: { id: 'x', attributes: {} } };
    const { body, sig } = makeWebhook(payload);
    const res = await post(body, sig);
    expect(res.status).toBe(200);
  });
});

describe('webhook deduplication', () => {
  const FIXED_SUB_ID = 'dup_test_sub_id';

  afterEach(async () => {
    await pool.query(
      'DELETE FROM webhook_events WHERE lemon_id = $1',
      [`subscription_created:${FIXED_SUB_ID}`]
    );
  });

  test('same event sent twice returns 200 both times (idempotent)', async () => {
    const payload = subEvent('subscription_created', { subId: FIXED_SUB_ID });
    const { body, sig } = makeWebhook(payload);

    const res1 = await post(body, sig);
    const res2 = await post(body, sig);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    // Still only one event row
    const { rows } = await pool.query(
      'SELECT COUNT(*) AS n FROM webhook_events WHERE lemon_id = $1',
      [`subscription_created:${FIXED_SUB_ID}`]
    );
    expect(Number(rows[0].n)).toBe(1);
  });
});

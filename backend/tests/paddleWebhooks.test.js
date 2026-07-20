const request = require('supertest');
const app = require('../server');
const { pool, init } = require('../db');
const { createUser, deleteUser, makePaddleWebhook } = require('./helpers');

const CLERK_ID = `test_pdl_${Date.now()}`;
const EMAIL    = `paddle-webhook-${Date.now()}@test.example`;

// Builds a minimal Paddle subscription webhook payload.
function subEvent(eventType, { status = 'active', subId = null } = {}) {
  return {
    event_id: `evt_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    event_type: eventType,
    occurred_at: new Date().toISOString(),
    notification_id: `ntf_${Date.now()}`,
    data: {
      id: subId ?? `sub_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      status,
      customer_id: 'ctm_test',
      current_billing_period: { ends_at: new Date(Date.now() + 30 * 86400000).toISOString() },
      custom_data: { clerk_user_id: CLERK_ID },
    },
  };
}

function post(body, sig) {
  return request(app)
    .post('/api/webhooks/paddle')
    .set('Content-Type', 'application/json')
    .set('paddle-signature', sig ?? 'ts=1;h1=bad')
    .send(body);
}

beforeAll(async () => {
  await init();
  await pool.query('DELETE FROM webhook_events');
  await createUser(pool, CLERK_ID, { email: EMAIL, plan: 'free' });
});

afterAll(async () => {
  await deleteUser(pool, CLERK_ID);
  await pool.query('DELETE FROM webhook_events');
});

describe('paddle webhook signature verification', () => {
  test('missing paddle-signature → 400', async () => {
    const res = await request(app)
      .post('/api/webhooks/paddle')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(subEvent('subscription.created')));
    expect(res.status).toBe(400);
  });

  test('wrong signature → 401', async () => {
    const res = await post(JSON.stringify(subEvent('subscription.created')), 'ts=1;h1=deadbeef');
    expect(res.status).toBe(401);
  });
});

describe('paddle subscription lifecycle', () => {
  test('subscription.created (active) upgrades user to pro', async () => {
    const payload = subEvent('subscription.created', { status: 'active' });
    const { body, sig } = makePaddleWebhook(payload);

    const res = await post(body, sig);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const { rows } = await pool.query(
      'SELECT plan, paddle_subscription_id, paddle_customer_id FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('pro');
    expect(rows[0].paddle_customer_id).toBe('ctm_test');
  });

  test('subscription.canceled downgrades user to free', async () => {
    await pool.query("UPDATE users SET plan = 'pro' WHERE clerk_user_id = $1", [CLERK_ID]);

    const payload = subEvent('subscription.canceled');
    const { body, sig } = makePaddleWebhook(payload);

    const res = await post(body, sig);
    expect(res.status).toBe(200);

    const { rows } = await pool.query(
      'SELECT plan FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('free');
  });

  test('subscription.canceled archives projects beyond the free limit', async () => {
    await pool.query("UPDATE users SET plan = 'pro' WHERE clerk_user_id = $1", [CLERK_ID]);
    const { rows: userRows } = await pool.query(
      'SELECT id FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    const userId = userRows[0].id;

    for (let i = 0; i < 5; i++) {
      await pool.query(
        'INSERT INTO projects (user_id, title) VALUES ($1, $2)',
        [userId, `Paddle Archive Test Project ${i}`]
      );
    }

    const payload = subEvent('subscription.canceled');
    const { body, sig } = makePaddleWebhook(payload);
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
    const payload = { event_id: 'evt_x', event_type: 'customer.created', data: { id: 'x' } };
    const { body, sig } = makePaddleWebhook(payload);
    const res = await post(body, sig);
    expect(res.status).toBe(200);
  });

  test('missing clerk_user_id in custom_data is handled without throwing', async () => {
    const payload = subEvent('subscription.created');
    delete payload.data.custom_data;
    const { body, sig } = makePaddleWebhook(payload);
    const res = await post(body, sig);
    expect(res.status).toBe(200);
  });
});

describe('paddle webhook deduplication', () => {
  const FIXED_EVENT_ID = 'evt_dup_test';

  afterEach(async () => {
    await pool.query('DELETE FROM webhook_events WHERE paddle_id = $1', [FIXED_EVENT_ID]);
  });

  test('same event sent twice returns 200 both times (idempotent)', async () => {
    const payload = subEvent('subscription.created');
    payload.event_id = FIXED_EVENT_ID;
    const { body, sig } = makePaddleWebhook(payload);

    const res1 = await post(body, sig);
    const res2 = await post(body, sig);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const { rows } = await pool.query(
      'SELECT COUNT(*) AS n FROM webhook_events WHERE paddle_id = $1',
      [FIXED_EVENT_ID]
    );
    expect(Number(rows[0].n)).toBe(1);
  });
});

const request = require('supertest');
const app = require('../server');
const { pool, init } = require('../db');
const { createUser, deleteUser, makeFungiesWebhook } = require('./helpers');

const CLERK_ID = `test_fngs_${Date.now()}`;
const EMAIL    = `fungies-webhook-${Date.now()}@test.example`;
const FUNGIES_USER_ID = `fngs_user_${Date.now()}`;

// Builds a minimal Fungies.io webhook event payload.
function event(type, { subId = null, fungiesUserId = FUNGIES_USER_ID, clerkUserId = CLERK_ID } = {}) {
  return {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    type,
    testMode: true,
    data: {
      user: { id: fungiesUserId, email: EMAIL, object: 'user', internalId: null },
      customFields: clerkUserId ? { clerk_user_id: clerkUserId } : {},
      subscription: {
        id: subId ?? `sub_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        object: 'subscription',
        canceledAt: null,
        currentIntervalEnd: Date.now() + 30 * 86400000,
        cancelAtIntervalEnd: false,
      },
    },
    idempotencyKey: `evt_${Date.now()}_${Math.random().toString(36).slice(2)}`,
  };
}

function post(body, sig) {
  return request(app)
    .post('/api/webhooks/fungies')
    .set('Content-Type', 'application/json')
    .set('x-fngs-signature', sig ?? 'bad-signature')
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

describe('fungies webhook signature verification', () => {
  test('missing x-fngs-signature → 400', async () => {
    const res = await request(app)
      .post('/api/webhooks/fungies')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(event('subscription_created')));
    expect(res.status).toBe(400);
  });

  test('wrong signature → 401', async () => {
    const res = await post(JSON.stringify(event('subscription_created')), 'sha256_deadbeef');
    expect(res.status).toBe(401);
  });
});

describe('fungies subscription lifecycle', () => {
  test('subscription_created upgrades user to pro', async () => {
    const payload = event('subscription_created');
    const { body, sig } = makeFungiesWebhook(payload);

    const res = await post(body, sig);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const { rows } = await pool.query(
      'SELECT plan, fungies_user_id FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('pro');
    expect(rows[0].fungies_user_id).toBe(FUNGIES_USER_ID);
  });

  test('subscription_cancelled downgrades user to free', async () => {
    await pool.query("UPDATE users SET plan = 'pro' WHERE clerk_user_id = $1", [CLERK_ID]);

    const payload = event('subscription_cancelled');
    const { body, sig } = makeFungiesWebhook(payload);

    const res = await post(body, sig);
    expect(res.status).toBe(200);

    const { rows } = await pool.query(
      'SELECT plan FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('free');
  });

  test('subscription_cancelled archives projects beyond the free limit', async () => {
    await pool.query("UPDATE users SET plan = 'pro' WHERE clerk_user_id = $1", [CLERK_ID]);
    const { rows: userRows } = await pool.query(
      'SELECT id FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    const userId = userRows[0].id;

    for (let i = 0; i < 5; i++) {
      await pool.query(
        'INSERT INTO projects (user_id, title) VALUES ($1, $2)',
        [userId, `Fungies Archive Test Project ${i}`]
      );
    }

    const payload = event('subscription_cancelled');
    const { body, sig } = makeFungiesWebhook(payload);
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

  test('second event resolves by fungies_user_id even without custom fields', async () => {
    await pool.query("UPDATE users SET plan = 'free' WHERE clerk_user_id = $1", [CLERK_ID]);

    const payload = event('subscription_created', { clerkUserId: null });
    const { body, sig } = makeFungiesWebhook(payload);
    const res = await post(body, sig);
    expect(res.status).toBe(200);

    const { rows } = await pool.query(
      'SELECT plan FROM users WHERE clerk_user_id = $1', [CLERK_ID]
    );
    expect(rows[0].plan).toBe('pro');
  });

  test('unknown event type is ignored gracefully', async () => {
    const payload = { id: 'evt_x', type: 'payment_success', data: {}, idempotencyKey: 'idem_x' };
    const { body, sig } = makeFungiesWebhook(payload);
    const res = await post(body, sig);
    expect(res.status).toBe(200);
  });

  test('unknown user and no custom fields is handled without throwing', async () => {
    const payload = event('subscription_created', { fungiesUserId: 'fngs_user_unknown', clerkUserId: null });
    const { body, sig } = makeFungiesWebhook(payload);
    const res = await post(body, sig);
    expect(res.status).toBe(200);
  });
});

describe('fungies webhook deduplication', () => {
  const FIXED_IDEMPOTENCY_KEY = 'idem_dup_test';

  afterEach(async () => {
    await pool.query('DELETE FROM webhook_events WHERE fungies_id = $1', [FIXED_IDEMPOTENCY_KEY]);
  });

  test('same event sent twice returns 200 both times (idempotent)', async () => {
    const payload = event('subscription_created');
    payload.idempotencyKey = FIXED_IDEMPOTENCY_KEY;
    const { body, sig } = makeFungiesWebhook(payload);

    const res1 = await post(body, sig);
    const res2 = await post(body, sig);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const { rows } = await pool.query(
      'SELECT COUNT(*) AS n FROM webhook_events WHERE fungies_id = $1',
      [FIXED_IDEMPOTENCY_KEY]
    );
    expect(Number(rows[0].n)).toBe(1);
  });
});

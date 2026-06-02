jest.mock('@clerk/backend', () => ({
  verifyToken: jest.fn(),
  createClerkClient: jest.fn(() => ({
    users: { getUser: jest.fn().mockResolvedValue({ emailAddresses: [] }) },
  })),
}));

const request = require('supertest');
const { verifyToken } = require('@clerk/backend');
const app = require('../server');
const { pool, init } = require('../db');
const { createUser, deleteUser } = require('./helpers');

const FREE_ID = `test_free_${Date.now()}`;
const PRO_ID  = `test_pro_${Date.now()}`;

function auth(clerkId) {
  verifyToken.mockResolvedValue({ sub: clerkId });
}

function api(method, path) {
  return request(app)[method](path).set('Authorization', 'Bearer test-token');
}

beforeAll(async () => {
  await init();
  await createUser(pool, FREE_ID, { email: `free-${Date.now()}@test.example`, plan: 'free' });
  await createUser(pool, PRO_ID,  { email: `pro-${Date.now()}@test.example`,  plan: 'pro'  });
});

afterAll(async () => {
  await deleteUser(pool, FREE_ID);
  await deleteUser(pool, PRO_ID);
});

describe('project creation limits', () => {
  test('free user can create 3 projects', async () => {
    auth(FREE_ID);
    for (let i = 0; i < 3; i++) {
      const res = await api('post', '/api/projects').send({ title: `Free Project ${i}` });
      expect(res.status).toBe(201);
    }
  });

  test('free user is blocked from a 4th project', async () => {
    auth(FREE_ID);
    const res = await api('post', '/api/projects').send({ title: 'Over Limit' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('free_limit_reached');
  });

  test('pro user can create more than 3 projects', async () => {
    auth(PRO_ID);
    for (let i = 0; i < 4; i++) {
      const res = await api('post', '/api/projects').send({ title: `Pro Project ${i}` });
      expect(res.status).toBe(201);
    }
  });
});

describe('project access control', () => {
  test('user cannot read another user\'s project', async () => {
    // Get a project that belongs to the pro user
    const { rows } = await pool.query(
      `SELECT p.id FROM projects p
       JOIN users u ON u.id = p.user_id
       WHERE u.clerk_user_id = $1 LIMIT 1`,
      [PRO_ID]
    );
    expect(rows[0]).toBeDefined();
    const proProjectId = rows[0].id;

    // Try to fetch it as the free user
    auth(FREE_ID);
    const res = await api('get', `/api/projects/${proProjectId}`);
    expect(res.status).toBe(404);
  });

  test('user cannot delete another user\'s project', async () => {
    const { rows } = await pool.query(
      `SELECT p.id FROM projects p
       JOIN users u ON u.id = p.user_id
       WHERE u.clerk_user_id = $1 LIMIT 1`,
      [PRO_ID]
    );
    const proProjectId = rows[0].id;

    auth(FREE_ID);
    const res = await api('delete', `/api/projects/${proProjectId}`);
    // Should return 404 (not found for this user), not 403 or 200
    expect(res.status).toBe(404);
  });
});

describe('input validation', () => {
  test('title over 200 chars is rejected', async () => {
    auth(PRO_ID);
    const res = await api('post', '/api/projects').send({ title: 'x'.repeat(201) });
    expect(res.status).toBe(400);
  });

  test('unknown fields in body are rejected', async () => {
    auth(PRO_ID);
    const res = await api('post', '/api/projects').send({ title: 'ok', injected: 'bad' });
    expect(res.status).toBe(400);
  });
});

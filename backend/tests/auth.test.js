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

const CLERK_ID = `test_auth_${Date.now()}`;

beforeAll(async () => {
  await init();
  await createUser(pool, CLERK_ID, { plan: 'free' });
});

afterAll(async () => {
  await deleteUser(pool, CLERK_ID);
});

describe('authentication middleware', () => {
  test('no Authorization header → 401', async () => {
    const res = await request(app).get('/api/projects');
    expect(res.status).toBe(401);
  });

  test('non-Bearer scheme → 401', async () => {
    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', 'Basic dXNlcjpwYXNz');
    expect(res.status).toBe(401);
  });

  test('verifyToken returns errors → 401', async () => {
    verifyToken.mockResolvedValue({ errors: [{ message: 'Token invalid' }] });
    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', 'Bearer bad-token');
    expect(res.status).toBe(401);
  });

  test('verifyToken throws → 500', async () => {
    verifyToken.mockRejectedValue(new Error('Network failure'));
    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', 'Bearer throws-token');
    expect(res.status).toBe(500);
  });

  test('valid token reaches the route handler', async () => {
    verifyToken.mockResolvedValue({ sub: CLERK_ID });
    const res = await request(app)
      .get('/api/projects')
      .set('Authorization', 'Bearer valid-token');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('public endpoints bypass auth', () => {
  test('/api/health is accessible without a token', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  test('/api/shared/:token returns 404 for unknown token (no auth required)', async () => {
    const res = await request(app).get('/api/shared/nonexistent-token-xyz');
    expect(res.status).toBe(404);
  });
});

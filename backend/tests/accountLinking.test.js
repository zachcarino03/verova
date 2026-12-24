const mockGetUser = jest.fn();
jest.mock('@clerk/backend', () => ({
  verifyToken: jest.fn(),
  createClerkClient: jest.fn(() => ({ users: { getUser: mockGetUser } })),
}));

const request = require('supertest');
const { verifyToken } = require('@clerk/backend');
const app = require('../server');
const { pool, init } = require('../db');
const { createUser } = require('./helpers');

const PREFIX = `test_link_${Date.now()}`;
let n = 0;
let oldId, newId, email;

const address = (id, emailAddress, status) => ({ id, emailAddress, verification: status && { status } });
const clerkUser = (...emailAddresses) => ({ primaryEmailAddressId: emailAddresses[0]?.id ?? null, emailAddresses });

function signIn(clerkId, claims = {}) {
  verifyToken.mockResolvedValue({ sub: clerkId, ...claims });
  return request(app).get('/api/projects').set('Authorization', 'Bearer token');
}

async function findUser(clerkId) {
  const { rows } = await pool.query('SELECT * FROM users WHERE clerk_user_id = $1', [clerkId]);
  return rows[0];
}

beforeAll(() => init());

beforeEach(() => {
  n += 1;
  oldId = `${PREFIX}_${n}_old`;
  newId = `${PREFIX}_${n}_new`;
  email = `${PREFIX}_${n}@example.test`;
  mockGetUser.mockReset();
});

afterAll(async () => {
  await pool.query('DELETE FROM users WHERE starts_with(clerk_user_id, $1)', [PREFIX]);
});

describe('linking a new login to an existing account by email', () => {
  test('a verified email keeps the existing account', async () => {
    const existing = await createUser(pool, oldId, { email });
    mockGetUser.mockResolvedValue(clerkUser(address('e1', email, 'verified')));

    expect((await signIn(newId)).status).toBe(200);
    expect((await findUser(newId)).id).toBe(existing.id);
  });

  test.each(['unverified', undefined])('an email with verification status %s cannot take over an account', async (status) => {
    const existing = await createUser(pool, oldId, { email });
    mockGetUser.mockResolvedValue(clerkUser(address('e1', email, status)));

    expect((await signIn(newId)).status).toBe(200);
    expect((await findUser(oldId))?.id).toBe(existing.id);
    expect((await findUser(newId)).email).toBeNull();
  });

  test('a token email claim without proof of verification cannot take over an account', async () => {
    const existing = await createUser(pool, oldId, { email });
    mockGetUser.mockResolvedValue(clerkUser(address('e1', email, 'unverified')));

    expect((await signIn(newId, { email })).status).toBe(200);
    expect((await findUser(oldId))?.id).toBe(existing.id);
  });

  test('uses the verified primary address, not whichever is listed first', async () => {
    const primary = `primary_${email}`;
    mockGetUser.mockResolvedValue({
      primaryEmailAddressId: 'e2',
      emailAddresses: [address('e1', email, 'verified'), address('e2', primary, 'verified')],
    });

    expect((await signIn(newId)).status).toBe(200);
    expect((await findUser(newId)).email).toBe(primary);
  });

  test('a login that already has its own account can still sign in after verifying a shared email', async () => {
    const other = await createUser(pool, oldId, { email });
    const own = await createUser(pool, newId);
    mockGetUser.mockResolvedValue(clerkUser(address('e1', email, 'verified')));

    expect((await signIn(newId)).status).toBe(200);
    expect((await findUser(newId)).id).toBe(own.id);
    expect((await findUser(oldId)).id).toBe(other.id);
  });

  test('links only the oldest account when several share the email', async () => {
    const oldest = await createUser(pool, oldId, { email });
    await createUser(pool, `${oldId}_2`, { email });
    mockGetUser.mockResolvedValue(clerkUser(address('e1', email, 'verified')));

    expect((await signIn(newId)).status).toBe(200);
    expect((await findUser(newId)).id).toBe(oldest.id);
  });
});

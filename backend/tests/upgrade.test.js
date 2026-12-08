// Covers the Dec 2026 refresh: the reset/profile-wipe fix, the authorship
// record, voice-check validation and post-processing, and the model helpers.
jest.mock('@clerk/backend', () => ({
  verifyToken: jest.fn(),
  createClerkClient: jest.fn(() => ({
    users: { getUser: jest.fn().mockResolvedValue({ emailAddresses: [] }) },
  })),
}));

const request = require('supertest');
const { verifyToken } = require('@clerk/backend');
const app = require('../server');
const { pool, init, insertMessage, upsertProfileKey, getProfile, invalidateProfileCache } = require('../db');
const { createUser, deleteUser } = require('./helpers');
const { textOf, isRefusal } = require('../config/models');
const { buildVoiceCheckPrompt, sanitizeVoiceCheck } = require('../prompts/voiceCheck');

const USER_ID = `test_upgrade_${Date.now()}`;
const OTHER_ID = `test_upgrade_other_${Date.now()}`;
let user;

function auth(clerkId) { verifyToken.mockResolvedValue({ sub: clerkId }); }
function api(method, path) { return request(app)[method](path).set('Authorization', 'Bearer test-token'); }

beforeAll(async () => {
  await init();
  user = await createUser(pool, USER_ID, { email: `upgrade-${Date.now()}@test.example`, plan: 'pro' });
  await createUser(pool, OTHER_ID, { email: `upgrade-other-${Date.now()}@test.example`, plan: 'pro' });
});

afterAll(async () => {
  await deleteUser(pool, USER_ID);
  await deleteUser(pool, OTHER_ID);
});

async function newProject(title = 'Upgrade test') {
  auth(USER_ID);
  const res = await api('post', '/api/projects').send({ title });
  expect(res.status).toBe(201);
  return res.body.id ?? res.body.project?.id;
}

describe('POST /api/chat/reset', () => {
  test('clearing one project chat keeps the account-wide voice profile', async () => {
    const pid = await newProject();
    await upsertProfileKey('raw_quotes', ['a bobby pin fixes everything'], user.id);
    await insertMessage('user', 'hello there', user.id, pid);
    auth(USER_ID);
    const res = await api('post', '/api/chat/reset').send({ projectId: pid });
    expect(res.status).toBe(200);
    invalidateProfileCache(user.id);
    const profile = await getProfile(user.id);
    expect(profile.raw_quotes).toEqual(['a bobby pin fixes everything']);
  });
});

describe('GET /api/projects/:id/authorship', () => {
  test('returns the interview, timestamps and stats', async () => {
    const pid = await newProject('Why this college');
    await insertMessage('assistant', 'what got you into fixing things?', user.id, pid);
    await insertMessage('user', 'my grandma taught me to fix her sewing machine with a bobby pin', user.id, pid);
    await insertMessage('user', '[Attached PDF: resume.pdf]\n---\nlots of extracted text\n---', user.id, pid);
    auth(USER_ID);
    const res = await api('get', `/api/projects/${pid}/authorship`);
    expect(res.status).toBe(200);
    expect(res.body.project.title).toBe('Why this college');
    expect(res.body.interview).toHaveLength(3);
    expect(res.body.interview[2].content).toBe('[Attached PDF: resume.pdf]');
    expect(res.body.stats.userMessages).toBe(2);
  });

  test("404s for someone else's project", async () => {
    const pid = await newProject('private');
    auth(OTHER_ID);
    const res = await api('get', `/api/projects/${pid}/authorship`);
    expect(res.status).toBe(404);
  });
});

describe('POST /api/voice-check validation', () => {
  test('rejects an empty document without calling the model', async () => {
    auth(USER_ID);
    const res = await api('post', '/api/voice-check').send({ documentContent: '' });
    expect(res.status).toBe(400);
  });
});

describe('voice check helpers', () => {
  const doc = 'I have always been passionate about helping others. My grandma Lola taught me to fix her Singer with a bobby pin.';

  test("prompt includes the user's own words, not the AI's", () => {
    const { user: u } = buildVoiceCheckPrompt({
      documentContent: doc,
      conversation: [{ role: 'assistant', content: 'AI QUESTION TEXT' }, { role: 'user', content: 'lola taught me with a bobby pin' }],
    });
    expect(u).toContain('lola taught me with a bobby pin');
    expect(u).not.toContain('AI QUESTION TEXT');
  });

  test('sanitize drops quotes not in the draft and clamps the score', () => {
    const out = sanitizeVoiceCheck({
      score: 140, summary: 'nice',
      lines: [
        { quote: 'I have always been passionate about helping others.', verdict: 'generic', why: 'stock', question: 'when?' },
        { quote: 'This sentence is not in the draft at all.', verdict: 'generic', why: 'x', question: 'y' },
        { quote: 'My grandma Lola taught me to fix her Singer with a bobby pin.', verdict: 'yours', why: 'her story', question: 'x' },
      ],
    }, doc);
    expect(out.score).toBe(100);
    expect(out.lines).toHaveLength(2);
    expect(out.lines[1]).toMatchObject({ verdict: 'yours', question: '' });
  });
});

describe('model helpers', () => {
  test('textOf skips thinking blocks', () => {
    expect(textOf({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'hi' }] })).toBe('hi');
    expect(textOf(null)).toBe('');
  });
  test('isRefusal reads stop_reason', () => {
    expect(isRefusal({ stop_reason: 'refusal' })).toBe(true);
    expect(isRefusal({ stop_reason: 'end_turn' })).toBe(false);
  });
});

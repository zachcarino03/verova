// Runs before any module is loaded — load .env first so TEST_DATABASE_URL
// is available, then redirect DATABASE_URL before db.js creates its pool.
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

process.env.NODE_ENV = 'test';

if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

process.env.ANTHROPIC_API_KEY ??= 'test-key';
process.env.OPENAI_API_KEY    ??= 'test-key';
process.env.CLERK_SECRET_KEY  ??= 'test-clerk-key';
process.env.DEEPGRAM_API_KEY  ??= 'test-deepgram-key';
process.env.LEMON_SQUEEZY_WEBHOOK_SECRET ??= 'test-webhook-secret';
process.env.FUNGIES_WEBHOOK_SECRET ??= 'test-fungies-webhook-secret';
process.env.FUNGIES_STORE_URL ??= 'https://verova-test.fungies.store';

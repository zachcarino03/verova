const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'verve.db');

const db = new sqlite3.Database(DB_PATH);

// ---------------------------------------------------------------------------
// Promise wrappers around the callback-based sqlite3 API
// ---------------------------------------------------------------------------

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this); // 'this' has .lastID and .changes
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

// ---------------------------------------------------------------------------
// init() — creates tables and enables WAL mode.
// Must be awaited before the server starts accepting requests.
// ---------------------------------------------------------------------------

async function init() {
  await run('PRAGMA journal_mode = WAL');
  await run(`
    CREATE TABLE IF NOT EXISTS conversations (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      role      TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content   TEXT NOT NULL,
      timestamp TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  await run(`
    CREATE TABLE IF NOT EXISTS profile (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      key   TEXT NOT NULL UNIQUE,
      value TEXT NOT NULL
    )
  `);
}

// ---------------------------------------------------------------------------
// Conversation helpers
// ---------------------------------------------------------------------------

async function insertMessage(role, content) {
  return run(
    `INSERT INTO conversations (role, content) VALUES (?, ?)`,
    [role, content]
  );
}

async function getAllMessages() {
  return all(
    `SELECT id, role, content, timestamp FROM conversations ORDER BY id ASC`
  );
}

async function clearConversation() {
  return run(`DELETE FROM conversations`);
}

// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------
// Valid keys: traits, experiences, values, goals, tone, raw_quotes

const VALID_PROFILE_KEYS = ['traits', 'experiences', 'values', 'goals', 'tone', 'raw_quotes'];

async function upsertProfileKey(key, value) {
  if (!VALID_PROFILE_KEYS.includes(key)) {
    throw new Error(`Invalid profile key: ${key}`);
  }
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  return run(
    `INSERT INTO profile (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, serialized]
  );
}

async function getProfile() {
  const rows = await all(`SELECT key, value FROM profile`);
  const profile = {};
  for (const row of rows) {
    try {
      profile[row.key] = JSON.parse(row.value);
    } catch {
      profile[row.key] = row.value;
    }
  }
  return profile;
}

async function clearProfile() {
  return run(`DELETE FROM profile`);
}

module.exports = {
  db,
  init,
  insertMessage,
  getAllMessages,
  clearConversation,
  upsertProfileKey,
  getProfile,
  clearProfile,
  VALID_PROFILE_KEYS,
};

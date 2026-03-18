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
// Migration — adds user_id to existing tables without losing data
// ---------------------------------------------------------------------------

async function migrate() {
  // conversations: add user_id column if missing
  const convCols = await all('PRAGMA table_info(conversations)');
  if (!convCols.some(c => c.name === 'user_id')) {
    await run('ALTER TABLE conversations ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1');
    console.log('[db] migration: added user_id to conversations');
  }
  // conversations: add project_id column if missing
  const convCols2 = await all('PRAGMA table_info(conversations)');
  if (!convCols2.some(c => c.name === 'project_id')) {
    await run('ALTER TABLE conversations ADD COLUMN project_id INTEGER');
    console.log('[db] migration: added project_id to conversations');
  }

  // profile: needs table recreation to change UNIQUE(key) → UNIQUE(user_id, key)
  const profCols = await all('PRAGMA table_info(profile)');
  if (!profCols.some(c => c.name === 'user_id')) {
    await run('BEGIN');
    try {
      await run(`
        CREATE TABLE profile_new (
          id      INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL DEFAULT 1,
          key     TEXT NOT NULL,
          value   TEXT NOT NULL,
          UNIQUE(user_id, key)
        )
      `);
      await run(`INSERT INTO profile_new (id, user_id, key, value) SELECT id, 1, key, value FROM profile`);
      await run('DROP TABLE profile');
      await run('ALTER TABLE profile_new RENAME TO profile');
      await run('COMMIT');
      console.log('[db] migration: recreated profile table with user_id');
    } catch (err) {
      await run('ROLLBACK');
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// init() — enables WAL, creates tables, runs migration, creates indexes.
// Must be awaited before the server starts accepting requests.
// ---------------------------------------------------------------------------

async function init() {
  await run('PRAGMA journal_mode = WAL');

  // Create tables (with user_id) for fresh installs
  await run(`
    CREATE TABLE IF NOT EXISTS projects (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL DEFAULT 1,
      title         TEXT NOT NULL DEFAULT 'Untitled',
      document_type TEXT NOT NULL DEFAULT 'essay',
      document      TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'in_progress' CHECK(status IN ('in_progress', 'completed')),
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS conversations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL DEFAULT 1,
      project_id INTEGER,
      role       TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content    TEXT NOT NULL,
      timestamp  TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS profile (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL DEFAULT 1,
      key     TEXT NOT NULL,
      value   TEXT NOT NULL,
      UNIQUE(user_id, key)
    )
  `);

  // Migrate existing DBs that predate user_id
  await migrate();

  // Indexes
  await run(`CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_conversations_project ON conversations(project_id, id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_profile_user ON profile(user_id, key)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at)`);
}

// ---------------------------------------------------------------------------
// Conversation helpers
// ---------------------------------------------------------------------------

async function insertMessage(role, content, userId = 1, projectId = null) {
  return run(
    `INSERT INTO conversations (user_id, project_id, role, content) VALUES (?, ?, ?, ?)`,
    [userId, projectId, role, content]
  );
}

async function getAllMessages(userId = 1, projectId = null) {
  if (projectId != null) {
    return all(
      `SELECT id, role, content, timestamp FROM conversations WHERE user_id = ? AND project_id = ? ORDER BY id ASC`,
      [userId, projectId]
    );
  }
  return all(
    `SELECT id, role, content, timestamp FROM conversations WHERE user_id = ? AND project_id IS NULL ORDER BY id ASC`,
    [userId]
  );
}

async function clearConversation(userId = 1, projectId = null) {
  if (projectId != null) {
    return run(`DELETE FROM conversations WHERE user_id = ? AND project_id = ?`, [userId, projectId]);
  }
  return run(`DELETE FROM conversations WHERE user_id = ? AND project_id IS NULL`, [userId]);
}

// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------

const VALID_PROFILE_KEYS = ['traits', 'experiences', 'values', 'goals', 'tone', 'raw_quotes'];

async function upsertProfileKey(key, value, userId = 1) {
  if (!VALID_PROFILE_KEYS.includes(key)) {
    throw new Error(`Invalid profile key: ${key}`);
  }
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  return run(
    `INSERT INTO profile (user_id, key, value)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
    [userId, key, serialized]
  );
}

async function getProfile(userId = 1) {
  const rows = await all(`SELECT key, value FROM profile WHERE user_id = ?`, [userId]);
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

async function clearProfile(userId = 1) {
  return run(`DELETE FROM profile WHERE user_id = ?`, [userId]);
}

// ---------------------------------------------------------------------------
// Project helpers
// ---------------------------------------------------------------------------

async function createProject({ userId = 1, title = 'Untitled', documentType = 'essay' } = {}) {
  const result = await run(
    `INSERT INTO projects (user_id, title, document_type) VALUES (?, ?, ?)`,
    [userId, title, documentType]
  );
  return getProjectById(result.lastID);
}

async function getAllProjects(userId = 1) {
  return all(
    `SELECT id, title, document_type, document, status, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC`,
    [userId]
  );
}

async function getProjectById(id, userId = 1) {
  const rows = await all(
    `SELECT id, title, document_type, document, status, created_at, updated_at FROM projects WHERE id = ? AND user_id = ?`,
    [id, userId]
  );
  return rows[0] || null;
}

async function updateProject(id, fields, userId = 1) {
  const allowed = ['title', 'document_type', 'document', 'status'];
  const updates = Object.entries(fields).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return;
  const setClauses = updates.map(([k]) => `${k} = ?`).join(', ');
  const values = updates.map(([, v]) => v);
  return run(
    `UPDATE projects SET ${setClauses}, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    [...values, id, userId]
  );
}

async function deleteProject(id, userId = 1) {
  await run(`DELETE FROM conversations WHERE project_id = ? AND user_id = ?`, [id, userId]);
  return run(`DELETE FROM projects WHERE id = ? AND user_id = ?`, [id, userId]);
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
  createProject,
  getAllProjects,
  getProjectById,
  updateProject,
  deleteProject,
};

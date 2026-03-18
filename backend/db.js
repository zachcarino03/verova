const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const DB_PATH = path.join(__dirname, 'verve.db');
const db = new sqlite3.Database(DB_PATH);

// ---------------------------------------------------------------------------
// Promise wrappers
// ---------------------------------------------------------------------------

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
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

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

// ---------------------------------------------------------------------------
// init() — creates tables, runs migration, creates indexes
// ---------------------------------------------------------------------------

async function init() {
  await run('PRAGMA journal_mode = WAL');
  await run('PRAGMA foreign_keys = ON');

  // --- users ---
  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      clerk_user_id  TEXT NOT NULL UNIQUE,
      email          TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now')),
      last_active_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // --- projects ---
  await run(`
    CREATE TABLE IF NOT EXISTS projects (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title            TEXT NOT NULL DEFAULT 'Untitled',
      document_type    TEXT NOT NULL DEFAULT 'essay',
      document_content TEXT NOT NULL DEFAULT '',
      status           TEXT NOT NULL DEFAULT 'in_progress'
                         CHECK(status IN ('in_progress', 'completed')),
      created_at       TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // --- conversations ---
  await run(`
    CREATE TABLE IF NOT EXISTS conversations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      role       TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content    TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // --- profile ---
  await run(`
    CREATE TABLE IF NOT EXISTS profile (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key        TEXT NOT NULL,
      value      TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, key)
    )
  `);

  // --- usage_logs ---
  await run(`
    CREATE TABLE IF NOT EXISTS usage_logs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL,
      event      TEXT NOT NULL,
      metadata   TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  await migrate();

  // --- indexes ---
  await run(`CREATE INDEX IF NOT EXISTS idx_users_clerk        ON users(clerk_user_id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_projects_user      ON projects(user_id, updated_at)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_conversations_proj ON conversations(project_id, id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, id)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_profile_user       ON profile(user_id, key)`);
  await run(`CREATE INDEX IF NOT EXISTS idx_usage_logs_user    ON usage_logs(user_id, created_at)`);
}

// ---------------------------------------------------------------------------
// migrate() — handles schema evolution for existing DBs
// ---------------------------------------------------------------------------

async function migrate() {
  // projects: rename 'document' → 'document_content' if needed
  const projCols = await all('PRAGMA table_info(projects)');
  const hasOldDoc = projCols.some(c => c.name === 'document');
  const hasNewDoc = projCols.some(c => c.name === 'document_content');
  if (hasOldDoc && !hasNewDoc) {
    await run('ALTER TABLE projects RENAME COLUMN document TO document_content');
    console.log('[db] migration: renamed projects.document → document_content');
  }

  // conversations: rename 'timestamp' → 'created_at' if needed
  const convCols = await all('PRAGMA table_info(conversations)');
  if (convCols.some(c => c.name === 'timestamp') && !convCols.some(c => c.name === 'created_at')) {
    await run('ALTER TABLE conversations RENAME COLUMN timestamp TO created_at');
    console.log('[db] migration: renamed conversations.timestamp → created_at');
  }

  // profile: add updated_at if missing
  const profCols = await all('PRAGMA table_info(profile)');
  if (!profCols.some(c => c.name === 'updated_at')) {
    await run(`ALTER TABLE profile ADD COLUMN updated_at TEXT NOT NULL DEFAULT '1970-01-01 00:00:00'`);
    console.log('[db] migration: added profile.updated_at');
  }

  // conversations: add user_id if missing (pre-auth DBs)
  const convCols2 = await all('PRAGMA table_info(conversations)');
  if (!convCols2.some(c => c.name === 'user_id')) {
    await run('ALTER TABLE conversations ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1');
    console.log('[db] migration: added conversations.user_id');
  }

  // conversations: add project_id if missing
  if (!convCols2.some(c => c.name === 'project_id')) {
    await run('ALTER TABLE conversations ADD COLUMN project_id INTEGER');
    console.log('[db] migration: added conversations.project_id');
  }
}

// ---------------------------------------------------------------------------
// User helpers
// ---------------------------------------------------------------------------

async function upsertUser(clerkUserId, email = null) {
  await run(
    `INSERT INTO users (clerk_user_id, email, last_active_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(clerk_user_id) DO UPDATE SET
       last_active_at = datetime('now'),
       email = COALESCE(excluded.email, email)`,
    [clerkUserId, email]
  );
  return get('SELECT * FROM users WHERE clerk_user_id = ?', [clerkUserId]);
}

// ---------------------------------------------------------------------------
// Analytics helpers
// ---------------------------------------------------------------------------

async function logUsage(userId, event, metadata = null) {
  return run(
    `INSERT INTO usage_logs (user_id, event, metadata) VALUES (?, ?, ?)`,
    [userId, event, metadata ? JSON.stringify(metadata) : null]
  );
}

// ---------------------------------------------------------------------------
// Cleanup — delete old completed-project conversations, orphans
// ---------------------------------------------------------------------------

async function cleanOldData() {
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const cutoff = sixMonthsAgo.toISOString().slice(0, 19).replace('T', ' ');

  // Delete conversations older than 6 months on completed projects
  const r1 = await run(
    `DELETE FROM conversations
     WHERE created_at < ?
       AND project_id IN (SELECT id FROM projects WHERE status = 'completed')`,
    [cutoff]
  );

  // Delete orphaned conversations (project was deleted but ON DELETE CASCADE missed it)
  const r2 = await run(
    `DELETE FROM conversations
     WHERE project_id IS NOT NULL
       AND project_id NOT IN (SELECT id FROM projects)`
  );

  // Delete usage logs older than 1 year
  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const logCutoff = oneYearAgo.toISOString().slice(0, 19).replace('T', ' ');
  const r3 = await run(`DELETE FROM usage_logs WHERE created_at < ?`, [logCutoff]);

  console.log(
    `[db] cleanup: removed ${r1.changes} old conversations, ` +
    `${r2.changes} orphans, ${r3.changes} old logs`
  );
}

// ---------------------------------------------------------------------------
// Conversation helpers
// ---------------------------------------------------------------------------

async function insertMessage(role, content, userId, projectId = null) {
  return run(
    `INSERT INTO conversations (user_id, project_id, role, content) VALUES (?, ?, ?, ?)`,
    [userId, projectId, role, content]
  );
}

async function getAllMessages(userId, projectId = null) {
  if (projectId != null) {
    return all(
      `SELECT id, role, content, created_at FROM conversations
       WHERE user_id = ? AND project_id = ? ORDER BY id ASC`,
      [userId, projectId]
    );
  }
  return all(
    `SELECT id, role, content, created_at FROM conversations
     WHERE user_id = ? AND project_id IS NULL ORDER BY id ASC`,
    [userId]
  );
}

async function clearConversation(userId, projectId = null) {
  if (projectId != null) {
    return run(`DELETE FROM conversations WHERE user_id = ? AND project_id = ?`, [userId, projectId]);
  }
  return run(`DELETE FROM conversations WHERE user_id = ? AND project_id IS NULL`, [userId]);
}

// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------

const VALID_PROFILE_KEYS = ['traits', 'experiences', 'values', 'goals', 'tone', 'raw_quotes'];

async function upsertProfileKey(key, value, userId) {
  if (!VALID_PROFILE_KEYS.includes(key)) {
    throw new Error(`Invalid profile key: ${key}`);
  }
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  return run(
    `INSERT INTO profile (user_id, key, value, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, key) DO UPDATE SET
       value = excluded.value,
       updated_at = datetime('now')`,
    [userId, key, serialized]
  );
}

async function getProfile(userId) {
  const rows = await all(`SELECT key, value FROM profile WHERE user_id = ?`, [userId]);
  const profile = {};
  for (const row of rows) {
    try { profile[row.key] = JSON.parse(row.value); }
    catch { profile[row.key] = row.value; }
  }
  return profile;
}

async function clearProfile(userId) {
  return run(`DELETE FROM profile WHERE user_id = ?`, [userId]);
}

// ---------------------------------------------------------------------------
// Project helpers
// ---------------------------------------------------------------------------

async function createProject({ userId, title = 'Untitled', documentType = 'essay' } = {}) {
  const result = await run(
    `INSERT INTO projects (user_id, title, document_type) VALUES (?, ?, ?)`,
    [userId, title, documentType]
  );
  return getProjectById(result.lastID, userId);
}

async function getAllProjects(userId) {
  return all(
    `SELECT id, title, document_type, document_content, status, created_at, updated_at
     FROM projects WHERE user_id = ? ORDER BY updated_at DESC`,
    [userId]
  );
}

async function getProjectById(id, userId) {
  return get(
    `SELECT id, title, document_type, document_content, status, created_at, updated_at
     FROM projects WHERE id = ? AND user_id = ?`,
    [id, userId]
  );
}

async function updateProject(id, fields, userId) {
  const allowed = ['title', 'document_type', 'document_content', 'status'];
  const updates = Object.entries(fields).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return;
  const setClauses = updates.map(([k]) => `${k} = ?`).join(', ');
  const values = updates.map(([, v]) => v);
  return run(
    `UPDATE projects SET ${setClauses}, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    [...values, id, userId]
  );
}

async function deleteProject(id, userId) {
  // CASCADE deletes conversations automatically via FK
  return run(`DELETE FROM projects WHERE id = ? AND user_id = ?`, [id, userId]);
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

module.exports = {
  db,
  init,
  cleanOldData,
  upsertUser,
  logUsage,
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

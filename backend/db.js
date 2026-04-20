const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// ---------------------------------------------------------------------------
// Promise wrappers (same interface as before)
// ---------------------------------------------------------------------------

async function run(sql, params = []) {
  const res = await pool.query(sql, params);
  return {
    lastID: res.rows[0]?.id ?? null,
    changes: res.rowCount,
    rows: res.rows,
  };
}

async function all(sql, params = []) {
  const res = await pool.query(sql, params);
  return res.rows;
}

async function get(sql, params = []) {
  const res = await pool.query(sql, params);
  return res.rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// init() — creates tables, runs migration, creates indexes
// ---------------------------------------------------------------------------

async function init() {
  // --- users ---
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id             SERIAL PRIMARY KEY,
      clerk_user_id  TEXT NOT NULL UNIQUE,
      email          TEXT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // --- projects ---
  await pool.query(`
    CREATE TABLE IF NOT EXISTS projects (
      id               SERIAL PRIMARY KEY,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title            TEXT NOT NULL DEFAULT 'Untitled',
      document_type    TEXT NOT NULL DEFAULT 'essay',
      document_content TEXT NOT NULL DEFAULT '',
      status           TEXT NOT NULL DEFAULT 'in_progress'
                         CHECK(status IN ('in_progress', 'completed')),
      created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // --- conversations (parent: one per user+project) ---
  await pool.query(`
    CREATE TABLE IF NOT EXISTS conversations (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // --- messages (formerly conversations — individual chat turns) ---
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id              SERIAL PRIMARY KEY,
      conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
      user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id      INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      role            TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content         TEXT NOT NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // --- profile ---
  await pool.query(`
    CREATE TABLE IF NOT EXISTS profile (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      key        TEXT NOT NULL,
      value      TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // --- usage_logs (metadata as JSONB for queryability) ---
  await pool.query(`
    CREATE TABLE IF NOT EXISTS usage_logs (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL,
      event      TEXT NOT NULL,
      metadata   JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // --- indexes ---
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_users_clerk         ON users(clerk_user_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_projects_user       ON projects(user_id, updated_at)`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_conv_user_proj ON conversations(user_id, COALESCE(project_id, -1))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_conversations_user  ON conversations(user_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_messages_conv       ON messages(conversation_id, id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_messages_user       ON messages(user_id, id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_messages_proj       ON messages(project_id, id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_profile_user        ON profile(user_id, project_id, key)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_usage_logs_user     ON usage_logs(user_id, created_at)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_usage_logs_event    ON usage_logs(event, created_at)`);

  // --- subscription columns (added after initial launch) ---
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free'`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ls_subscription_id TEXT`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ls_customer_id TEXT`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS current_period_ends_at TIMESTAMPTZ`);

  // --- project feature columns (added after initial launch) ---
  await pool.query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE`);
  await pool.query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE`);
  await pool.query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS share_token TEXT`);

  // --- profile project-scoping migration (added after initial launch) ---
  await pool.query(`ALTER TABLE profile ADD COLUMN IF NOT EXISTS project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE`);
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_name = 'profile'
          AND constraint_name = 'profile_user_id_key_key'
          AND constraint_type = 'UNIQUE'
      ) THEN
        ALTER TABLE profile DROP CONSTRAINT profile_user_id_key_key;
      END IF;
    END
    $$
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_profile_user_proj_key
    ON profile(user_id, COALESCE(project_id, -1), key)
  `);

  console.log('[db] PostgreSQL tables and indexes ready');
}

// ---------------------------------------------------------------------------
// User helpers
// ---------------------------------------------------------------------------

async function upsertUser(clerkUserId, email = null) {
  await pool.query(
    `INSERT INTO users (clerk_user_id, email, last_active_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT(clerk_user_id) DO UPDATE SET
       last_active_at = NOW(),
       email = COALESCE(EXCLUDED.email, users.email)`,
    [clerkUserId, email]
  );
  return get('SELECT * FROM users WHERE clerk_user_id = $1', [clerkUserId]);
}

// ---------------------------------------------------------------------------
// Analytics helpers
// ---------------------------------------------------------------------------

async function logUsage(userId, event, metadata = null) {
  return pool.query(
    `INSERT INTO usage_logs (user_id, event, metadata) VALUES ($1, $2, $3)`,
    [userId, event, metadata ?? null]  // pg serialises JS objects to JSONB automatically
  );
}

// ---------------------------------------------------------------------------
// Cleanup — delete old completed-project conversations, orphans
// ---------------------------------------------------------------------------

async function cleanOldData() {
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const msgTable = (await isMigrated()) ? 'messages' : 'conversations';
  const r1 = await pool.query(
    `DELETE FROM ${msgTable}
     WHERE created_at < $1
       AND project_id IN (SELECT id FROM projects WHERE status = 'completed')`,
    [sixMonthsAgo.toISOString()]
  );

  const r2 = await pool.query(
    `DELETE FROM ${msgTable}
     WHERE project_id IS NOT NULL
       AND project_id NOT IN (SELECT id FROM projects)`
  );

  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const r3 = await pool.query(
    `DELETE FROM usage_logs WHERE created_at < $1`,
    [oneYearAgo.toISOString()]
  );

  console.log(
    `[db] cleanup: removed ${r1.rowCount} old conversations, ` +
    `${r2.rowCount} orphans, ${r3.rowCount} old logs`
  );
}

// ---------------------------------------------------------------------------
// Conversation helpers
// ---------------------------------------------------------------------------

// Detects whether the DB has been migrated to the new schema.
// Old schema: conversations has a 'role' column (it stored raw messages).
// New schema: conversations is just a parent container (no role column).
let _migratedSchema = null;
async function isMigrated() {
  if (_migratedSchema !== null) return _migratedSchema;
  const res = await pool.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'conversations' AND column_name = 'role'`
  );
  _migratedSchema = res.rows.length === 0; // no 'role' col = new schema
  return _migratedSchema;
}

async function insertMessage(role, content, userId, projectId = null) {
  if (await isMigrated()) {
    // New schema: upsert conversations parent row, then insert into messages
    const convRes = await pool.query(
      `INSERT INTO conversations (user_id, project_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, COALESCE(project_id, -1)) DO UPDATE SET created_at = conversations.created_at
       RETURNING id`,
      [userId, projectId]
    );
    return pool.query(
      `INSERT INTO messages (conversation_id, user_id, project_id, role, content)
       VALUES ($1, $2, $3, $4, $5)`,
      [convRes.rows[0].id, userId, projectId, role, content]
    );
  }
  // Old schema: insert directly into conversations
  return pool.query(
    `INSERT INTO conversations (user_id, project_id, role, content) VALUES ($1, $2, $3, $4)`,
    [userId, projectId, role, content]
  );
}

async function getAllMessages(userId, projectId = null) {
  const table = (await isMigrated()) ? 'messages' : 'conversations';
  if (projectId != null) {
    return all(
      `SELECT id, role, content, created_at FROM ${table}
       WHERE user_id = $1 AND project_id = $2 ORDER BY id ASC`,
      [userId, projectId]
    );
  }
  return all(
    `SELECT id, role, content, created_at FROM ${table}
     WHERE user_id = $1 AND project_id IS NULL ORDER BY id ASC`,
    [userId]
  );
}

async function clearConversation(userId, projectId = null) {
  const table = (await isMigrated()) ? 'messages' : 'conversations';
  if (projectId != null) {
    return pool.query(`DELETE FROM ${table} WHERE user_id = $1 AND project_id = $2`, [userId, projectId]);
  }
  return pool.query(`DELETE FROM ${table} WHERE user_id = $1 AND project_id IS NULL`, [userId]);
}

// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------

const VALID_PROFILE_KEYS = ['traits', 'experiences', 'values', 'goals', 'tone', 'raw_quotes'];

async function upsertProfileKey(key, value, userId, projectId = null) {
  if (!VALID_PROFILE_KEYS.includes(key)) {
    throw new Error(`Invalid profile key: ${key}`);
  }
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  const pid = projectId ? Number(projectId) : null;
  return pool.query(
    `INSERT INTO profile (user_id, project_id, key, value, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT(user_id, COALESCE(project_id, -1), key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [userId, pid, key, serialized]
  );
}

async function getProfile(userId, projectId = null) {
  const pid = projectId ? Number(projectId) : null;
  const rows = pid != null
    ? await all(`SELECT key, value FROM profile WHERE user_id = $1 AND project_id = $2`, [userId, pid])
    : await all(`SELECT key, value FROM profile WHERE user_id = $1 AND project_id IS NULL`, [userId]);
  const profile = {};
  for (const row of rows) {
    try { profile[row.key] = JSON.parse(row.value); }
    catch { profile[row.key] = row.value; }
  }
  return profile;
}

async function clearProfile(userId, projectId = null) {
  const pid = projectId ? Number(projectId) : null;
  if (pid != null) {
    return pool.query(`DELETE FROM profile WHERE user_id = $1 AND project_id = $2`, [userId, pid]);
  }
  return pool.query(`DELETE FROM profile WHERE user_id = $1 AND project_id IS NULL`, [userId]);
}

// ---------------------------------------------------------------------------
// Project helpers
// ---------------------------------------------------------------------------

async function createProject({ userId, title = 'Untitled', documentType = 'essay' } = {}) {
  const res = await pool.query(
    `INSERT INTO projects (user_id, title, document_type) VALUES ($1, $2, $3) RETURNING id`,
    [userId, title, documentType]
  );
  return getProjectById(res.rows[0].id, userId);
}

async function getAllProjects(userId) {
  return all(
    `SELECT id, title, document_type, document_content, status, pinned, archived, share_token, created_at, updated_at
     FROM projects WHERE user_id = $1 AND archived = FALSE ORDER BY pinned DESC, updated_at DESC`,
    [userId]
  );
}

async function getProjectById(id, userId) {
  return get(
    `SELECT id, title, document_type, document_content, status, pinned, archived, share_token, created_at, updated_at
     FROM projects WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
}

async function updateProject(id, fields, userId) {
  const allowed = ['title', 'document_type', 'document_content', 'status', 'pinned', 'archived', 'share_token'];
  const updates = Object.entries(fields).filter(([k]) => allowed.includes(k));
  if (updates.length === 0) return;
  const setClauses = updates.map(([k], i) => `${k} = $${i + 1}`).join(', ');
  const values = updates.map(([, v]) => v);
  return pool.query(
    `UPDATE projects SET ${setClauses}, updated_at = NOW() WHERE id = $${values.length + 1} AND user_id = $${values.length + 2}`,
    [...values, id, userId]
  );
}

async function getArchivedProjects(userId) {
  return all(
    `SELECT id, title, document_type, document_content, status, pinned, archived, share_token, created_at, updated_at
     FROM projects WHERE user_id = $1 AND archived = TRUE ORDER BY updated_at DESC`,
    [userId]
  );
}

async function deleteProject(id, userId) {
  return pool.query(`DELETE FROM projects WHERE id = $1 AND user_id = $2`, [id, userId]);
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

// Convert SQLite-style ? placeholders to PostgreSQL $1, $2, ... so that
// any route file that calls db.all/db.get/db.run directly keeps working.
function convertPlaceholders(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

const db = {
  all: (sql, params = []) => all(convertPlaceholders(sql), params),
  get: (sql, params = []) => get(convertPlaceholders(sql), params),
  run: (sql, params = []) => run(convertPlaceholders(sql), params),
  query: (sql, params) => pool.query(sql, params),
};

module.exports = {
  db,
  pool,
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
  getArchivedProjects,
  getProjectById,
  updateProject,
  deleteProject,
};

const { Pool } = require('pg');
const { runMigrations } = require('./migrations/runner');

// max is PER PROCESS and we run under PM2 cluster mode, so the real ceiling is
// max * instances. Keep the product comfortably under the Postgres connection
// limit (Supabase's transaction pooler on :6543 is the right target for this).
// connectionTimeoutMillis matters as much as max: without it a saturated pool
// makes a request hang indefinitely instead of failing fast.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX) || 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

// An idle client dying (pooler timeout, network blip) emits 'error' on the pool.
// Without a listener that is an unhandled event and takes the process down.
pool.on('error', (err) => {
  console.error('[db] idle client error', err.message);
});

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
// init() — runs all pending migrations in order
// ---------------------------------------------------------------------------

async function init() {
  await runMigrations(pool);
  console.log('[db] ready');
}

// ---------------------------------------------------------------------------
// User helpers
// ---------------------------------------------------------------------------

async function upsertUser(clerkUserId, email = null) {
  // If a row already exists for this email (e.g. user re-signed-up after Clerk
  // instance switch), adopt the new Clerk ID so existing data is preserved.
  // This hands over the account, so callers must only pass a VERIFIED email.
  // Skipped when the login already has its own row, and limited to one row,
  // because clerk_user_id is unique.
  if (email) {
    await pool.query(
      `UPDATE users SET clerk_user_id = $1, last_active_at = NOW()
       WHERE id = (SELECT id FROM users WHERE email = $2 ORDER BY id LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM users WHERE clerk_user_id = $1)`,
      [clerkUserId, email]
    );
  }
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

async function getFirstMessage(userId, projectId = null) {
  const table = (await isMigrated()) ? 'messages' : 'conversations';
  const rows = projectId != null
    ? await all(`SELECT id, role, content, created_at FROM ${table} WHERE user_id = $1 AND project_id = $2 ORDER BY id ASC LIMIT 1`, [userId, projectId])
    : await all(`SELECT id, role, content, created_at FROM ${table} WHERE user_id = $1 AND project_id IS NULL ORDER BY id ASC LIMIT 1`, [userId]);
  return rows[0] ?? null;
}

async function getRecentMessages(userId, projectId = null, limit = 20) {
  const table = (await isMigrated()) ? 'messages' : 'conversations';
  if (projectId != null) {
    const rows = await all(
      `SELECT id, role, content, created_at FROM ${table}
       WHERE user_id = $1 AND project_id = $2 ORDER BY id DESC LIMIT $3`,
      [userId, projectId, limit]
    );
    return rows.reverse();
  }
  const rows = await all(
    `SELECT id, role, content, created_at FROM ${table}
     WHERE user_id = $1 AND project_id IS NULL ORDER BY id DESC LIMIT $2`,
    [userId, limit]
  );
  return rows.reverse();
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

const VALID_PROFILE_KEYS = ['traits', 'experiences', 'values', 'goals', 'tone', 'raw_quotes', 'style_markers', 'style_overrides'];

async function upsertProfileKey(key, value, userId) {
  if (!VALID_PROFILE_KEYS.includes(key)) {
    throw new Error(`Invalid profile key: ${key}`);
  }
  const serialized = typeof value === 'string' ? value : JSON.stringify(value);
  return pool.query(
    `INSERT INTO profile (user_id, key, value, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT(user_id, key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [userId, key, serialized]
  );
}

async function upsertProfileBatch(entries, userId) {
  const valid = entries.filter(({ key }) => VALID_PROFILE_KEYS.includes(key));
  if (!valid.length) return;
  const placeholders = valid.map((_, i) => `($1, $${i * 2 + 2}, $${i * 2 + 3}, NOW())`).join(', ');
  const values = [userId];
  for (const { key, value } of valid) {
    values.push(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
  invalidateProfileCache(userId);
  return pool.query(
    `INSERT INTO profile (user_id, key, value, updated_at)
     VALUES ${placeholders}
     ON CONFLICT(user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    values
  );
}

const _profileCache = new Map();
const PROFILE_CACHE_TTL = 5 * 60 * 1000;

async function getProfile(userId) {
  const rows = await all(`SELECT key, value FROM profile WHERE user_id = $1`, [userId]);
  const profile = {};
  for (const row of rows) {
    try { profile[row.key] = JSON.parse(row.value); }
    catch { profile[row.key] = row.value; }
  }
  return profile;
}

async function getProfileCached(userId) {
  const key = String(userId);
  const cached = _profileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.profile;
  const profile = await getProfile(userId);
  _profileCache.set(key, { profile, expiresAt: Date.now() + PROFILE_CACHE_TTL });
  return profile;
}

function invalidateProfileCache(userId) {
  _profileCache.delete(String(userId));
}

async function clearProfile(userId) {
  invalidateProfileCache(userId);
  return pool.query(`DELETE FROM profile WHERE user_id = $1`, [userId]);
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
  getFirstMessage,
  getRecentMessages,
  clearConversation,
  upsertProfileKey,
  upsertProfileBatch,
  getProfile,
  getProfileCached,
  invalidateProfileCache,
  clearProfile,
  VALID_PROFILE_KEYS,
  createProject,
  getAllProjects,
  getArchivedProjects,
  getProjectById,
  updateProject,
  deleteProject,
};

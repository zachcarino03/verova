const fs = require('fs');
const path = require('path');

// Arbitrary but fixed — every worker must ask for the same lock id.
const MIGRATION_LOCK_ID = 4820193;

/**
 * Runs any pending SQL migration files in numeric order.
 * Tracks completed migrations in a _migrations table so each file runs exactly once.
 *
 * Every PM2 worker calls this on boot, so the run is wrapped in a Postgres
 * advisory lock. Without it the workers race: two of them read the same empty
 * appliedSet, both apply the same file, the loser throws, and server.js turns
 * that into process.exit(1) — a boot crash loop that reads from outside as the
 * backend hanging.
 *
 * The lock is transaction-scoped (pg_advisory_xact_lock) rather than
 * session-scoped: a session lock silently stops working behind a transaction
 * pooler, which hands out a different server connection per statement. A
 * transaction pins one connection for its whole life, so this holds either way,
 * and COMMIT is what releases it.
 */
async function runMigrations(pool) {
  const lock = await pool.connect();
  try {
    await lock.query('BEGIN');
    await lock.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
    await applyPending(pool);
    await lock.query('COMMIT');
  } catch (err) {
    await lock.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    lock.release();
  }
}

async function applyPending(pool) {
  // Ensure the tracking table exists
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id         SERIAL PRIMARY KEY,
      filename   TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Load already-applied migrations
  const applied = await pool.query('SELECT filename FROM _migrations');
  const appliedSet = new Set(applied.rows.map(r => r.filename));

  // Discover migration files, sorted numerically
  const dir = path.join(__dirname);
  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.sql'))
    .sort();

  let ran = 0;
  for (const file of files) {
    if (appliedSet.has(file)) continue;

    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`[migrations] applied: ${file}`);
      ran++;
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`[migrations] failed on ${file}: ${err.message}`);
    } finally {
      client.release();
    }
  }

  if (ran === 0) console.log('[migrations] all up to date');
}

module.exports = { runMigrations };

const fs = require('fs');
const path = require('path');

/**
 * Runs any pending SQL migration files in numeric order.
 * Tracks completed migrations in a _migrations table so each file runs exactly once.
 */
async function runMigrations(pool) {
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

const express = require('express');
const { pool } = require('../db');
const adminOnly = require('../middleware/adminOnly');
const { adminLimiter } = require('../middleware/rateLimiter');
const logger = require('../logger');

const router = express.Router();

const ADMIN_CACHE_TTL = 5 * 60 * 1000;
let _usageCache = null;
let _usageCacheExpiry = 0;
let _statsCache = null;
let _statsCacheExpiry = 0;

// All admin routes require adminOnly middleware + rate limit
router.use(adminOnly, adminLimiter);

const PRICING = {
  'claude-haiku-4-5-20251001': { input: 0.80 / 1e6, output: 4.00 / 1e6 },
  'claude-sonnet-4-20250514':  { input: 3.00 / 1e6, output: 15.00 / 1e6 },
  'claude-sonnet-4-6':         { input: 3.00 / 1e6, output: 15.00 / 1e6 },
};

function calcCost(rows) {
  let totalCost = 0;
  let totalInput = 0;
  let totalOutput = 0;
  let totalCalls = 0;

  const byModel = {};

  for (const row of rows) {
    const input = parseInt(row.input_tokens) || 0;
    const output = parseInt(row.output_tokens) || 0;
    const calls = parseInt(row.call_count) || 0;
    const pricing = PRICING[row.model] || { input: 0, output: 0 };
    const cost = input * pricing.input + output * pricing.output;

    totalInput += input;
    totalOutput += output;
    totalCalls += calls;
    totalCost += cost;

    byModel[row.model] = byModel[row.model] || { input_tokens: 0, output_tokens: 0, call_count: 0, cost: 0 };
    byModel[row.model].input_tokens += input;
    byModel[row.model].output_tokens += output;
    byModel[row.model].call_count += calls;
    byModel[row.model].cost += cost;
  }

  return { totalCost, totalInput, totalOutput, totalCalls, byModel, rows };
}

// GET /api/admin/stats
router.get('/stats', async (req, res) => {
  if (_statsCache && Date.now() < _statsCacheExpiry) return res.json(_statsCache);
  try {
    const usersResult = await pool.query(`
      SELECT
        COUNT(*)                                                       AS total_users,
        COUNT(*) FILTER (WHERE plan = 'free')                          AS free_users,
        COUNT(*) FILTER (WHERE plan = 'pro')                           AS pro_users,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') AS signups_last_7d
      FROM users
    `);

    const allTimeResult = await pool.query(`
      SELECT
        SUM((metadata->>'input_tokens')::int)  AS total_input_tokens,
        SUM((metadata->>'output_tokens')::int) AS total_output_tokens,
        COUNT(*)                                AS total_calls
      FROM usage_logs
      WHERE metadata IS NOT NULL
    `);

    const result = { users: usersResult.rows[0], allTime: allTimeResult.rows[0] };
    _statsCache = result;
    _statsCacheExpiry = Date.now() + ADMIN_CACHE_TTL;
    return res.json(result);
  } catch (err) {
    logger.error('[admin stats error]', { message: err.message });
    return res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// GET /api/admin/usage
router.get('/usage', async (req, res) => {
  if (_usageCache && Date.now() < _usageCacheExpiry) return res.json(_usageCache);
  try {
    const periods = {
      today:   '1 day',
      last7d:  '7 days',
      last30d: '30 days',
    };

    const results = {};

    for (const [key, interval] of Object.entries(periods)) {
      const { rows } = await pool.query(`
        SELECT
          metadata->>'model'                        AS model,
          event,
          SUM((metadata->>'input_tokens')::int)     AS input_tokens,
          SUM((metadata->>'output_tokens')::int)    AS output_tokens,
          COUNT(*)                                  AS call_count
        FROM usage_logs
        WHERE metadata IS NOT NULL
          AND metadata->>'model' IS NOT NULL
          AND created_at >= NOW() - $1::interval
        GROUP BY model, event
        ORDER BY model, event
      `, [interval]);

      results[key] = calcCost(rows);
    }

    // All time (no date filter)
    const { rows: allRows } = await pool.query(`
      SELECT
        metadata->>'model'                        AS model,
        event,
        SUM((metadata->>'input_tokens')::int)     AS input_tokens,
        SUM((metadata->>'output_tokens')::int)    AS output_tokens,
        COUNT(*)                                  AS call_count
      FROM usage_logs
      WHERE metadata IS NOT NULL
        AND metadata->>'model' IS NOT NULL
      GROUP BY model, event
      ORDER BY model, event
    `);

    results.allTime = calcCost(allRows);

    _usageCache = results;
    _usageCacheExpiry = Date.now() + ADMIN_CACHE_TTL;
    return res.json(results);
  } catch (err) {
    logger.error('[admin usage error]', { message: err.message });
    return res.status(500).json({ error: 'Failed to fetch usage' });
  }
});

module.exports = router;

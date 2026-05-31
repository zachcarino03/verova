const express = require('express');
const { pool } = require('../db');
const logger = require('../logger');

const router = express.Router();

/**
 * POST /api/user/accept-terms
 * Records that the authenticated user has accepted the Terms of Service.
 * Idempotent — safe to call multiple times (only writes if not already set).
 */
router.post('/accept-terms', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE users
       SET terms_accepted_at = NOW()
       WHERE id = $1 AND terms_accepted_at IS NULL
       RETURNING terms_accepted_at`,
      [req.userId]
    );

    // Whether it was just set or already existed, return the current timestamp
    if (rows.length === 0) {
      const { rows: existing } = await pool.query(
        `SELECT terms_accepted_at FROM users WHERE id = $1`,
        [req.userId]
      );
      return res.json({ terms_accepted_at: existing[0]?.terms_accepted_at ?? null });
    }

    logger.info('[accept-terms] recorded', { userId: req.userId });
    res.json({ terms_accepted_at: rows[0].terms_accepted_at });
  } catch (err) {
    logger.error('[accept-terms error]', { message: err.message });
    res.status(500).json({ error: 'Failed to record acceptance' });
  }
});

/**
 * GET /api/user/me
 * Returns the current user's record, including terms_accepted_at.
 * Used by the frontend on load to decide whether to show the consent modal.
 */
router.get('/me', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, email, plan, terms_accepted_at, created_at, show_archive_notice, profile_onboarding_done FROM users WHERE id = $1`,
      [req.userId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });

    // Compute profile depth stats from actual profile data
    const { rows: profileRows } = await pool.query(
      `SELECT key, value FROM profile WHERE user_id = $1`,
      [req.userId]
    );
    let traitCount = 0;
    for (const row of profileRows) {
      try {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed)) traitCount += parsed.length;
        else if (typeof parsed === 'string' && parsed.length > 0) traitCount += 1;
      } catch { /* skip unparseable */ }
    }

    const { rows: convoRows } = await pool.query(
      `SELECT COUNT(DISTINCT project_id) FROM messages WHERE user_id = $1 AND role = 'user'`,
      [req.userId]
    );
    const conversationCount = parseInt(convoRows[0].count, 10) || 0;

    res.json({ ...rows[0], trait_count: traitCount, conversation_count: conversationCount });
  } catch (err) {
    logger.error('[user/me error]', { message: err.message });
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

/**
 * POST /api/user/onboarding-done
 * Marks that the user has completed the profile onboarding sequence.
 * Idempotent — safe to call multiple times.
 */
router.post('/onboarding-done', async (req, res) => {
  try {
    await pool.query(`UPDATE users SET profile_onboarding_done = TRUE WHERE id = $1`, [req.userId]);
    res.json({ ok: true });
  } catch (err) {
    logger.error('[onboarding-done error]', { message: err.message });
    res.status(500).json({ error: 'Failed to mark onboarding done' });
  }
});

/**
 * POST /api/user/dismiss-archive-notice
 * Clears the one-time archive notice flag shown after subscription cancellation.
 */
router.post('/dismiss-archive-notice', async (req, res) => {
  try {
    await pool.query(`UPDATE users SET show_archive_notice = FALSE WHERE id = $1`, [req.userId]);
    res.json({ ok: true });
  } catch (err) {
    logger.error('[dismiss-archive-notice error]', { message: err.message });
    res.status(500).json({ error: 'Failed to dismiss notice' });
  }
});

module.exports = router;

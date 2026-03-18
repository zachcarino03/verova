const express = require('express');
const { getProfile, upsertProfileKey, clearProfile, VALID_PROFILE_KEYS } = require('../db');

const router = express.Router();

// GET /api/profile
router.get('/', async (req, res) => {
  try {
    const profile = await getProfile(req.userId);
    return res.json(profile);
  } catch (err) {
    console.error('[profile get error]', err);
    return res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// PATCH /api/profile
router.patch('/', async (req, res) => {
  const { key, value, updates } = req.body;
  const uid = req.userId;

  try {
    if (updates && typeof updates === 'object') {
      for (const [k, v] of Object.entries(updates)) {
        await upsertProfileKey(k, v, uid);
      }
    } else if (key && value !== undefined) {
      await upsertProfileKey(key, value, uid);
    } else {
      return res.status(400).json({
        error: 'Provide either { key, value } or { updates: { key: value } }',
      });
    }

    return res.json({ ok: true, profile: await getProfile(uid) });
  } catch (err) {
    console.error('[profile patch error]', err);
    return res.status(400).json({ error: err.message });
  }
});

// DELETE /api/profile
router.delete('/', async (req, res) => {
  try {
    await clearProfile(req.userId);
    return res.json({ ok: true });
  } catch (err) {
    console.error('[profile delete error]', err);
    return res.status(500).json({ error: 'Failed to clear profile' });
  }
});

// GET /api/profile/keys
router.get('/keys', (req, res) => {
  return res.json({ keys: VALID_PROFILE_KEYS });
});

module.exports = router;

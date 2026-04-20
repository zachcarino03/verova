const express = require('express');
const { z } = require('zod');
const { getProfile, upsertProfileKey, clearProfile, VALID_PROFILE_KEYS } = require('../db');
const { validate } = require('../middleware/validate');

const router = express.Router();

// Profile PATCH accepts either { key, value } or { updates: { key: value } }
// Key whitelist enforcement is handled in db.upsertProfileKey (second layer).
const profilePatchSchema = z.object({
  key:       z.string().max(100).optional(),
  value:     z.unknown().optional(),
  updates:   z.record(z.string().max(100), z.unknown()).optional(),
  projectId: z.number().int().positive().nullable().optional(),
});

// GET /api/profile
router.get('/', async (req, res) => {
  try {
    const pid = req.query.projectId ? Number(req.query.projectId) : null;
    const profile = await getProfile(req.userId, pid);
    return res.json(profile);
  } catch (err) {
    console.error('[profile get error]', err);
    return res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// PATCH /api/profile
router.patch('/', validate(profilePatchSchema), async (req, res) => {
  const { key, value, updates, projectId } = req.body;
  const uid = req.userId;
  const pid = projectId ? Number(projectId) : null;

  try {
    if (updates && typeof updates === 'object') {
      for (const [k, v] of Object.entries(updates)) {
        await upsertProfileKey(k, v, uid, pid);
      }
    } else if (key && value !== undefined) {
      await upsertProfileKey(key, value, uid, pid);
    } else {
      return res.status(400).json({
        error: 'Provide either { key, value } or { updates: { key: value } }',
      });
    }

    return res.json({ ok: true, profile: await getProfile(uid, pid) });
  } catch (err) {
    console.error('[profile patch error]', err);
    return res.status(400).json({ error: err.message });
  }
});

// DELETE /api/profile
router.delete('/', async (req, res) => {
  try {
    const pid = req.query.projectId ? Number(req.query.projectId) : null;
    await clearProfile(req.userId, pid);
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

const express = require('express');
const { z } = require('zod');
const { randomUUID } = require('crypto');
const router = express.Router();
const { db, pool, createProject, getAllProjects, getProjectById, updateProject, deleteProject, getAllMessages } = require('../db');
const { validate } = require('../middleware/validate');
const { FREE_PROJECT_LIMIT } = require('../config/limits');
const logger = require('../logger');

const createProjectSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  document_type: z.string().max(100).optional(),
});

const updateProjectSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  status: z.string().max(50).optional(),
  document_content: z.string().max(500000).optional(),
  document_type: z.string().max(100).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
});

// GET /api/projects — all projects for user
router.get('/', async (req, res) => {
  try {
    const projects = await getAllProjects(req.userId);
    // Return preview (first 100 chars of document, HTML tags stripped)
    const withPreview = projects.map(p => ({
      ...p,
      preview: p.document_content
        ? p.document_content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
        : '',
      document_content: undefined,
    }));
    res.json(withPreview);
  } catch (err) {
    logger.error('[projects] list error', { message: err.message });
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// POST /api/projects — create new project
router.post('/', validate(createProjectSchema), async (req, res) => {
  try {
    const userRow = await pool.query('SELECT plan FROM users WHERE id = $1', [req.userId]);
    const plan = userRow.rows[0]?.plan || 'free';
    const { title = 'Untitled', document_type = 'essay' } = req.body;

    if (plan !== 'pro') {
      // Atomic insert: only succeeds if the user is under the project limit.
      // Prevents race conditions where two simultaneous requests both pass a
      // separate count check and each create a project, exceeding the limit.
      const result = await pool.query(
        `INSERT INTO projects (user_id, title, document_type)
         SELECT $1, $2, $3
         WHERE (SELECT COUNT(*) FROM projects WHERE user_id = $1 AND archived = FALSE) < $4
         RETURNING id`,
        [req.userId, title, document_type, FREE_PROJECT_LIMIT]
      );
      if (!result.rows[0]) return res.status(403).json({ error: 'free_limit_reached' });
      const project = await getProjectById(result.rows[0].id, req.userId);
      return res.status(201).json(project);
    }

    const project = await createProject({ userId: req.userId, title, documentType: document_type });
    res.status(201).json(project);
  } catch (err) {
    logger.error('[projects] create error', { message: err.message });
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// GET /api/projects/archived — archived projects for user (must be before /:id)
router.get('/archived', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, title, document_type, document_content, status, pinned, archived, share_token, created_at, updated_at
       FROM projects
       WHERE user_id = $1 AND archived = TRUE
       ORDER BY updated_at DESC`,
      [req.userId]
    );
    const withPreview = rows.map(p => ({
      ...p,
      preview: p.document_content
        ? p.document_content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
        : '',
      document_content: undefined,
    }));
    res.json(withPreview);
  } catch (err) {
    logger.error('[projects] archived list error', { message: err.message });
    res.status(500).json({ error: 'Failed to fetch archived projects' });
  }
});

// GET /api/projects/:id — single project
router.get('/:id', async (req, res) => {
  try {
    const project = await getProjectById(req.params.id, req.userId);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json(project);
  } catch (err) {
    logger.error('[projects] get error', { message: err.message });
    res.status(500).json({ error: 'Failed to fetch project' });
  }
});

// GET /api/projects/:id/authorship — the raw material for a "proof of authorship"
// record: when the project started, and the interview the draft was built from,
// with timestamps. Read-only; the client renders it with the local version history.
router.get('/:id/authorship', async (req, res) => {
  try {
    const project = await getProjectById(req.params.id, req.userId);
    if (!project) return res.status(404).json({ error: 'Project not found' });

    const messages = await getAllMessages(req.userId, project.id);
    const interview = messages
      // Attachments are stored with their extracted text — keep only the label
      // so the record shows what was shared without dumping the whole file.
      .map(m => ({
        role: m.role,
        content: m.role === 'user' && /^\[(Attached|Image)/.test(m.content)
          ? m.content.split('\n')[0]
          : m.content,
        at: m.created_at,
      }));

    const words = t => (t || '').trim().split(/\s+/).filter(Boolean).length;
    const userTurns = interview.filter(m => m.role === 'user');
    const days = new Set(interview.map(m => new Date(m.at).toISOString().slice(0, 10)));

    res.json({
      project: {
        id: project.id,
        title: project.title,
        documentType: project.document_type,
        createdAt: project.created_at,
        updatedAt: project.updated_at,
      },
      stats: {
        userMessages: userTurns.length,
        userWords: userTurns.reduce((n, m) => n + words(m.content), 0),
        documentWords: words(project.document_content),
        activeDays: days.size,
        firstMessageAt: interview[0]?.at || null,
        lastMessageAt: interview[interview.length - 1]?.at || null,
      },
      interview,
    });
  } catch (err) {
    logger.error('[projects] authorship error', { message: err.message });
    res.status(500).json({ error: 'Failed to build authorship record' });
  }
});

// PATCH /api/projects/:id — update title, status, document, pinned, archived
router.patch('/:id', validate(updateProjectSchema), async (req, res) => {
  try {
    const { title, status, document_content, document_type, pinned, archived } = req.body;
    const fields = {};
    if (title !== undefined) fields.title = title;
    if (status !== undefined) fields.status = status;
    if (document_content !== undefined) fields.document_content = document_content;
    if (document_type !== undefined) fields.document_type = document_type;
    if (pinned !== undefined) fields.pinned = pinned;
    if (archived !== undefined) fields.archived = archived;
    await updateProject(req.params.id, fields, req.userId);
    const updated = await getProjectById(req.params.id, req.userId);
    res.json(updated);
  } catch (err) {
    logger.error('[projects] update error', { message: err.message });
    res.status(500).json({ error: 'Failed to update project' });
  }
});

// POST /api/projects/:id/share — generate or return existing share token
router.post('/:id/share', async (req, res) => {
  try {
    const candidate = require('crypto').randomBytes(32).toString('hex');
    // COALESCE keeps the existing token if already set — atomic, no race condition.
    // Both concurrent requests get back the same token regardless of order.
    const { rows } = await pool.query(
      `UPDATE projects
       SET share_token = COALESCE(share_token, $1)
       WHERE id = $2 AND user_id = $3
       RETURNING share_token`,
      [candidate, req.params.id, req.userId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Project not found' });
    res.json({ token: rows[0].share_token });
  } catch (err) {
    logger.error('[projects] share error', { message: err.message });
    res.status(500).json({ error: 'Failed to share project' });
  }
});

// DELETE /api/projects/:id — delete project + its conversations
router.delete('/:id', async (req, res) => {
  try {
    const result = await deleteProject(req.params.id, req.userId);
    if (!result.rowCount) return res.status(404).json({ error: 'Project not found' });
    res.json({ ok: true });
  } catch (err) {
    logger.error('[projects] delete error', { message: err.message });
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

module.exports = router;

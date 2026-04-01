const express = require('express');
const { z } = require('zod');
const { randomUUID } = require('crypto');
const router = express.Router();
const { db, pool, createProject, getAllProjects, getArchivedProjects, getProjectById, updateProject, deleteProject } = require('../db');
const { validate } = require('../middleware/validate');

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
    // Return preview (first 100 chars of document)
    const withPreview = projects.map(p => ({
      ...p,
      preview: p.document_content ? p.document_content.slice(0, 100) : '',
      document_content: undefined,
    }));
    res.json(withPreview);
  } catch (err) {
    console.error('[projects] list error', err);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// POST /api/projects — create new project
router.post('/', validate(createProjectSchema), async (req, res) => {
  try {
    const userRow = await pool.query('SELECT plan FROM users WHERE id = $1', [req.userId]);
    const plan = userRow.rows[0]?.plan || 'free';
    if (plan !== 'pro') {
      const existingProjects = await db.all('SELECT id FROM projects WHERE user_id = ?', [req.userId]);
      if (existingProjects.length >= 1) {
        return res.status(403).json({ error: 'free_limit_reached' });
      }
    }
    const { title = 'Untitled', document_type = 'essay' } = req.body;
    const project = await createProject({ userId: req.userId, title, documentType: document_type });
    res.status(201).json(project);
  } catch (err) {
    console.error('[projects] create error', err);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// GET /api/projects/archived — archived projects for user
router.get('/archived', async (req, res) => {
  try {
    const projects = await getArchivedProjects(req.userId);
    const withPreview = projects.map(p => ({
      ...p,
      preview: p.document_content ? p.document_content.slice(0, 100) : '',
      document_content: undefined,
    }));
    res.json(withPreview);
  } catch (err) {
    console.error('[projects] archived list error', err);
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
    console.error('[projects] get error', err);
    res.status(500).json({ error: 'Failed to fetch project' });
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
    console.error('[projects] update error', err);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

// POST /api/projects/:id/share — generate or return existing share token
router.post('/:id/share', async (req, res) => {
  try {
    const project = await getProjectById(req.params.id, req.userId);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    let token = project.share_token;
    if (!token) {
      token = randomUUID();
      await updateProject(req.params.id, { share_token: token }, req.userId);
    }
    res.json({ token });
  } catch (err) {
    console.error('[projects] share error', err);
    res.status(500).json({ error: 'Failed to share project' });
  }
});

// DELETE /api/projects/:id — delete project + its conversations
router.delete('/:id', async (req, res) => {
  try {
    await deleteProject(req.params.id, req.userId);
    res.json({ ok: true });
  } catch (err) {
    console.error('[projects] delete error', err);
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

module.exports = router;

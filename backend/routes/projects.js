const express = require('express');
const router = express.Router();
const { createProject, getAllProjects, getProjectById, updateProject, deleteProject } = require('../db');

// GET /api/projects — all projects for user
router.get('/', async (req, res) => {
  try {
    const projects = await getAllProjects(1);
    // Return preview (first 100 chars of document)
    const withPreview = projects.map(p => ({
      ...p,
      preview: p.document ? p.document.slice(0, 100) : '',
      document: undefined, // don't send full doc in list
    }));
    res.json(withPreview);
  } catch (err) {
    console.error('[projects] list error', err);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
});

// POST /api/projects — create new project
router.post('/', async (req, res) => {
  try {
    const { title = 'Untitled', document_type = 'essay' } = req.body;
    const project = await createProject({ userId: 1, title, documentType: document_type });
    res.status(201).json(project);
  } catch (err) {
    console.error('[projects] create error', err);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// GET /api/projects/:id — single project
router.get('/:id', async (req, res) => {
  try {
    const project = await getProjectById(req.params.id, 1);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    res.json(project);
  } catch (err) {
    console.error('[projects] get error', err);
    res.status(500).json({ error: 'Failed to fetch project' });
  }
});

// PATCH /api/projects/:id — update title, status, or document
router.patch('/:id', async (req, res) => {
  try {
    const { title, status, document, document_type } = req.body;
    const fields = {};
    if (title !== undefined) fields.title = title;
    if (status !== undefined) fields.status = status;
    if (document !== undefined) fields.document = document;
    if (document_type !== undefined) fields.document_type = document_type;
    await updateProject(req.params.id, fields, 1);
    const updated = await getProjectById(req.params.id, 1);
    res.json(updated);
  } catch (err) {
    console.error('[projects] update error', err);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

// DELETE /api/projects/:id — delete project + its conversations
router.delete('/:id', async (req, res) => {
  try {
    await deleteProject(req.params.id, 1);
    res.json({ ok: true });
  } catch (err) {
    console.error('[projects] delete error', err);
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

module.exports = router;

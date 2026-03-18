require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { getAllMessages, init } = require('./db');

const chatRouter = require('./routes/chat');
const documentRouter = require('./routes/document');
const profileRouter = require('./routes/profile');
const voiceRouter = require('./routes/voice');
const projectsRouter = require('./routes/projects');

const app = express();
const PORT = process.env.PORT || 3001;

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(cors({
  origin: (origin, cb) => {
    // Allow any localhost origin (port varies in dev)
    if (!origin || /^http:\/\/localhost(:\d+)?$/.test(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type'],
}));

app.use(express.json());

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use('/api/chat', chatRouter);
app.use('/api', documentRouter);       // /api/stream-document, /api/update-document
app.use('/api/profile', profileRouter);
app.use('/api', voiceRouter);          // /api/speak
app.use('/api/projects', projectsRouter);

// GET /api/conversation
app.get('/api/conversation', async (req, res) => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    const messages = await getAllMessages(1, projectId);
    return res.json(messages);
  } catch (err) {
    console.error('[conversation error]', err);
    return res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// 404 catch-all for unknown API routes
// ---------------------------------------------------------------------------
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// ---------------------------------------------------------------------------
// Global error handler
// ---------------------------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[unhandled error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ---------------------------------------------------------------------------
// Start — init DB tables first, then begin accepting requests
// ---------------------------------------------------------------------------
init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Verve backend running on http://localhost:${PORT}`);

      if (!process.env.ANTHROPIC_API_KEY) {
        console.warn('WARNING: ANTHROPIC_API_KEY is not set. AI calls will fail.');
      }
      if (!process.env.ELEVENLABS_API_KEY) {
        console.warn('WARNING: ELEVENLABS_API_KEY is not set. Voice responses will be silent.');
      }
    });
  })
  .catch(err => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });

module.exports = app;

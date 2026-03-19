require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { getAllMessages, init, cleanOldData } = require('./db');
const { userSync } = require('./middleware/userSync');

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
    const allowed = [
      'https://app.verova.co',
      'http://localhost:5173',
      'http://localhost:5174',
    ];
    if (!origin || allowed.includes(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json());
app.options('*', cors());

// ---------------------------------------------------------------------------
// Routes — userSync verifies Clerk JWT on all /api routes
// ---------------------------------------------------------------------------
app.use('/api', userSync);

app.use('/api/chat', chatRouter);
app.use('/api', documentRouter);       // /api/stream-document, /api/update-document
app.use('/api/profile', profileRouter);
app.use('/api', voiceRouter);          // /api/speak
app.use('/api/projects', projectsRouter);

// GET /api/conversation
app.get('/api/conversation', async (req, res) => {
  try {
    const projectId = req.query.projectId ? Number(req.query.projectId) : null;
    const messages = await getAllMessages(req.userId, projectId);
    return res.json(messages);
  } catch (err) {
    console.error('[conversation error]', err);
    return res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

// Health check (public)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// ---------------------------------------------------------------------------
// 404 + global error handler
// ---------------------------------------------------------------------------
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[unhandled error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Verova backend running on http://localhost:${PORT}`);
      if (!process.env.ANTHROPIC_API_KEY) console.warn('WARNING: ANTHROPIC_API_KEY not set.');
      if (!process.env.OPENAI_API_KEY)    console.warn('WARNING: OPENAI_API_KEY not set. TTS will fail.');
    });

    // Run cleanup daily
    const ONE_DAY = 24 * 60 * 60 * 1000;
    setInterval(() => cleanOldData().catch(console.error), ONE_DAY);
  })
  .catch(err => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });

module.exports = app;

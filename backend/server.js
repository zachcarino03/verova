require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { getAllMessages, init, cleanOldData } = require('./db');
const { userSync } = require('./middleware/userSync');
const { generalLimiter, healthLimiter } = require('./middleware/rateLimiter');
const { validateQuery } = require('./middleware/validate');
const { z } = require('zod');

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

// Limit request body size to prevent resource exhaustion (OWASP A05)
app.use(express.json({ limit: '500kb' }));
app.options('*', cors());

// ---------------------------------------------------------------------------
// Rate limiting — general IP-based cap before auth runs (OWASP A04 / A05)
// ---------------------------------------------------------------------------
app.use('/api', generalLimiter);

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
const conversationQuerySchema = z.object({
  projectId: z.coerce.number().int().positive().optional(),
});
app.get('/api/conversation', validateQuery(conversationQuerySchema), async (req, res) => {
  try {
    const projectId = req.query.projectId ?? null;
    const messages = await getAllMessages(req.userId, projectId);
    return res.json(messages);
  } catch (err) {
    console.error('[conversation error]', err);
    return res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});

// Health check (public) — rate-limited separately since it bypasses auth
app.get('/api/health', healthLimiter, (_req, res) => {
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
// Startup environment variable validation (OWASP A02: Cryptographic Failures /
// A05: Security Misconfiguration) — fail fast in production if secrets are
// missing so misconfigured deployments never silently serve broken responses.
// ---------------------------------------------------------------------------
const REQUIRED_ENV_VARS = [
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'CLERK_SECRET_KEY',
  'DATABASE_URL',
];

const missingVars = REQUIRED_ENV_VARS.filter((v) => !process.env[v]);
if (missingVars.length > 0) {
  const msg = `Missing required environment variables: ${missingVars.join(', ')}`;
  if (process.env.NODE_ENV === 'production') {
    console.error(`[startup] FATAL — ${msg}`);
    process.exit(1);
  } else {
    console.warn(`[startup] WARNING — ${msg}`);
  }
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Verova backend running on http://localhost:${PORT}`);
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

require('dotenv').config();

const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const Sentry = require('@sentry/node');
const { WebSocketServer, WebSocket: WS } = require('ws');
const { getAllMessages, init, cleanOldData, pool } = require('./db');
const { userSync } = require('./middleware/userSync');
const { verifyToken } = require('@clerk/backend');
const { generalLimiter, healthLimiter, sharedLimiter } = require('./middleware/rateLimiter');
const { validateQuery } = require('./middleware/validate');
const { z } = require('zod');
const logger = require('./logger');

const chatRouter = require('./routes/chat');
const documentRouter = require('./routes/document');
const profileRouter = require('./routes/profile');
const voiceRouter = require('./routes/voice');
const projectsRouter = require('./routes/projects');
const webhooksRouter = require('./routes/webhooks');
const fungiesWebhooksRouter = require('./routes/fungiesWebhooks');
const adminRouter = require('./routes/admin');
const userRouter = require('./routes/user');

const app    = express();
const server = http.createServer(app);
const PORT   = process.env.PORT || 3001;

// ---------------------------------------------------------------------------
// Sentry — must be initialized before any other middleware
// ---------------------------------------------------------------------------
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: 0.2,
  });
}

// Railway (and most PaaS) sit behind a load balancer — trust the first proxy
// so req.ip resolves to the real client IP instead of the internal forwarder.
app.set('trust proxy', 1);

// ---------------------------------------------------------------------------
// Security headers (OWASP A05) — applied before any route handler
// contentSecurityPolicy disabled; API-only server has no HTML to protect.
// ---------------------------------------------------------------------------
app.use(helmet({ contentSecurityPolicy: false }));

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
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

// Webhook routes — raw body needed for HMAC verification, must come BEFORE express.json()
app.use('/api/webhooks', webhooksRouter);
app.use('/api/webhooks', fungiesWebhooksRouter);

// Limit request body size — raised to 15mb to support base64-encoded file attachments
// (10MB PDF → ~13.3MB base64; images cap at 5MB → ~6.7MB base64)
app.use(express.json({ limit: '15mb' }));
app.options('*', cors());

// ---------------------------------------------------------------------------
// Rate limiting — general IP-based cap before auth runs (OWASP A04 / A05)
// ---------------------------------------------------------------------------
app.use('/api', generalLimiter);

// Health check — public, before userSync so Railway/uptime probes don't auth
app.get('/api/health', healthLimiter, async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: true, timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ ok: false, db: false, timestamp: new Date().toISOString() });
  }
});

// GET /api/shared/:token — public view of a shared project (no auth required)
app.get('/api/shared/:token', sharedLimiter, async (req, res) => {
  try {
    const { token } = req.params;
    if (!token || token.length > 100) return res.status(400).json({ error: 'Invalid token' });
    const result = await pool.query(
      `SELECT title, document_type, document_content FROM projects WHERE share_token = $1`,
      [token]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Shared project not found' });
    res.json(result.rows[0]);
  } catch (err) {
    logger.error('[shared]', { message: err.message });
    res.status(500).json({ error: 'Failed to fetch shared project' });
  }
});

// ---------------------------------------------------------------------------
// Routes — userSync verifies Clerk JWT on all remaining /api routes
// ---------------------------------------------------------------------------
app.use('/api', userSync);

// GET /api/subscription — return user's current plan
app.get('/api/subscription', async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT plan, current_period_ends_at, ls_subscription_id, fungies_user_id FROM users WHERE id = $1',
      [req.userId]
    );
    const row = r.rows[0];
    // Pro via the old LemonSqueezy subscription, never migrated to a real
    // Fungies account — grandfathered in for free after the processor switch.
    const legacy = row?.plan === 'pro' && !!row?.ls_subscription_id && !row?.fungies_user_id;
    res.json({ plan: row?.plan || 'free', current_period_ends_at: row?.current_period_ends_at || null, legacy });
  } catch (err) {
    logger.error('[subscription]', { message: err.message });
    res.status(500).json({ error: 'Failed to fetch subscription' });
  }
});

// GET /api/subscription/portal — Fungies self-service portal URL for "manage billing".
// Unlike Paddle/FastSpring, Fungies has no per-customer portal-session API — it's a
// fixed store URL where the customer authenticates themselves via emailed magic link.
app.get('/api/subscription/portal', async (req, res) => {
  try {
    const r = await pool.query('SELECT fungies_user_id FROM users WHERE id = $1', [req.userId]);
    if (!r.rows[0]?.fungies_user_id) {
      return res.status(404).json({ error: 'No Fungies subscription on this account' });
    }
    const storeUrl = process.env.FUNGIES_STORE_URL;
    if (!storeUrl) {
      logger.error('[subscription/portal] FUNGIES_STORE_URL not set');
      return res.status(503).json({ error: 'Billing portal not configured' });
    }
    res.json({ url: `${storeUrl}/portal` });
  } catch (err) {
    logger.error('[subscription/portal]', { message: err.message });
    res.status(500).json({ error: 'Failed to create billing portal session' });
  }
});

app.use('/api', voiceRouter);          // /api/speak
app.use('/api/chat', chatRouter);
app.use('/api', documentRouter);       // /api/stream-document, /api/update-document
app.use('/api/profile', profileRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/user', userRouter);
app.use('/api/admin', userSync, adminRouter);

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
    logger.error('[conversation error]', { message: err.message });
    return res.status(500).json({ error: 'Failed to fetch conversation' });
  }
});


// ---------------------------------------------------------------------------
// 404 + global error handler
// ---------------------------------------------------------------------------
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Sentry error handler must come before the generic error handler
if (process.env.SENTRY_DSN) {
  Sentry.setupExpressErrorHandler(app);
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  const isProd = process.env.NODE_ENV === 'production';
  logger.error('[unhandled error]', isProd
    ? { message: err.message }
    : { message: err.message, stack: err.stack }
  );
  res.status(500).json({ error: 'Internal server error' });
});

// ---------------------------------------------------------------------------
// Startup environment variable validation (OWASP A02: Cryptographic Failures /
// A05: Security Misconfiguration) — fail fast in production if secrets are
// missing so misconfigured deployments never silently serve broken responses.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// WebSocket proxy — Deepgram STT
// The Deepgram API key never leaves the server. The browser connects here
// and we forward audio to Deepgram and transcripts back.
// ---------------------------------------------------------------------------
const ALLOWED_ORIGINS = [
  'https://app.verova.co',
  'http://localhost:5173',
  'http://localhost:5174',
];

const MAX_WS_CONNECTIONS = 500;
let wsConnections = 0;

const wss = new WebSocketServer({ server, path: '/api/stt' });

wss.on('connection', async (clientWs, req) => {
  if (wsConnections >= MAX_WS_CONNECTIONS) {
    clientWs.close(1013, 'Too many connections');
    return;
  }
  wsConnections++;
  clientWs.on('close', () => wsConnections--);
  // Block connections from unexpected or missing origins
  const origin = req.headers.origin;
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    clientWs.close(1008, 'Unauthorized');
    return;
  }

  // Verify Clerk JWT — origin headers are spoofable by non-browser clients
  const incoming = new URL(req.url, 'https://x');
  const token = incoming.searchParams.get('token');
  if (!token) {
    clientWs.close(1008, 'Unauthorized');
    return;
  }
  try {
    const result = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
    const payload = result?.data ?? result;
    if (result?.errors?.length || !payload?.sub) {
      clientWs.close(1008, 'Unauthorized');
      return;
    }
  } catch {
    clientWs.close(1008, 'Unauthorized');
    return;
  }

  const dgKey = process.env.DEEPGRAM_API_KEY;
  if (!dgKey) {
    clientWs.close(1011, 'STT not configured');
    return;
  }

  // Forward audio params to Deepgram — never forward the auth token
  const dgParams = new URLSearchParams();
  for (const [k, v] of incoming.searchParams) {
    if (k !== 'token') dgParams.set(k, v);
  }

  const dgWs = new WS(
    `wss://api.deepgram.com/v1/listen?${dgParams}`,
    ['token', dgKey]
  );

  dgWs.on('open', () => {
    logger.info('[stt proxy] Deepgram connected');
    // Tell the browser Deepgram is ready — the client won't start its
    // MediaRecorder until it receives this signal, so the WebM header
    // always arrives after Deepgram is open. No buffering needed.
    if (clientWs.readyState === WS.OPEN) {
      clientWs.send(JSON.stringify({ type: 'Ready' }));
    }
  });

  // Client → Deepgram (audio chunks)
  clientWs.on('message', (data) => {
    if (dgWs.readyState === WS.OPEN) {
      dgWs.send(data);
    } else {
      logger.warn('[stt proxy] audio dropped — dgWs state: ' + dgWs.readyState);
    }
  });

  // Deepgram → Client (transcription JSON)
  dgWs.on('message', (data) => {
    if (clientWs.readyState === WS.OPEN) clientWs.send(data.toString());
  });

  clientWs.on('close', () => { try { dgWs.close(); } catch {} });
  dgWs.on('close', (code, reason) => {
    logger.info('[stt proxy] Deepgram closed', { code, reason: reason?.toString() });
    if (clientWs.readyState === WS.OPEN) {
      try {
        clientWs.send(JSON.stringify({ type: 'error', message: 'Voice connection lost. Please try again.' }));
        clientWs.close();
      } catch {}
    }
  });
  clientWs.on('error', () => { try { dgWs.close(); } catch {} });
  dgWs.on('error', (err) => {
    logger.error('[stt proxy] Deepgram error', { message: err.message });
    if (clientWs.readyState === WS.OPEN) {
      try {
        clientWs.send(JSON.stringify({ type: 'error', message: 'Voice connection lost. Please try again.' }));
        clientWs.close();
      } catch {}
    }
  });
});

// ---------------------------------------------------------------------------
// Required environment variables
// ---------------------------------------------------------------------------
const REQUIRED_ENV_VARS = [
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'CLERK_SECRET_KEY',
  'DATABASE_URL',
  'DEEPGRAM_API_KEY',
  // SENTRY_DSN is optional — Sentry init is already guarded by if (process.env.SENTRY_DSN)
  // FUNGIES_WEBHOOK_SECRET / FUNGIES_STORE_URL are guarded inline at point of use
  // (routes/fungiesWebhooks.js, server.js), same pattern as LEMON_SQUEEZY_WEBHOOK_SECRET
];

const missingVars = REQUIRED_ENV_VARS.filter((v) => !process.env[v]);
if (missingVars.length > 0) {
  const msg = `Missing required environment variables: ${missingVars.join(', ')}`;
  if (process.env.NODE_ENV === 'production') {
    logger.error(`[startup] FATAL — ${msg}`);
    process.exit(1);
  } else {
    logger.warn(`[startup] WARNING — ${msg}`);
  }
}

const OPTIONAL_ENV_VARS = ['ADMIN_CLERK_USER_ID'];
const missingOptional = OPTIONAL_ENV_VARS.filter((v) => !process.env[v]);
if (missingOptional.length > 0) {
  logger.warn(`[startup] optional env vars not set (some features may be disabled): ${missingOptional.join(', ')}`);
}

// ---------------------------------------------------------------------------
// Start — skipped in test mode (tests call init() directly via beforeAll)
// ---------------------------------------------------------------------------
if (process.env.NODE_ENV !== 'test') {
  init()
    .then(() => {
      server.listen(PORT, () => {
        logger.info(`Verova backend running on http://localhost:${PORT}`);
      });

      // Run cleanup daily — only in PM2 instance 0 (or when not clustered) to avoid duplicate runs
      if (!process.env.NODE_APP_INSTANCE || process.env.NODE_APP_INSTANCE === '0') {
        const ONE_DAY = 24 * 60 * 60 * 1000;
        setInterval(() => cleanOldData().catch(console.error), ONE_DAY);
      }
    })
    .catch(err => {
      logger.error('Failed to initialize database', { message: err.message, stack: err.stack });
      process.exit(1);
    });
}

// ---------------------------------------------------------------------------
// Graceful shutdown — PM2 sends SIGTERM before reloading a worker.
// Stop accepting new connections, wait for in-flight requests to finish,
// then close the DB pool so the process exits cleanly.
// ---------------------------------------------------------------------------
process.on('SIGTERM', () => {
  logger.info('[shutdown] SIGTERM received — draining connections');
  server.close(async () => {
    try { await pool.end(); } catch {}
    logger.info('[shutdown] clean exit');
    process.exit(0);
  });
  // Force-exit after 15s if requests are still hanging
  setTimeout(() => process.exit(1), 15_000).unref();
});

module.exports = app;

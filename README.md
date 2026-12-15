# Verova

**An AI writing partner that interviews you first, then writes college essays, cover letters and resumes in *your* voice — not ChatGPT's.**

🔗 **Live:** [verova.co](https://verova.co) · **App:** [app.verova.co](https://app.verova.co)

![Verova landing page](docs/screenshots/verova-landing.jpg)

Most AI writing tools produce the same polished, generic voice. Verova does the opposite: it asks you questions (typed or spoken), builds a profile of how you actually talk, writes from your own stories, and then shows you which lines trace back to you and which ones read as filler. It also exports **proof of authorship** so a student can show their work is theirs.

It's a real product with paying users: auth, subscriptions, webhooks, rate limiting, monitoring, migrations, tests and daily backups.

---

## Features

- **Interview-first writing.** A short conversation (text or live voice) collects your stories before anything gets written.
- **Voice profile.** Verova extracts how you write and talk, and every draft is generated against it.
- **"Sounds like you" check.** Each line of a draft is matched against your own answers; generic lines come back with one concrete question to replace them.
- **Streaming documents.** Drafts stream token-by-token into a rich-text editor (TipTap), with version history and in-place rewrites.
- **Exports.** PDF, DOCX and Google Drive.
- **Subscriptions.** Free tier (3 projects) and Pro, billed through a hosted checkout with signed webhooks.
- **Admin dashboard.** Usage and per-model cost tracking.

## Tech stack

| Layer | Tech |
|---|---|
| Frontend | React, Vite, Zustand, TipTap, Tailwind, React Router |
| Backend | Node.js, Express, WebSockets (`ws`), Server-Sent Events |
| Data | PostgreSQL (Supabase) with row-level security, Redis |
| Auth | Clerk (JWT verified on every request) |
| AI | Claude API — a fast model for the interview, a stronger model for writing |
| Payments | Hosted checkout + HMAC-verified webhooks |
| Ops | Railway, PM2, Sentry, Winston, GitHub Actions |
| Tests | Jest + Supertest (integration tests against a real test database) |

## Architecture

```mermaid
flowchart LR
    U[Student browser<br/>React + Zustand] -->|HTTPS + Clerk JWT| API[Express API<br/>PM2 workers]
    U <-->|SSE stream| API
    U <-->|WebSocket: live voice| API
    API --> RL[Rate limiter<br/>Redis]
    API --> PG[(Postgres<br/>RLS on every table)]
    API --> C[Claude API<br/>chat model + writer model]
    API --> TTS[Speech-to-text / TTS]
    API --> W[Worker thread<br/>PDF parsing]
    PAY[Payment provider] -->|signed webhook| API
    API --> S[Sentry]
    GH[GitHub Actions<br/>nightly] -->|encrypted pg_dump| BK[(Backups)]
```

**Request flow for one chat turn**

1. The frontend sends the message with a Clerk JWT. The backend verifies the token and resolves the Clerk ID to a local user row (cached 60 s, and cleared by the payment webhook when a plan changes).
2. Rate limits are checked in Redis so they hold across every PM2 worker.
3. The interview model streams its reply back over SSE. The `done` event fires the moment the last token arrives; usage logging, saving the message and generating suggestion chips continue *behind* it, so the user never waits on database writes.
4. When the interview has enough material, the writer model streams the document into the editor. Markers in the stream switch the UI between "chat" and "document" mode.

**Backend layout**

```
backend/
├── server.js            Express app, Helmet, CORS, Sentry, WebSocket server
├── routes/              chat, document, projects, profile, voice, user, admin, webhooks
├── middleware/          userSync (Clerk → user row), rateLimiter, validate (zod), adminOnly
├── prompts/             interviewer, generator, voiceCheck
├── migrations/          11 numbered SQL migrations + an advisory-locked runner
├── workers/             PDF parsing off the main thread
├── config/              models.js (every model + price in one place), limits.js
└── tests/               Jest + Supertest integration suites
```

## Hardest problems I solved

### 1. Turning "the backend feels slow" into four separate bugs
Chat turns took seconds longer than the model itself. Profiling showed four compounding causes:

- **PM2 sized from the wrong CPU count.** `instances: 'max'` reads the *host's* cores, not the container's, so we ran far more forks than we were paying for. Each one had its own DB pool and cache, so costs multiplied and cache hit rates dropped. Fix: pin the worker count.
- **A boot crash loop from racing migrations.** Every worker ran migrations on startup with no lock, so the losers crashed and PM2 restarted them forever. From outside, it looked like the backend was hanging. Fix: run migrations behind a **transaction-scoped Postgres advisory lock**, which still works behind a connection pooler.
- **Three DB round trips plus a Clerk API call on every request** just to find the user. Fix: a short-lived cache keyed by Clerk ID, cleared by the payment webhook when a plan changes.
- **The client waited on work it didn't need.** `done` was only sent after two DB writes and a second Claude call. Fix: send `done` right after the last token, and stream the suggestion chips as their own event later.

### 2. Race conditions on the free tier
Two quick "new project" clicks could both pass the "under 3 projects?" check and both insert, which bypassed the paywall. I replaced check-then-insert with one atomic `INSERT … SELECT … WHERE (count) < limit`. Share links had the same bug (two concurrent requests made two different tokens). An `UPDATE … SET token = COALESCE(token, $new)` now always returns the same one.

### 3. Payment webhooks you can trust
Webhooks are verified with HMAC on the **raw** request body, so they're mounted *before* `express.json()`. Providers retry, so every event ID goes into a `webhook_events` table with a unique constraint. Duplicates are ignored instead of double-upgrading an account.

### 4. Stream markers split across chunks
The backend tells the frontend "the document starts here" with a marker inside the token stream. Sometimes the marker arrived split across two chunks and showed up as raw text in the chat. A small pending buffer holds back any tail that could be the start of a marker until the next chunk arrives.

## Running locally

```bash
# backend
cd backend
cp .env.example .env      # fill in DATABASE_URL, CLERK_SECRET_KEY, ANTHROPIC_API_KEY, REDIS_URL
npm install
npm run dev               # runs migrations, starts on :3001

# frontend
cd frontend
cp .env.example .env      # VITE_CLERK_PUBLISHABLE_KEY, VITE_API_URL
npm install
npm run dev               # http://localhost:5173
```

## Development workflow

- **Tests:** `cd backend && npm test`. Integration suites cover auth, projects (including the race conditions), webhooks, upgrades and style overrides against a real Postgres test database. They run serially so suites can't clobber each other's data.
- **Migrations:** add `backend/migrations/NNN_name.sql`; the runner applies new ones on boot under an advisory lock.
- **Backups:** a GitHub Actions job runs `pg_dump` nightly and **encrypts the dump** before storing it.
- **Monitoring:** Sentry on both frontend and backend; structured JSON logs through Winston.

---

Built by [Zach Cariño](https://github.com/zachcarino03).

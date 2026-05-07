-- Initial schema: core tables and indexes

CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  clerk_user_id  TEXT NOT NULL UNIQUE,
  email          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title            TEXT NOT NULL DEFAULT 'Untitled',
  document_type    TEXT NOT NULL DEFAULT 'essay',
  document_content TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'in_progress'
                     CHECK(status IN ('in_progress', 'completed')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversations (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id              SERIAL PRIMARY KEY,
  conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id      INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
  content         TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profile (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, key)
);

CREATE TABLE IF NOT EXISTS usage_logs (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  event      TEXT NOT NULL,
  metadata   JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_clerk         ON users(clerk_user_id);
CREATE INDEX IF NOT EXISTS idx_projects_user       ON projects(user_id, updated_at);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_conv_user_proj ON conversations(user_id, COALESCE(project_id, -1));
CREATE INDEX IF NOT EXISTS idx_conversations_user  ON conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_conv       ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_user       ON messages(user_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_proj       ON messages(project_id, id);
CREATE INDEX IF NOT EXISTS idx_profile_user        ON profile(user_id, key);
CREATE INDEX IF NOT EXISTS idx_usage_logs_user     ON usage_logs(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_usage_logs_event    ON usage_logs(event, created_at);

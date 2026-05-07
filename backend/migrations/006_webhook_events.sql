-- Webhook idempotency: prevents duplicate processing on LemonSqueezy retries
CREATE TABLE IF NOT EXISTS webhook_events (
  id         SERIAL PRIMARY KEY,
  lemon_id   TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

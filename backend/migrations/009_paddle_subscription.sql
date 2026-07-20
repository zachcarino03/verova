-- Paddle subscription fields, mirroring the existing ls_* columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS paddle_subscription_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS paddle_customer_id TEXT;

-- Webhook idempotency for Paddle notifications, alongside the existing lemon_id column.
-- lemon_id was NOT NULL (single-processor assumption from migration 006) — relax it
-- since a given row now has exactly one of lemon_id/paddle_id set, not both.
ALTER TABLE webhook_events ALTER COLUMN lemon_id DROP NOT NULL;
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS paddle_id TEXT UNIQUE;

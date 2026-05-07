-- LemonSqueezy subscription fields
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE users ADD COLUMN IF NOT EXISTS ls_subscription_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ls_customer_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS current_period_ends_at TIMESTAMPTZ;

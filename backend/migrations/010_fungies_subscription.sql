-- Fungies.io subscription fields, replacing the never-launched FastSpring
-- integration (rejected — FastSpring declined to process this product
-- category, same as Paddle before it). The unused paddle_* columns from
-- migration 009 are left in place rather than dropped (no live Paddle
-- customers ever existed, but dropping columns is an unnecessary risk).
ALTER TABLE users ADD COLUMN IF NOT EXISTS fungies_user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS fungies_subscription_id TEXT;

-- Webhook idempotency for Fungies notifications, alongside lemon_id/paddle_id.
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS fungies_id TEXT UNIQUE;

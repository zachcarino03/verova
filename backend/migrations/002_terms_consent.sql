-- GDPR/ToS compliance: when the user accepted terms
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;

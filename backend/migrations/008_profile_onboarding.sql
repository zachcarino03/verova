ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_onboarding_done BOOLEAN NOT NULL DEFAULT FALSE;

-- Mark existing users who already have profile data as done
-- so they don't see the onboarding sequence again after this migration
UPDATE users u
SET profile_onboarding_done = TRUE
WHERE EXISTS (
  SELECT 1 FROM profile p WHERE p.user_id = u.id
);

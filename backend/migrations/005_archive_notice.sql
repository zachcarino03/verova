-- Flag set when subscription cancels and old projects are archived
ALTER TABLE users ADD COLUMN IF NOT EXISTS show_archive_notice BOOLEAN NOT NULL DEFAULT FALSE;

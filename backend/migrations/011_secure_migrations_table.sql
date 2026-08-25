-- _migrations is created directly by migrations/runner.js (not a numbered
-- migration itself), so it was missed by 007_enable_rls.sql. Same reasoning
-- applies: the backend connects with the service role key, which bypasses
-- RLS, so no policies are needed — this just blocks direct anon/authenticated
-- access via the Supabase REST API.
ALTER TABLE _migrations ENABLE ROW LEVEL SECURITY;

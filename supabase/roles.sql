-- Start every local database with the same automatic table grants the PMDF project has.
--
-- Read from PMDF on 2026-12-23: a table `postgres` creates in `public` gives anon, authenticated and
-- service_role TRUNCATE, REFERENCES, TRIGGER and MAINTAIN, and nothing else. The CLI runs this file after the
-- platform's own setup and before the migrations, on every `supabase start` and `supabase db reset`, so CI's
-- database meets the migrations the way production does.
--
-- The baseline takes these defaults away before it creates a table. CI and a guard test both check that none is
-- left, so a baseline that lost that line would fail here and not only on PMDF. Production never runs this file.
--
-- `postgres` only: the migrations create every table as `postgres`, and this file has no right to change
-- `supabase_admin`'s defaults.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES TO anon, authenticated, service_role;

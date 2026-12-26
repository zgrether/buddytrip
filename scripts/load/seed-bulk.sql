-- The load test's volume (P1-28, section 13 of docs/specs/CREWS_FOUNDATION.md). About 30 seconds.
--
--   docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/seed-bulk.sql
--
-- For the local stack or a throwaway copy, never a database anyone uses: it refuses one that holds a login other
-- than ours and the test suite's (@load.test, @buddytrip.app). Safe to run twice.
--
--   200 logins, load-001@load.test to load-200@load.test, one password.
--   "Load 5,000": 100 people and 5,000 finished stroke-play games of 16 players, 18 holes each: 1.44 million scores.
--   "Load 408":   100 people and 408 games.
--   "Load Cup":   200 people in one open competition, with 9 live games of 16.
--   36 other crews of 408 games, with nobody in them, so that no crew is most of the table: 20,105 games in all.
-- The same 16 people play every finished game, so their Home is the longest anyone's can be here.
--
-- Triggers are off while it writes (they would send a live message a game), so it fills Home itself. The ids are
-- fixed: the other scripts use them.

\set ON_ERROR_STOP 1
SET statement_timeout = 0;
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE email !~ '@(load\.test|buddytrip\.app)$') THEN
    RAISE EXCEPTION 'REFUSING: this database has logins that are not test logins';
  END IF;
END $$;
SET LOCAL session_replication_role = replica;

-- ids: 10ad and what it is, then its number.
CREATE FUNCTION pg_temp.lid(kind integer, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT ('10ad' || lpad(kind::text, 4, '0') || '-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
                        raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
SELECT pg_temp.lid(1, n), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'load-' || lpad(n::text, 3, '0') || '@load.test', h.hash, now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
  FROM generate_series(1, 200) n, (SELECT extensions.crypt('PmdfLoad2026!', extensions.gen_salt('bf', 6)) AS hash) h
ON CONFLICT DO NOTHING;
INSERT INTO accounts (id, display_name) SELECT pg_temp.lid(1, n), 'Load ' || n FROM generate_series(1, 200) n ON CONFLICT DO NOTHING;
INSERT INTO account_settings (account_id) SELECT pg_temp.lid(1, n) FROM generate_series(1, 200) n ON CONFLICT DO NOTHING;

INSERT INTO crews (id, name) VALUES (pg_temp.lid(2, 5000), 'Load 5,000'), (pg_temp.lid(2, 408), 'Load 408'), (pg_temp.lid(2, 200), 'Load Cup') ON CONFLICT DO NOTHING;
-- A person's number is their login's, plus 1,000 a crew.
INSERT INTO people (id, crew_id, account_id, name, state, role)
SELECT pg_temp.lid(3, c.base + n), pg_temp.lid(2, c.crew), pg_temp.lid(1, n), 'Player ' || n, 'member', CASE WHEN n = c.first THEN 'admin' ELSE 'member' END
  FROM (VALUES (5000, 1000, 1, 100), (408, 2000, 101, 200), (200, 3000, 1, 200)) c (crew, base, first, last), generate_series(c.first, c.last) n
ON CONFLICT DO NOTHING;

INSERT INTO games (id, crew_id, game_type_id, name, status, scoring_enabled, created_by, created_at, started_at, finished_at)
SELECT pg_temp.lid(4, c.base + n), pg_temp.lid(2, c.crew), 'gtt_stroke_play', 'Game ' || n, 'complete', true, pg_temp.lid(3, c.organizer),
       t.at, t.at, t.at + interval '4 hours'
  FROM (VALUES (5000, 10000, 5000, 1002), (408, 20000, 408, 2102)) c (crew, base, games, organizer), generate_series(1, c.games) n,
       LATERAL (SELECT now() - n * interval '7 hours' AS at) t
ON CONFLICT DO NOTHING;
INSERT INTO crews (id, name) SELECT pg_temp.lid(2, 100000 + c), 'Other ' || c FROM generate_series(1, 36) c ON CONFLICT DO NOTHING;
INSERT INTO games (id, crew_id, game_type_id, name, status, scoring_enabled, created_at, started_at, finished_at)
SELECT pg_temp.lid(4, 100000 + c * 1000 + n), pg_temp.lid(2, 100000 + c), 'gtt_stroke_play', 'Game ' || n, 'complete', true, t.at, t.at, t.at + interval '4 hours'
  FROM generate_series(1, 36) c, generate_series(1, 408) n, LATERAL (SELECT now() - n * interval '7 hours' AS at) t
ON CONFLICT DO NOTHING;
INSERT INTO competitions (id, crew_id, name, kind, status, opened_at, starts_on, ends_on, entry_policy, created_by)
VALUES (pg_temp.lid(5, 1), pg_temp.lid(2, 200), 'Load Cup', 'cup', 'active', now(), current_date, current_date + 2, 'open', pg_temp.lid(3, 3001)) ON CONFLICT DO NOTHING;
INSERT INTO competition_stages (id, competition_id, kind) VALUES (pg_temp.lid(6, 1), pg_temp.lid(5, 1), 'head_to_head') ON CONFLICT (id) DO NOTHING;
INSERT INTO competition_organizers (competition_id, person_id) VALUES (pg_temp.lid(5, 1), pg_temp.lid(3, 3001)) ON CONFLICT DO NOTHING;
INSERT INTO competition_people (competition_id, person_id, crew_id)
SELECT pg_temp.lid(5, 1), pg_temp.lid(3, 3000 + n), pg_temp.lid(2, 200) FROM generate_series(1, 200) n ON CONFLICT DO NOTHING;
INSERT INTO games (id, crew_id, competition_id, stage_id, game_type_id, name, status, scoring_enabled, created_by, started_at)
SELECT pg_temp.lid(4, 30000 + n), pg_temp.lid(2, 200), pg_temp.lid(5, 1), pg_temp.lid(6, 1), 'gtt_stroke_play', 'Live ' || n, 'active', true, pg_temp.lid(3, 3001), now()
  FROM generate_series(1, 9) n ON CONFLICT DO NOTHING;
INSERT INTO game_organizers (game_id, person_id) SELECT id, created_by FROM games WHERE created_by IS NOT NULL AND id >= pg_temp.lid(4, 0) AND id < pg_temp.lid(5, 0) ON CONFLICT DO NOTHING;

-- Seats: players 1 to 16 of each crew in its finished games; the cup's games take the next 16 each.
INSERT INTO game_players (id, game_id, person_id, seat)
SELECT pg_temp.lid(7, c.base * 100 + n * 16 + s), pg_temp.lid(4, c.base + n), pg_temp.lid(3, c.person + CASE WHEN c.cup THEN (n - 1) * 16 ELSE 0 END + s), s
  FROM (VALUES (10000, 5000, 1000, false), (20000, 408, 2100, false), (30000, 9, 3000, true)) c (base, games, person, cup),
       generate_series(1, c.games) n, generate_series(1, 16) s
ON CONFLICT DO NOTHING;
INSERT INTO score_entries (game_id, player_id, unit_label, value)
SELECT gp.game_id, gp.id, h::text, 3 + (gp.seat + h) % 4 FROM game_players gp, generate_series(1, 18) h
 WHERE gp.game_id >= pg_temp.lid(4, 10000) AND gp.game_id < pg_temp.lid(4, 30000)
ON CONFLICT DO NOTHING;

SELECT private.home_refresh(ARRAY(SELECT game_id FROM game_players WHERE game_id >= pg_temp.lid(4, 0) AND game_id < pg_temp.lid(5, 0) AND seat = 1), ARRAY[pg_temp.lid(5, 1)], NULL);
COMMIT;
VACUUM ANALYZE;
SELECT (SELECT count(*) FROM games) AS games, (SELECT count(*) FROM score_entries) AS scores, (SELECT count(*) FROM home_items) AS home_rows,
       pg_size_pretty(pg_database_size(current_database())) AS size;

-- Section 13's database numbers (P1-28), on the volume seed-bulk.sql makes. About 10 seconds; leaves nothing behind.
--
--   docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/db.sql
--
-- Each statement runs as a member, through the access rules, and again as the owner, whom no policy stops. The
-- triggers run both times. Every write is undone before the next. Times are the median and the slowest of the
-- repeats after a first one that isn't counted. `scans` is how many times it read all of `games`.

\set ON_ERROR_STOP 1
\pset null '-'
BEGIN;
CREATE TEMP TABLE result (n serial, what text, who text, ms numeric, slowest numeric, scans bigint, messages bigint) ON COMMIT DROP;

CREATE FUNCTION pg_temp.time_it(p_what text, p_login integer, p_sql text, p_times integer DEFAULT 25) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  as_member boolean; t0 timestamptz; ms numeric[]; took numeric; scans bigint; sent bigint;
  c_scans CONSTANT text := 'SELECT COALESCE((SELECT seq_scan FROM pg_stat_xact_user_tables WHERE relid = ''public.games''::regclass), 0)';
  before bigint; msgs bigint;
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub',
    '10ad0001-0000-4000-8000-' || lpad(p_login::text, 12, '0'))::text, true);
  FOREACH as_member IN ARRAY ARRAY[true, false] LOOP
    ms := '{}';
    EXECUTE c_scans INTO before;
    FOR i IN 0 .. p_times LOOP
      SELECT count(*) INTO msgs FROM realtime.messages WHERE inserted_at >= now();
      BEGIN
        IF as_member THEN SET LOCAL ROLE authenticated; END IF;
        t0 := clock_timestamp();
        EXECUTE p_sql;
        took := extract(epoch FROM clock_timestamp() - t0) * 1000;
        RESET ROLE;
        SELECT count(*) - msgs INTO sent FROM realtime.messages WHERE inserted_at >= now();
        RAISE EXCEPTION USING ERRCODE = 'UNDO1';
      EXCEPTION WHEN SQLSTATE 'UNDO1' THEN NULL;
      END;
      IF i > 0 THEN ms := ms || took; END IF;
    END LOOP;
    EXECUTE c_scans INTO scans;
    INSERT INTO result (what, who, ms, slowest, scans, messages)
    SELECT p_what, CASE WHEN as_member THEN 'member' ELSE 'no rules' END, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY x)::numeric, 2), round(max(x), 2), scans - before, sent
      FROM unnest(ms) x;
  END LOOP;
END; $$;

-- One finished game of the 5,000 is open for corrections, or nobody could write to it. load-002 organizes it.
UPDATE games SET corrections_open = true WHERE id = '10ad0004-0000-4000-8000-000000010001';
\o /dev/null
SELECT pg_temp.time_it('who I am: the membership lookup', 3, 'SELECT count(*) FROM private.my_person_ids()');
SELECT pg_temp.time_it('every game I can see, 5,000-game crew', 50, 'SELECT count(*) FROM private.visible_game_ids()');
SELECT pg_temp.time_it('every game I can see, 408-game crew', 150, 'SELECT count(*) FROM private.visible_game_ids()');
SELECT pg_temp.time_it('one game''s 288 scores, 5,000-game crew', 3, $q$SELECT * FROM score_entries WHERE game_id = '10ad0004-0000-4000-8000-000000010001'$q$);
SELECT pg_temp.time_it('one game''s 288 scores, 408-game crew', 150, $q$SELECT * FROM score_entries WHERE game_id = '10ad0004-0000-4000-8000-000000020001'$q$);
SELECT pg_temp.time_it('11 games'' 3,168 scores, 408-game crew', 150, $q$SELECT * FROM score_entries WHERE game_id >= '10ad0004-0000-4000-8000-000000020001' AND game_id <= '10ad0004-0000-4000-8000-000000020011'$q$);
SELECT pg_temp.time_it('one page of 30 games, 5,000-game crew', 3, $q$SELECT * FROM games WHERE crew_id = '10ad0002-0000-4000-8000-000000005000' AND trip_id IS NULL AND competition_id IS NULL AND status = 'complete' ORDER BY created_at DESC, id LIMIT 31$q$);
SELECT pg_temp.time_it('one page of 30 games, 408-game crew', 150, $q$SELECT * FROM games WHERE crew_id = '10ad0002-0000-4000-8000-000000000408' AND trip_id IS NULL AND competition_id IS NULL AND status = 'complete' ORDER BY created_at DESC, id LIMIT 31$q$);
SELECT pg_temp.time_it('an organizer deletes 288 scores', 2, $q$DELETE FROM score_entries WHERE game_id = '10ad0004-0000-4000-8000-000000010001'$q$);
SELECT pg_temp.time_it('a player changes their own 18', 3, $q$UPDATE score_entries SET value = value + 1 WHERE game_id = '10ad0004-0000-4000-8000-000000010001' AND player_id = '10ad0007-0000-4000-8000-000001000019'$q$);
SELECT pg_temp.time_it('an organizer changes 16 players', 2, $q$UPDATE game_players SET seat = seat + 100 WHERE game_id = '10ad0004-0000-4000-8000-000000010001'$q$);
SELECT pg_temp.time_it('one score in a live cup game', 40, $q$INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ('10ad0004-0000-4000-8000-000000030002', '10ad0007-0000-4000-8000-000003000033', '19', 4)$q$);
SELECT pg_temp.time_it('a 200-person competition ends', 1, $q$UPDATE competitions SET status = 'completed' WHERE id = '10ad0005-0000-4000-8000-000000000001'$q$);
ALTER TABLE competitions DISABLE TRIGGER home;
SELECT pg_temp.time_it('the same, with Home not told', 1, $q$UPDATE competitions SET status = 'completed' WHERE id = '10ad0005-0000-4000-8000-000000000001'$q$);
\o
SELECT what, max(ms) FILTER (WHERE who = 'member') AS member_ms, max(slowest) FILTER (WHERE who = 'member') AS slowest,
       max(ms) FILTER (WHERE who = 'no rules') AS no_rules_ms,
       max(scans) FILTER (WHERE who = 'member') AS scans, max(messages) FILTER (WHERE who = 'member') AS messages
  FROM result GROUP BY what ORDER BY min(n);
ROLLBACK;

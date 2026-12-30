-- How long deleting a crew for good takes (P3-06), on the volume seed-bulk.sql makes. Undoes what it does.
--
--   docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/delete-crew.sql
--
-- `delete_crew_now` as the crew's admin, whose call stops at 8 seconds, and `purge_crew` as the worker. No limit here,
-- so a slow one is timed and not cut off. What waits for the commit is counted too. `messages` is what the
-- database sends; Supabase takes 2,500 a second. Connect to Realtime once first, or it sends nothing.

\set ON_ERROR_STOP 1
SET statement_timeout = 0;
\set QUIET 1
\pset tuples_only on
\pset format unaligned

CREATE FUNCTION pg_temp.time_it(p_what text, p_crew text, p_login text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_crew uuid := ('10ad0002-0000-4000-8000-' || lpad(p_crew, 12, '0'))::uuid; t0 timestamptz; ms numeric; sent bigint; games bigint; answer text;
BEGIN
  SELECT count(*) INTO games FROM public.games WHERE crew_id = v_crew;
  -- An UPDATE can't backdate it: the time is the database's.
  SET LOCAL session_replication_role = replica;
  UPDATE public.crews SET deleted_at = now() - interval '31 days' WHERE id = v_crew;
  SET LOCAL session_replication_role = origin;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', CASE WHEN p_login IS NULL THEN 'service_role' ELSE 'authenticated' END,
    'sub', '10ad0001-0000-4000-8000-' || lpad(p_login, 12, '0'))::text, true);
  IF p_login IS NULL THEN SET LOCAL ROLE service_role; ELSE SET LOCAL ROLE authenticated; END IF;
  t0 := clock_timestamp();
  IF p_login IS NULL THEN PERFORM public.purge_crew(v_crew); ELSE PERFORM public.delete_crew_now(v_crew); END IF;
  SET CONSTRAINTS ALL IMMEDIATE;
  ms := extract(epoch FROM clock_timestamp() - t0) * 1000;
  RESET ROLE;
  SELECT count(*) INTO sent FROM realtime.messages WHERE inserted_at >= now();
  SELECT CASE WHEN count(*) = 0 THEN '' ELSE '  STILL THERE' END INTO answer FROM public.crews WHERE id = v_crew;
  RETURN format('%s, %s games: %s s, %s messages%s', p_what, games, round(ms / 1000, 2), sent, answer);
END; $$;

BEGIN; SELECT pg_temp.time_it('delete_crew_now', '408', '101'); ROLLBACK;
BEGIN; SELECT pg_temp.time_it('purge_crew     ', '408', NULL); ROLLBACK;
BEGIN; SELECT pg_temp.time_it('delete_crew_now', '5000', '1'); ROLLBACK;
BEGIN; SELECT pg_temp.time_it('purge_crew     ', '5000', NULL); ROLLBACK;

-- How long deleting a crew for good takes (P3-06), on the volume seed-bulk.sql makes. Undoes what it does.
--
--   docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/delete-crew.sql
--
-- `delete_crew_now` as the crew's admin, then `purge_crew` as the worker, called until the crew is gone. Any call
-- on Supabase stops at 8 seconds, so the slowest one is what matters. What waits for the commit is counted too.
-- `messages` is what the database sends: at the delete and Delete everything now, then during the purge. Connect to
-- Realtime once first, or it sends nothing.

\set ON_ERROR_STOP 1
SET statement_timeout = 0;
\set QUIET 1
\pset tuples_only on
\pset format unaligned

CREATE FUNCTION pg_temp.time_it(p_crew text, p_login text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_crew uuid := ('10ad0002-0000-4000-8000-' || lpad(p_crew, 12, '0'))::uuid; t0 timestamptz; ms numeric;
  tap numeric; slowest numeric := 0; total numeric := 0; calls integer := 0; games bigint; told bigint; sent bigint;
BEGIN
  SELECT count(*) INTO games FROM public.games WHERE crew_id = v_crew;
  UPDATE public.crews SET deleted_at = now() WHERE id = v_crew;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', '10ad0001-0000-4000-8000-' || lpad(p_login, 12, '0'))::text, true);
  SET LOCAL ROLE authenticated;
  t0 := clock_timestamp();
  PERFORM public.delete_crew_now(v_crew);
  tap := extract(epoch FROM clock_timestamp() - t0) * 1000;
  RESET ROLE;
  SELECT count(*) INTO told FROM realtime.messages WHERE inserted_at >= now();
  SET LOCAL ROLE service_role;
  LOOP
    t0 := clock_timestamp();
    EXIT WHEN NOT public.purge_crew(v_crew);
    SET CONSTRAINTS ALL IMMEDIATE;
    ms := extract(epoch FROM clock_timestamp() - t0) * 1000;
    SET CONSTRAINTS ALL DEFERRED;
    calls := calls + 1; total := total + ms; slowest := GREATEST(slowest, ms);
  END LOOP;
  RESET ROLE;
  SELECT count(*) INTO sent FROM realtime.messages WHERE inserted_at >= now();
  RETURN format('%s games: delete_crew_now %s ms; purge_crew %s calls, slowest %s s, %s s in all; %s messages before the purge, %s during it', games, round(tap), calls, round(slowest / 1000, 2), round(total / 1000, 2), told, sent - told);
END; $$;

BEGIN; SELECT pg_temp.time_it('408', '101'); ROLLBACK;
BEGIN; SELECT pg_temp.time_it('5000', '1'); ROLLBACK;

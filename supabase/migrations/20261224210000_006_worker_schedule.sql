-- The worker's schedule (P1-21): pg_cron looks once a minute, and pg_net calls the app only when something is due.
-- While nothing is, the app gets no calls.
--
-- Where to call and with what are secrets, kept in Supabase's Vault and never here: `worker_url`, `worker_secret`,
-- and `worker_bypass` while the site is behind Vercel's sign-in. Until the first two are there it does nothing,
-- which is how every local and test database stays.

-- An event waiting on another with its key is not due: the worker that holds that one takes it next. A claim left
-- for five minutes is.
CREATE OR REPLACE FUNCTION private.call_worker() RETURNS bigint
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_url text; v_secret text; v_bypass text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.events e
     WHERE (e.status = 'queued' AND e.run_after <= now()
            AND NOT EXISTS (SELECT 1 FROM public.events c WHERE c.status = 'claimed'
                               AND c.kind = e.kind AND c.dedupe_key = e.dedupe_key))
        OR (e.status = 'claimed' AND e.claimed_at < now() - interval '5 minutes')) THEN RETURN NULL; END IF;
  SELECT max(s.decrypted_secret) FILTER (WHERE s.name = 'worker_url'),
         max(s.decrypted_secret) FILTER (WHERE s.name = 'worker_secret'),
         max(s.decrypted_secret) FILTER (WHERE s.name = 'worker_bypass')
    INTO v_url, v_secret, v_bypass FROM vault.decrypted_secrets s;
  IF v_url IS NULL OR v_secret IS NULL THEN RETURN NULL; END IF;
  RETURN net.http_post(
    url := v_url, body := '{}'::jsonb,
    headers := jsonb_strip_nulls(jsonb_build_object('Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || v_secret, 'x-vercel-protection-bypass', v_bypass)),
    timeout_milliseconds := 60000);
END; $$;

-- What is done is kept a week. What was given up on stays until someone has looked at it.
CREATE OR REPLACE FUNCTION private.prune_events() RETURNS void
LANGUAGE sql SET search_path = '' AS $$
  DELETE FROM public.events WHERE status = 'done' AND claimed_at < now() - interval '7 days';
$$;

REVOKE ALL ON FUNCTION private.call_worker(), private.prune_events() FROM PUBLIC, anon, authenticated, service_role;

-- pg_cron can only be in the one database it is set up for; the access tests' copies are others.
DO $$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('cron.database_name', true) THEN RETURN; END IF;
  CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
  CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
  PERFORM cron.schedule('worker', '* * * * *', 'SELECT private.call_worker()');
  PERFORM cron.schedule('worker-cleanup', '17 9 * * *',
    $job$SELECT private.prune_events(); DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days'$job$);
END $$;

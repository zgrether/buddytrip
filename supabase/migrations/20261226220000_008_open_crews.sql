-- Open-crew guardrails (P1-13): what a crew of hundreds needs. No screen calls the functions it changes yet.
--
--   1. The admin's list of trips and competitions comes a page at a time, with a count of people. It returned every
--      name on every trip: 4,040 of them for 20 trips of a 200-person crew. The names come when one is opened.
--   2. Two people with one name can be told apart (#1559): which names in a crew are shared.
--   3. Only the sender records an invite as sent (007), so the browser's way of saying so goes.

-- ── The admin's list ───────────────────────────────────────────────────────
-- As in 001: what a Teams owner sees of private channels. The ones without a date first, then the latest, then by id.
-- `p_after_id` and `p_after_on` are the last row of the page before; null id is the first page.
DROP FUNCTION IF EXISTS public.crew_events(uuid);
CREATE OR REPLACE FUNCTION public.crew_events(p_crew_id uuid, p_after_on date DEFAULT NULL, p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (kind text, id uuid, name text, competition_kind text, status text, starts_on date, ends_on date,
               trip_id uuid, organizers text[], people integer, has_results boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF NOT private.is_crew_admin(p_crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  WITH page AS (
    SELECT * FROM (
      SELECT 'trip' AS kind, t.id, t.name, NULL::text AS competition_kind, NULL::text AS status, t.start_date AS starts_on, t.end_date AS ends_on, NULL::uuid AS trip_id
        FROM public.trips t WHERE t.crew_id = p_crew_id
      UNION ALL
      SELECT 'competition', c.id, c.name, c.kind, c.status, c.starts_on, c.ends_on, c.trip_id
        FROM public.competitions c WHERE c.crew_id = p_crew_id) e
     WHERE p_after_id IS NULL
        OR CASE WHEN p_after_on IS NULL THEN e.starts_on IS NOT NULL OR e.id > p_after_id
                ELSE e.starts_on < p_after_on OR (e.starts_on = p_after_on AND e.id > p_after_id) END
     ORDER BY e.starts_on DESC NULLS FIRST, e.id
     LIMIT LEAST(GREATEST(p_limit, 1), 101))
  SELECT e.kind, e.id, e.name, e.competition_kind, e.status, e.starts_on, e.ends_on, e.trip_id,
         CASE e.kind
           WHEN 'trip' THEN ARRAY(SELECT p.name FROM public.trip_organizers o JOIN public.people p ON p.id = o.person_id
                                   WHERE o.trip_id = e.id ORDER BY p.name, p.id)
           ELSE ARRAY(SELECT p.name FROM public.competition_organizers o JOIN public.people p ON p.id = o.person_id
                       WHERE o.competition_id = e.id ORDER BY p.name, p.id) END,
         CASE e.kind
           WHEN 'trip' THEN (SELECT count(*) FROM public.trip_people tp WHERE tp.trip_id = e.id)
           -- on a trip: its names only; the trip's row counts its people
           ELSE (SELECT count(*) FROM public.competition_people cp WHERE cp.competition_id = e.id)
              + (SELECT count(*) FROM public.competition_names cn WHERE cn.competition_id = e.id) END::integer,
         CASE e.kind
           WHEN 'trip' THEN EXISTS (SELECT 1 FROM public.games g WHERE g.trip_id = e.id AND g.started_at IS NOT NULL)
           ELSE EXISTS (SELECT 1 FROM public.games g WHERE g.competition_id = e.id AND g.started_at IS NOT NULL) END
    FROM page e ORDER BY e.starts_on DESC NULLS FIRST, e.id;
END; $$;

-- Who is in one of them, by name and a page at a time. `id` is for the next page alone. One that isn't there is
-- refused like one in somebody else's crew.
CREATE OR REPLACE FUNCTION public.crew_event_people(p_event_id uuid, p_after_name text DEFAULT NULL, p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE v_crew uuid;
BEGIN
  SELECT t.crew_id INTO v_crew FROM public.trips t WHERE t.id = p_event_id;
  IF v_crew IS NULL THEN SELECT c.crew_id INTO v_crew FROM public.competitions c WHERE c.id = p_event_id; END IF;
  IF NOT private.is_crew_admin(v_crew) THEN      -- false for null
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT x.id, x.name FROM (
    SELECT p.id, p.name FROM public.trip_people tp JOIN public.people p ON p.id = tp.person_id WHERE tp.trip_id = p_event_id
    UNION ALL
    SELECT p.id, p.name FROM public.competition_people cp JOIN public.people p ON p.id = cp.person_id WHERE cp.competition_id = p_event_id
    UNION ALL
    SELECT cn.id, cn.name FROM public.competition_names cn WHERE cn.competition_id = p_event_id) x
   WHERE p_after_id IS NULL OR (x.name, x.id) > (p_after_name, p_after_id)
   ORDER BY x.name, x.id
   LIMIT LEAST(GREATEST(p_limit, 1), 101);
END; $$;

-- ── Two people with one name ───────────────────────────────────────────────
-- Which of these names more than one person in the crew has now, in lower case. It reads as the caller, so it says
-- nothing about a crew to someone who isn't in it.
CREATE OR REPLACE FUNCTION public.shared_names(p_crew_id uuid, p_names text[]) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT lower(btrim(p.name)) FROM public.people p
   WHERE p.crew_id = p_crew_id AND p.state <> 'former'
     AND lower(btrim(p.name)) IN (SELECT lower(btrim(n)) FROM unnest(p_names) n)
   GROUP BY 1 HAVING count(*) > 1;
$$;

-- ── An invite is sent when it is sent ──────────────────────────────────────
-- Reverses part of 002: an admin's browser could record a sending that never happened. The worker does it (007).
DROP FUNCTION IF EXISTS public.invite_sent(uuid, uuid);

REVOKE ALL ON FUNCTION
  public.crew_events(uuid, date, uuid, integer), public.crew_event_people(uuid, text, uuid, integer), public.shared_names(uuid, text[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.crew_events(uuid, date, uuid, integer), public.crew_event_people(uuid, text, uuid, integer), public.shared_names(uuid, text[])
  TO authenticated;

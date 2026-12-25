-- Standings, Home and the event queue (P1-16 to P1-22). What the Phase 0 report of 24 Dec 2026 found. No table
-- loses a column or a row; three unique indexes on home_items become one.
--
--   1. The queue: a change is never lost to a compute that started without it, two computes for one stage never
--      overlap, a late one can't write, and a failed event is put back or given up.
--   2. Everything the standings are worked out from queues a compute, not only scores and points.
--   3. Home is refreshed once per statement and tells only the people whose list changed.
--   4. A deleted crew's things leave Home, and come back with it.

-- ── 1. The queue ───────────────────────────────────────────────────────────
-- An event already waiting stands for this change too, but only if the worker claims it after this change commits.
-- So the change holds the waiting event until then: claim_events skips a held row. The hold is shared, so two people
-- scoring at once don't wait for each other. If the event was claimed first, this change queues its own.
CREATE OR REPLACE FUNCTION private.enqueue(p_kind text, p_payload jsonb, p_dedupe_key text DEFAULT NULL,
                                           p_run_after timestamptz DEFAULT now()) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  LOOP
    INSERT INTO public.events (kind, payload, dedupe_key, run_after)
    VALUES (p_kind, p_payload, p_dedupe_key, p_run_after)
    ON CONFLICT (kind, dedupe_key) WHERE status = 'queued' AND dedupe_key IS NOT NULL DO NOTHING;
    IF FOUND THEN RETURN; END IF;
    PERFORM 1 FROM public.events e
      WHERE e.kind = p_kind AND e.dedupe_key = p_dedupe_key AND e.status = 'queued' FOR KEY SHARE;
    IF FOUND THEN RETURN; END IF;
  END LOOP;
END; $$;

-- As in the baseline, and an event waits while another with its key is being worked on: two computes of one stage
-- never run at once. The worker claims again when it finishes a batch, so the one that waited is next.
CREATE OR REPLACE FUNCTION public.claim_events(p_limit integer DEFAULT 50) RETURNS SETOF public.events
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.events e
     SET status = CASE WHEN e.attempts >= 5 THEN 'dead' ELSE 'claimed' END,
         attempts = e.attempts + 1, claimed_at = now()
   WHERE e.id IN (SELECT x.id FROM public.events x
                   WHERE (x.status = 'queued' AND x.run_after <= now()
                          AND NOT EXISTS (SELECT 1 FROM public.events c WHERE c.status = 'claimed'
                                             AND c.kind = x.kind AND c.dedupe_key = x.dedupe_key))
                      OR (x.status = 'claimed' AND x.claimed_at < now() - interval '5 minutes')
                   ORDER BY x.run_after, x.id LIMIT LEAST(p_limit, 200) FOR UPDATE SKIP LOCKED)
  RETURNING e.*;
$$;

-- The end of one claim, named by its attempt: a worker whose claim was taken over changes nothing and gets null.
-- With an error the event waits and goes again (30 seconds, then 1, 2 and 4 minutes) and after the fifth try is dead.
-- If a newer event with its key is already waiting, that one does the work, and this one is done.
CREATE OR REPLACE FUNCTION public.finish_event(p_event_id bigint, p_attempt integer, p_error text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_status text;
BEGIN
  PERFORM 1 FROM public.events e
    WHERE e.id = p_event_id AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_status := CASE WHEN p_error IS NULL THEN 'done' WHEN p_attempt >= 5 THEN 'dead' ELSE 'queued' END;
  BEGIN
    UPDATE public.events e
       SET status = v_status, last_error = p_error,
           run_after = CASE WHEN v_status = 'queued' THEN now() + interval '30 seconds' * power(2, p_attempt - 1)
                            ELSE e.run_after END
     WHERE e.id = p_event_id;
  EXCEPTION WHEN unique_violation THEN
    v_status := 'done';
    UPDATE public.events e SET status = v_status, last_error = p_error WHERE e.id = p_event_id;
  END;
  RETURN v_status;
END; $$;

-- The worker's write now names the event it is for, and writes only while it still holds that claim. False: it
-- doesn't, or the stage is gone. (Nothing calls the old one yet.)
DROP FUNCTION IF EXISTS public.write_standings(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.write_standings(p_event_id bigint, p_attempt integer, p_rows jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_stage uuid; v_comp uuid;
BEGIN
  SELECT (e.payload ->> 'stageId')::uuid INTO v_stage FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'standings_compute' AND e.status = 'claimed' AND e.attempts = p_attempt
     FOR UPDATE;
  SELECT s.competition_id INTO v_comp FROM public.competition_stages s WHERE s.id = v_stage FOR UPDATE;
  IF v_comp IS NULL THEN RETURN false; END IF;
  DELETE FROM public.competition_standings WHERE stage_id = v_stage;
  INSERT INTO public.competition_standings (stage_id, competition_id, team_id, person_id, competition_name_id,
                                            position, tied, points, projected_points, detail)
  SELECT v_stage, v_comp, r.team_id, r.person_id, r.competition_name_id, r.position, COALESCE(r.tied, false),
         COALESCE(r.points, 0), r.projected_points, COALESCE(r.detail, '{}'::jsonb)
    FROM jsonb_to_recordset(p_rows) AS r (team_id uuid, person_id uuid, competition_name_id uuid, position integer, tied boolean,
                                          points numeric, projected_points numeric, detail jsonb);
  UPDATE public.competition_stages SET standings_computed_at = now() WHERE id = v_stage;
  BEGIN
    PERFORM realtime.send(jsonb_build_object('competitionId', v_comp, 'stageId', v_stage,
                                             'kind', 'standings', 'rows', p_rows),
                          'changed', 'competition:' || v_comp, true);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN true;
END; $$;

-- ── 2. What the standings are worked out from ──────────────────────────────
-- A game: its status, whether it is being corrected, and its setup. setup_version (003) already moves with the
-- game's own setup, its players, their teams and strokes, its groups and its pairings, so it is the one test.
DROP TRIGGER IF EXISTS standings ON public.games;
DROP TRIGGER IF EXISTS standings_upd ON public.games;
CREATE TRIGGER standings AFTER INSERT OR DELETE ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.queue_standings_for_game();
CREATE TRIGGER standings_upd AFTER UPDATE ON public.games
  FOR EACH ROW WHEN ((OLD.status, OLD.corrections_open, OLD.setup_version)
                     IS DISTINCT FROM (NEW.status, NEW.corrections_open, NEW.setup_version))
  EXECUTE FUNCTION private.queue_standings_for_game();

-- A game's rows that its setup_version doesn't follow: a match's result, and pick'em's and the bracket's own tables.
-- (The baseline has the slate's and the bracket's updates, and the slate's deletes.)
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT v.tbl, v.op FROM (VALUES
      ('game_matches', 'UPDATE'),
      ('pickem_games', 'INSERT'), ('pickem_games', 'UPDATE'),
      ('pickem_slate_games', 'INSERT'),
      ('pickem_picks', 'INSERT'), ('pickem_picks', 'UPDATE'), ('pickem_picks', 'DELETE'),
      ('bracket_entrants', 'INSERT'), ('bracket_entrants', 'UPDATE'), ('bracket_entrants', 'DELETE'),
      ('bracket_matches', 'INSERT'), ('bracket_matches', 'DELETE')) AS v (tbl, op)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'standings_' || lower(left(t.op, 3)), t.tbl);
    EXECUTE format('CREATE TRIGGER %I AFTER %s ON public.%I REFERENCING %s TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings()',
                   'standings_' || lower(left(t.op, 3)), t.op, t.tbl, CASE t.op WHEN 'DELETE' THEN 'OLD' ELSE 'NEW' END);
  END LOOP;
END $$;

-- What belongs to the whole competition counts in each of its stages: who is on which team, the teams there are,
-- and the competition's own rules. The argument names the column that holds the competition.
CREATE OR REPLACE FUNCTION private.queue_standings_for_competition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue('standings_compute',
                          jsonb_build_object('stageId', s.id, 'competitionId', s.competition_id), s.id::text)
     FROM (SELECT x.id, x.competition_id FROM public.competition_stages x
            WHERE x.competition_id = ANY (ARRAY(SELECT DISTINCT (to_jsonb(c) ->> TG_ARGV[0])::uuid FROM changed c))
            ORDER BY x.id) s;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS standings_ins ON public.team_members;
DROP TRIGGER IF EXISTS standings_upd ON public.team_members;
DROP TRIGGER IF EXISTS standings_del ON public.team_members;
CREATE TRIGGER standings_ins AFTER INSERT ON public.team_members REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings_for_competition('competition_id');
CREATE TRIGGER standings_upd AFTER UPDATE ON public.team_members REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings_for_competition('competition_id');
CREATE TRIGGER standings_del AFTER DELETE ON public.team_members REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings_for_competition('competition_id');
DROP TRIGGER IF EXISTS standings_ins ON public.teams;
DROP TRIGGER IF EXISTS standings_del ON public.teams;
CREATE TRIGGER standings_ins AFTER INSERT ON public.teams REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings_for_competition('competition_id');
CREATE TRIGGER standings_del AFTER DELETE ON public.teams REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION private.queue_standings_for_competition('competition_id');

CREATE OR REPLACE FUNCTION private.queue_standings_for_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue('standings_compute',
                          jsonb_build_object('stageId', s.id, 'competitionId', s.competition_id), s.id::text)
     FROM (SELECT x.id, x.competition_id FROM public.competition_stages x
            WHERE CASE TG_TABLE_NAME WHEN 'competitions' THEN x.competition_id ELSE x.id END = NEW.id
            ORDER BY x.id) s;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS standings ON public.competitions;
DROP TRIGGER IF EXISTS standings ON public.competition_stages;
CREATE TRIGGER standings AFTER UPDATE OF status, tiebreak_order, defending_team_id ON public.competitions
  FOR EACH ROW EXECUTE FUNCTION private.queue_standings_for_rules();
CREATE TRIGGER standings AFTER UPDATE OF kind, config ON public.competition_stages
  FOR EACH ROW EXECUTE FUNCTION private.queue_standings_for_rules();

-- ── 3. Home ────────────────────────────────────────────────────────────────
-- `thing` is the game, competition or trip the row is for: one key for all three, and the end of the paging order.
ALTER TABLE public.home_items ADD COLUMN IF NOT EXISTS thing uuid NOT NULL
  GENERATED ALWAYS AS (COALESCE(game_id, competition_id, trip_id)) STORED;
CREATE UNIQUE INDEX IF NOT EXISTS home_items_one ON public.home_items (account_id, thing);
DROP INDEX IF EXISTS public.home_items_game;
DROP INDEX IF EXISTS public.home_items_competition;
DROP INDEX IF EXISTS public.home_items_trip;
DROP INDEX IF EXISTS public.home_items_read;
CREATE INDEX home_items_read ON public.home_items (account_id, state, sort_at DESC, thing);
CREATE INDEX IF NOT EXISTS home_items_by_crew ON public.home_items (crew_id) WHERE crew_id IS NOT NULL;

-- Makes the Home rows of these things what they should be, and tells each account whose list changed, once. The
-- things are locked first, so someone joining while the status changes gets the new status.
CREATE OR REPLACE FUNCTION private.home_refresh(p_games uuid[], p_competitions uuid[], p_trips uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_accounts uuid[];
BEGIN
  PERFORM 1 FROM public.games g        WHERE g.id = ANY (p_games)        ORDER BY g.id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.competitions c WHERE c.id = ANY (p_competitions) ORDER BY c.id FOR NO KEY UPDATE;
  PERFORM 1 FROM public.trips t        WHERE t.id = ANY (p_trips)        ORDER BY t.id FOR NO KEY UPDATE;

  WITH want AS (
    -- A game has a row only when it stands alone: in no competition and on no trip (D35 (5)).
    SELECT DISTINCT who.account_id, 'game' AS kind, g.id AS game_id, NULL::uuid AS competition_id, NULL::uuid AS trip_id,
           g.crew_id, g.name AS title, g.status AS state, false AS locked, NULL::date AS starts_on, NULL::date AS ends_on,
           COALESCE(g.finished_at, g.started_at, g.created_at) AS sort_at
      FROM public.games g
      CROSS JOIN LATERAL (
        SELECT g.owner_account_id AS account_id WHERE g.owner_account_id IS NOT NULL
        UNION
        SELECT p.account_id FROM public.game_players gp JOIN public.people p ON p.id = gp.person_id
         WHERE gp.game_id = g.id AND p.state = 'member') who
     WHERE g.id = ANY (p_games) AND g.trip_id IS NULL AND g.competition_id IS NULL AND g.status <> 'canceled'
    UNION ALL
    -- A competition outside a trip: its people. On a trip, the trip's row stands for it.
    SELECT p.account_id, 'competition', NULL, c.id, NULL, c.crew_id, c.name, c.status, c.opened_at IS NULL,
           c.starts_on, c.ends_on, COALESCE(c.starts_on::timestamptz, c.created_at)
      FROM public.competitions c
      JOIN public.competition_people cp ON cp.competition_id = c.id
      JOIN public.people p ON p.id = cp.person_id AND p.state = 'member'
     WHERE c.id = ANY (p_competitions) AND c.trip_id IS NULL AND c.status <> 'canceled'
    UNION ALL
    SELECT p.account_id, 'trip', NULL, NULL, t.id, t.crew_id, t.name,
           COALESCE((SELECT c.status FROM public.competitions c WHERE c.trip_id = t.id), 'trip'), false,
           t.start_date, t.end_date, COALESCE(t.start_date::timestamptz, t.created_at)
      FROM public.trips t
      JOIN public.trip_people tp ON tp.trip_id = t.id AND tp.invited_at IS NOT NULL
      JOIN public.people p ON p.id = tp.person_id AND p.state = 'member'
     WHERE t.id = ANY (p_trips)
  ), live AS (
    SELECT w.* FROM want w
     WHERE NOT EXISTS (SELECT 1 FROM public.crews k WHERE k.id = w.crew_id AND k.deleted_at IS NOT NULL)
  ), gone AS (
    DELETE FROM public.home_items h
     WHERE (h.game_id = ANY (p_games) OR h.competition_id = ANY (p_competitions) OR h.trip_id = ANY (p_trips))
       AND NOT EXISTS (SELECT 1 FROM live l WHERE l.account_id = h.account_id
                          AND COALESCE(l.game_id, l.competition_id, l.trip_id) = h.thing)
    RETURNING h.account_id
  ), put AS (
    INSERT INTO public.home_items AS h (account_id, kind, game_id, competition_id, trip_id, crew_id, title, state,
                                        locked, starts_on, ends_on, sort_at)
    SELECT * FROM live
    ON CONFLICT (account_id, thing) DO UPDATE
       SET crew_id = EXCLUDED.crew_id, title = EXCLUDED.title, state = EXCLUDED.state, locked = EXCLUDED.locked,
           starts_on = EXCLUDED.starts_on, ends_on = EXCLUDED.ends_on, sort_at = EXCLUDED.sort_at
     WHERE (h.crew_id, h.title, h.state, h.locked, h.starts_on, h.ends_on, h.sort_at) IS DISTINCT FROM
           (EXCLUDED.crew_id, EXCLUDED.title, EXCLUDED.state, EXCLUDED.locked, EXCLUDED.starts_on, EXCLUDED.ends_on,
            EXCLUDED.sort_at)
    RETURNING h.account_id)
  SELECT array_agg(x.account_id) INTO v_accounts
    FROM (SELECT g.account_id FROM gone g UNION SELECT p.account_id FROM put p) x;
  PERFORM private.home_notify(v_accounts);
END; $$;

-- As in 004, without its own call to refresh Home: the games trigger below now watches the owner too.
CREATE OR REPLACE FUNCTION private.detach_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid; v_next uuid;
BEGIN
  FOR v_id IN SELECT p.id FROM public.people p WHERE p.account_id = OLD.id ORDER BY p.crew_id LOOP
    PERFORM private.person_leaves(v_id);
  END LOOP;
  -- What is left with this owner goes by cascade.
  FOR v_id IN SELECT g.id FROM public.games g WHERE g.owner_account_id = OLD.id ORDER BY g.id FOR UPDATE LOOP
    v_next := private.next_game_owner(v_id, OLD.id);
    IF v_next IS NOT NULL THEN UPDATE public.games SET owner_account_id = v_next WHERE id = v_id; END IF;
  END LOOP;
  RETURN OLD;
END; $$;

-- A thing itself changed, or a person joined, left or changed login. One row each time.
CREATE OR REPLACE FUNCTION private.home_sync() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'games' THEN PERFORM private.home_refresh(ARRAY[NEW.id], NULL, NULL);
    WHEN 'trips' THEN PERFORM private.home_refresh(NULL, NULL, ARRAY[NEW.id]);
    WHEN 'competitions' THEN        -- and the trip it is on, or has just left
      PERFORM private.home_refresh(NULL, ARRAY[COALESCE(NEW.id, OLD.id)], ARRAY[OLD.trip_id, NEW.trip_id]);
    WHEN 'people' THEN              -- every thing this person is in
      PERFORM private.home_refresh(
        ARRAY(SELECT gp.game_id FROM public.game_players gp WHERE gp.person_id = NEW.id),
        ARRAY(SELECT cp.competition_id FROM public.competition_people cp WHERE cp.person_id = NEW.id),
        ARRAY(SELECT tp.trip_id FROM public.trip_people tp WHERE tp.person_id = NEW.id));
  END CASE;
  RETURN NULL;
END; $$;

-- Who is in a thing changed: once per statement, however many people. The argument names the column.
CREATE OR REPLACE FUNCTION private.home_people_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_ids uuid[] := ARRAY(SELECT DISTINCT (to_jsonb(c) ->> TG_ARGV[0])::uuid FROM changed c);
BEGIN
  IF cardinality(v_ids) = 0 THEN RETURN NULL; END IF;
  PERFORM private.home_refresh(CASE TG_ARGV[0] WHEN 'game_id' THEN v_ids END,
                               CASE TG_ARGV[0] WHEN 'competition_id' THEN v_ids END,
                               CASE TG_ARGV[0] WHEN 'trip_id' THEN v_ids END);
  RETURN NULL;
END; $$;

DROP TRIGGER IF EXISTS home ON public.games;
CREATE TRIGGER home AFTER INSERT OR UPDATE OF status, name, trip_id, competition_id, crew_id, owner_account_id,
                                             started_at, finished_at
  ON public.games FOR EACH ROW EXECUTE FUNCTION private.home_sync();
DROP TRIGGER IF EXISTS home_trip ON public.competitions;
DROP TRIGGER IF EXISTS home ON public.competitions;
CREATE TRIGGER home AFTER INSERT OR DELETE OR UPDATE OF status, name, opened_at, starts_on, ends_on, trip_id
  ON public.competitions FOR EACH ROW EXECUTE FUNCTION private.home_sync();
DROP TRIGGER IF EXISTS home ON public.trips;
CREATE TRIGGER home AFTER INSERT OR UPDATE OF name, start_date, end_date ON public.trips
  FOR EACH ROW EXECUTE FUNCTION private.home_sync();
DROP TRIGGER IF EXISTS home ON public.people;
CREATE TRIGGER home AFTER UPDATE OF account_id, state ON public.people
  FOR EACH ROW EXECUTE FUNCTION private.home_sync();
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES ('game_players', 'game_id'), ('competition_people', 'competition_id'),
                                 ('trip_people', 'trip_id')) AS v (tbl, col)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS home ON public.%I', t.tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS home_ins ON public.%I', t.tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS home_upd ON public.%I', t.tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS home_del ON public.%I', t.tbl);
    EXECUTE format('CREATE TRIGGER home_ins AFTER INSERT ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.home_people_changed(%L)', t.tbl, t.col);
    EXECUTE format('CREATE TRIGGER home_upd AFTER UPDATE ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.home_people_changed(%L)', t.tbl, t.col);
    EXECUTE format('CREATE TRIGGER home_del AFTER DELETE ON public.%I REFERENCING OLD TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.home_people_changed(%L)', t.tbl, t.col);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS private.home_sync_game(uuid);
DROP FUNCTION IF EXISTS private.home_sync_competition(uuid);
DROP FUNCTION IF EXISTS private.home_sync_trip(uuid);

-- ── 4. A deleted crew ──────────────────────────────────────────────────────
-- Nobody can open its things, so they leave Home, and bringing the crew back brings them back.
CREATE OR REPLACE FUNCTION private.home_crew_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_accounts uuid[];
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    WITH gone AS (DELETE FROM public.home_items h WHERE h.crew_id = NEW.id RETURNING h.account_id)
    SELECT array_agg(DISTINCT g.account_id) INTO v_accounts FROM gone g;
    PERFORM private.home_notify(v_accounts);
  ELSE
    PERFORM private.home_refresh(
      ARRAY(SELECT g.id FROM public.games g WHERE g.crew_id = NEW.id AND g.trip_id IS NULL AND g.competition_id IS NULL),
      ARRAY(SELECT c.id FROM public.competitions c WHERE c.crew_id = NEW.id AND c.trip_id IS NULL),
      ARRAY(SELECT t.id FROM public.trips t WHERE t.crew_id = NEW.id));
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS home ON public.crews;
CREATE TRIGGER home AFTER UPDATE OF deleted_at ON public.crews
  FOR EACH ROW WHEN ((OLD.deleted_at IS NULL) IS DISTINCT FROM (NEW.deleted_at IS NULL))
  EXECUTE FUNCTION private.home_crew_changed();
DELETE FROM public.home_items h USING public.crews c WHERE c.id = h.crew_id AND c.deleted_at IS NOT NULL;

-- ── Who may execute the new ones ───────────────────────────────────────────
-- A replaced function keeps the grants it had.
REVOKE ALL ON FUNCTION
  private.home_refresh(uuid[], uuid[], uuid[]), private.home_people_changed(), private.home_crew_changed(),
  private.queue_standings_for_competition(), private.queue_standings_for_rules(),
  public.finish_event(bigint, integer, text), public.write_standings(bigint, integer, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.finish_event(bigint, integer, text), public.write_standings(bigint, integer, jsonb)
  TO service_role;

-- Asking for a finish, and the finish three days later (P2-10, GAME_LOOP.md section 6).
--
--   1. `games.finish_asked_by` and `finish_asked_at`: who asked, and when. Not part of the setup.
--   2. When a game was last scored: an entry, a correction or a clear, by when it reached us.
--   3. Any of those calls an ask off, and so does a reset or a finish.
--   4. `ask_to_finish`: a player who can't finish the game asks for it, once nobody has scored for three days.
--   5. The `game_finish` event, and the two functions the worker finishes a game through.
--
-- Part D adds golf's seven days. `private.finish_due` is the one place that says when a game finishes on its own,
-- and `private.queue_finish` the one way to be woken for it: Part D replaces the first and calls the second.

-- ── 1. Who asked, and when ─────────────────────────────────────────────────
-- Both null: nobody has asked. No grant: a login sets them through ask_to_finish.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS finish_asked_by uuid REFERENCES public.people (id) ON DELETE SET NULL;
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS finish_asked_at timestamptz;
CREATE INDEX IF NOT EXISTS games_by_asker ON public.games (finish_asked_by) WHERE finish_asked_by IS NOT NULL;

-- As in 003, and an ask is not setup: it must not refuse the save of someone who has the settings open.
CREATE OR REPLACE FUNCTION private.setup_version_moves() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c_not_setup CONSTANT text[] := ARRAY['status', 'corrections_open', 'pairings_published_at', 'started_at',
  'finished_at', 'credited_at', 'updated_at', 'display_order', 'setup_version', 'finish_asked_by', 'finish_asked_at'];
BEGIN
  IF (to_jsonb(NEW) - c_not_setup) IS DISTINCT FROM (to_jsonb(OLD) - c_not_setup) THEN
    NEW.setup_version := OLD.setup_version + 1;
  END IF;
  RETURN NEW;
END; $$;

-- ── 2. When it was last scored ─────────────────────────────────────────────
-- A score has `submitted_at`, the time it reached us. A clear had only the time it was made, which can be days
-- earlier on a phone that was offline. The clears already here count from when they were made.
ALTER TABLE public.cleared_cells ADD COLUMN IF NOT EXISTS arrived_at timestamptz;
UPDATE public.cleared_cells SET arrived_at = cleared_at WHERE arrived_at IS NULL;
ALTER TABLE public.cleared_cells ALTER COLUMN arrived_at SET DEFAULT now(), ALTER COLUMN arrived_at SET NOT NULL;

CREATE OR REPLACE FUNCTION private.clear_arrived() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL THEN NEW.arrived_at := now(); END IF;      -- as set_submitter does for a score
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS arrived ON public.cleared_cells;
CREATE TRIGGER arrived BEFORE INSERT OR UPDATE ON public.cleared_cells
  FOR EACH ROW EXECUTE FUNCTION private.clear_arrived();

-- Null: never.
CREATE OR REPLACE FUNCTION private.last_scored(p_game_id uuid) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT GREATEST((SELECT max(s.submitted_at) FROM public.score_entries s       WHERE s.game_id = p_game_id),
                  (SELECT max(m.submitted_at) FROM public.match_hole_outcomes m WHERE m.game_id = p_game_id),
                  (SELECT max(k.submitted_at) FROM public.skins_hole_outcomes k WHERE k.game_id = p_game_id),
                  (SELECT max(c.arrived_at)   FROM public.cleared_cells c       WHERE c.game_id = p_game_id));
$$;

-- ── 3. What calls an ask off ───────────────────────────────────────────────
-- A score changes the game's row only while there is an ask to take away. One that is dropped because a newer one
-- is there changes nothing, so it doesn't count. The event stays where it is: when it comes due, there is no ask.
CREATE OR REPLACE FUNCTION private.call_off_ask() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.games g SET finish_asked_by = NULL, finish_asked_at = NULL
   WHERE g.finish_asked_at IS NOT NULL AND g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c));
  RETURN NULL;
END; $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['score_entries', 'match_hole_outcomes', 'skins_hole_outcomes', 'cleared_cells'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS call_off_ask_ins ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS call_off_ask_upd ON public.%I', t);
    EXECUTE format('CREATE TRIGGER call_off_ask_ins AFTER INSERT ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.call_off_ask()', t);
    EXECUTE format('CREATE TRIGGER call_off_ask_upd AFTER UPDATE ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.call_off_ask()', t);
  END LOOP;
END $$;

-- A game that isn't being played has nothing to ask for, and nor has one put in a competition. (A reset leaves it
-- active, and is a clear.)
CREATE OR REPLACE FUNCTION private.ask_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.finish_asked_by := NULL;
  NEW.finish_asked_at := NULL;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS ask_ends ON public.games;
CREATE TRIGGER ask_ends BEFORE UPDATE ON public.games
  FOR EACH ROW WHEN (NEW.finish_asked_at IS NOT NULL AND (NEW.status <> 'active' OR NEW.competition_id IS NOT NULL))
  EXECUTE FUNCTION private.ask_ends();

-- ── 4. Asking ──────────────────────────────────────────────────────────────
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_kind_check;
ALTER TABLE public.events ADD CONSTRAINT events_kind_check
  CHECK (kind IN ('standings_compute','push_send','email_send','crew_purge','game_finish'));

-- When this game finishes on its own, or null: it waits for a person. Read when the event comes due and again
-- with the game held, so a score that has just landed always counts.
CREATE OR REPLACE FUNCTION private.finish_due(p_game_id uuid) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT g.finish_asked_at + interval '3 days' FROM public.games g
   WHERE g.id = p_game_id AND g.status = 'active' AND g.scoring_enabled AND g.started_at IS NOT NULL
     AND g.competition_id IS NULL;
$$;

-- One waiting event per game, no later than this. One that waits for an earlier time is left: it looks again then.
CREATE OR REPLACE FUNCTION private.queue_finish(p_game_id uuid, p_due timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue('game_finish', jsonb_build_object('gameId', p_game_id), p_game_id::text, p_due);
  UPDATE public.events e SET run_after = p_due
   WHERE e.kind = 'game_finish' AND e.dedupe_key = p_game_id::text AND e.status = 'queued' AND e.run_after > p_due;
END; $$;

-- Someone playing who can't finish it themselves. Answers when it was asked for; asked again, by anyone, it stays
-- as it was. A game in a competition is finished with its points, by whoever runs it.
CREATE OR REPLACE FUNCTION public.ask_to_finish(p_game_id uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g public.games; v_me uuid; v_last timestamptz;
BEGIN
  -- A score on its way in has a share of this row: it lands first and is seen below, or it waits and calls this off.
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id AND private.can_see_game(x.id) FOR UPDATE;
  SELECT m.person_id INTO v_me FROM private.me_in(g.crew_id) m;
  IF g.id IS NULL OR v_me IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.game_players p WHERE p.game_id = g.id AND p.person_id = v_me) AND NOT private.can_manage_game(g.id) THEN
    RAISE EXCEPTION 'not playing in this game' USING ERRCODE = '42501';
  END IF;
  IF private.can_manage_game(g.id) THEN
    RAISE EXCEPTION 'you can finish it yourself' USING ERRCODE = '55000', HINT = 'finish_it_yourself';
  END IF;
  IF g.status IN ('complete', 'canceled') THEN PERFORM private.refuse_finished(); END IF;
  IF g.status <> 'active' OR NOT g.scoring_enabled OR g.started_at IS NULL OR g.competition_id IS NOT NULL THEN
    RAISE EXCEPTION 'there is nothing to finish' USING ERRCODE = '55000', HINT = 'game_not_ready';
  END IF;
  IF g.finish_asked_at IS NOT NULL THEN RETURN g.finish_asked_at; END IF;
  v_last := private.last_scored(g.id);
  IF v_last > now() - interval '3 days' THEN
    RAISE EXCEPTION 'someone scored in the last three days' USING ERRCODE = '55000', HINT = 'scored_lately';
  END IF;
  UPDATE public.games SET finish_asked_by = v_me, finish_asked_at = now() WHERE id = g.id;
  PERFORM private.queue_finish(g.id, private.finish_due(g.id));
  RETURN now();
END; $$;

-- ── 5. The worker's side ───────────────────────────────────────────────────
-- What to do with a claimed `game_finish`:
--   'finish'  it is time: work out the result, then finish_game_itself
--   'later'   it finishes, but not yet: the event is back in the queue for then, and this try doesn't count
--   'never'   nobody is waiting for it any more: the event is done
--   'lost'    the claim is someone else's now
CREATE OR REPLACE FUNCTION public.game_finish_step(p_event_id bigint, p_attempt integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid; v_due timestamptz;
BEGIN
  SELECT (e.payload ->> 'gameId')::uuid INTO v_game FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'game_finish' AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
  IF NOT FOUND THEN RETURN 'lost'; END IF;
  v_due := private.finish_due(v_game);
  IF v_due IS NULL THEN RETURN 'never'; END IF;
  IF v_due <= now() THEN RETURN 'finish'; END IF;
  -- Not postpone_event: it waits a day at most.
  UPDATE public.events e SET status = 'queued', attempts = e.attempts - 1, run_after = v_due WHERE e.id = p_event_id;
  RETURN 'later';
EXCEPTION WHEN unique_violation THEN      -- one queued since is waiting, and looks again at its own time
  UPDATE public.events e SET status = 'done' WHERE e.id = p_event_id;
  RETURN 'later';
END; $$;

-- finish_game, with nobody asking for it by hand. False: it is no longer time, because a score called it off or a
-- person got there first. finish_game refuses a result worked out from other scores or another setup, as it does
-- for a person; the worker then reads the game again.
CREATE OR REPLACE FUNCTION public.finish_game_itself(p_event_id bigint, p_attempt integer, p_version integer, p_scores_key text,
                                                     p_results jsonb, p_matches jsonb DEFAULT '[]') RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid;
BEGIN
  SELECT (e.payload ->> 'gameId')::uuid INTO v_game FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'game_finish' AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.games g WHERE g.id = v_game FOR UPDATE;
  IF (private.finish_due(v_game) <= now()) IS NOT TRUE THEN RETURN false; END IF;
  PERFORM public.finish_game(v_game, p_version, p_scores_key, p_results, p_matches);
  RETURN true;
END; $$;

-- ── Who may execute the new ones ───────────────────────────────────────────
REVOKE ALL ON FUNCTION
  private.clear_arrived(), private.last_scored(uuid), private.call_off_ask(), private.ask_ends(), private.finish_due(uuid),
  private.queue_finish(uuid, timestamptz), public.ask_to_finish(uuid), public.game_finish_step(bigint, integer),
  public.finish_game_itself(bigint, integer, integer, text, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ask_to_finish(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.game_finish_step(bigint, integer),
  public.finish_game_itself(bigint, integer, integer, text, jsonb, jsonb) TO service_role;

-- Golf on its own (P2-03, P2-09; GAME_LOOP.md, Part D).
--
--   1. Stroke play outside a trip and a competition: a player scores anyone in their own group, or everyone when
--      nobody is in a group (Zach, 27 Dec). A match and a skins group already work this way.
--   2. Golf finishes by itself seven days after the last score, once the round is in.
--   3. A hole's winner and a skin go out live with what changed in the message, as a score does.
--
-- The code on `main` works before and after this: the new arguments have defaults, and a phone that doesn't know
-- the new message reads the game again, as it does now.

-- ── 1. Who may score (replaces 001's) ──────────────────────────────────────
-- Only the last answer changed. In a 2v2 a group is a pair, and the match above it answers for both sides, so a
-- group means a foursome only here.
CREATE OR REPLACE FUNCTION private.can_score(p_game_id uuid, p_player_id uuid, p_play_group_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM private.score_access(p_game_id);
  IF a.access = 'any' THEN RETURN true; END IF;
  IF a.access <> 'own' THEN RETURN false; END IF;

  IF p_play_group_id IS NOT NULL THEN
    IF a.game_type_id = 'gtt_scramble' THEN
      RETURN EXISTS (SELECT 1 FROM public.game_players me
                      WHERE me.game_id = p_game_id AND me.play_group_id = p_play_group_id
                        AND me.person_id = a.person_id);
    END IF;
    RETURN EXISTS (SELECT 1 FROM public.game_matches m JOIN public.game_players me ON me.game_id = m.game_id
                    WHERE m.game_id = p_game_id
                      AND p_play_group_id IN (m.side_a_group_id, m.side_b_group_id)
                      AND me.play_group_id IN (m.side_a_group_id, m.side_b_group_id)
                      AND me.person_id = a.person_id);
  END IF;

  IF EXISTS (SELECT 1 FROM public.game_matches m
              WHERE m.game_id = p_game_id AND p_player_id IN (m.side_a_player_id, m.side_b_player_id)) THEN
    RETURN EXISTS (SELECT 1 FROM public.game_matches m JOIN public.game_players me ON me.game_id = m.game_id
                    WHERE m.game_id = p_game_id
                      AND p_player_id IN (m.side_a_player_id, m.side_b_player_id)
                      AND me.id IN (m.side_a_player_id, m.side_b_player_id)
                      AND me.person_id = a.person_id);
  END IF;

  IF a.game_type_id = 'gtt_rack_n_stack' THEN
    RETURN EXISTS (SELECT 1 FROM public.game_players target JOIN public.game_players me
                       ON me.game_id = target.game_id AND me.play_group_id = target.play_group_id
                    WHERE target.id = p_player_id AND target.game_id = p_game_id
                      AND me.person_id = a.person_id);
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.game_players me
      JOIN public.game_players target ON target.game_id = me.game_id AND target.id = p_player_id
      JOIN public.games g ON g.id = me.game_id
     WHERE me.game_id = p_game_id AND me.person_id = a.person_id
       AND (me.id = target.id
            OR (g.game_type_id = 'gtt_stroke_play' AND g.trip_id IS NULL AND g.competition_id IS NULL
                AND (me.play_group_id = target.play_group_id
                     OR NOT EXISTS (SELECT 1 FROM public.game_players x
                                     WHERE x.game_id = me.game_id AND x.play_group_id IS NOT NULL)))));
END; $$;

-- ── 2. Finishing by itself ─────────────────────────────────────────────────
-- The games that do, once the round is in. A score sheet has no end to reach, and a competition's game is finished
-- with its points by whoever runs it.
CREATE OR REPLACE FUNCTION private.finishes_alone(g public.games) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT g.sheet IS NULL AND g.competition_id IS NULL
     AND COALESCE(g.game_type_id IN ('gtt_stroke_play', 'gtt_match_play', 'gtt_skins'), false);
$$;

-- Replaces 012's. The earlier of three days after an ask, and seven days after the last score of a round that is
-- in. Whether it is in is golf's rules, which live in the app: the caller says. Not saying means it isn't.
DROP FUNCTION IF EXISTS private.finish_due(uuid);
CREATE OR REPLACE FUNCTION private.finish_due(p_game_id uuid, p_round_in boolean DEFAULT false) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT LEAST(g.finish_asked_at + interval '3 days',
               CASE WHEN p_round_in AND private.finishes_alone(g) THEN private.last_scored(g.id) + interval '7 days' END)
    FROM public.games g
   WHERE g.id = p_game_id AND g.status = 'active' AND g.scoring_enabled AND g.started_at IS NOT NULL
     AND g.competition_id IS NULL;
$$;

-- Replaces 012's. A score takes an ask away, and makes sure a round of golf is looked at seven days on. That event
-- is written once: later scores find it waiting, and it puts itself back when it comes due too early. One that found
-- holes missing is gone, so the score that fills them queues the next.
CREATE OR REPLACE FUNCTION private.call_off_ask() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid;
BEGIN
  UPDATE public.games g SET finish_asked_by = NULL, finish_asked_at = NULL
   WHERE g.finish_asked_at IS NOT NULL AND g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c));
  FOR v_game IN
    SELECT x.id FROM public.games x
     WHERE x.id = ANY (ARRAY(SELECT c.game_id FROM changed c)) AND x.status IN ('pending', 'active')
       AND private.finishes_alone(x)
       AND NOT EXISTS (SELECT 1 FROM public.events e
                        WHERE e.kind = 'game_finish' AND e.dedupe_key = x.id::text AND e.status = 'queued')
  LOOP
    PERFORM private.queue_finish(v_game, now() + interval '7 days');
  END LOOP;
  RETURN NULL;
END; $$;

-- Both replace 012's, with one more argument: whether the round is in, by the same read the result comes from.
DROP FUNCTION IF EXISTS public.game_finish_step(bigint, integer);
CREATE OR REPLACE FUNCTION public.game_finish_step(p_event_id bigint, p_attempt integer, p_round_in boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid; v_due timestamptz;
BEGIN
  SELECT (e.payload ->> 'gameId')::uuid INTO v_game FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'game_finish' AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
  IF NOT FOUND THEN RETURN 'lost'; END IF;
  v_due := private.finish_due(v_game, p_round_in);
  IF v_due IS NULL THEN RETURN 'never'; END IF;
  IF v_due <= now() THEN RETURN 'finish'; END IF;
  -- Not postpone_event: it waits a day at most.
  UPDATE public.events e SET status = 'queued', attempts = e.attempts - 1, run_after = v_due WHERE e.id = p_event_id;
  RETURN 'later';
EXCEPTION WHEN unique_violation THEN      -- one queued since is waiting, and looks again at its own time
  UPDATE public.events e SET status = 'done' WHERE e.id = p_event_id;
  RETURN 'later';
END; $$;

DROP FUNCTION IF EXISTS public.finish_game_itself(bigint, integer, integer, text, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.finish_game_itself(p_event_id bigint, p_attempt integer, p_version integer, p_scores_key text,
                                                     p_results jsonb, p_matches jsonb DEFAULT '[]', p_round_in boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid;
BEGIN
  SELECT (e.payload ->> 'gameId')::uuid INTO v_game FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'game_finish' AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM 1 FROM public.games g WHERE g.id = v_game FOR UPDATE;
  IF (private.finish_due(v_game, p_round_in) <= now()) IS NOT TRUE THEN RETURN false; END IF;
  PERFORM public.finish_game(v_game, p_version, p_scores_key, p_results, p_matches);
  RETURN true;
END; $$;

-- ── 3. Hole winners and skins, live ────────────────────────────────────────
-- As broadcast_scores: one message per game per statement, with the holes in it on a small write. A cleared hole has
-- no result, and the time it was cleared. `cells` is null on a large one: read the game again.
CREATE OR REPLACE FUNCTION private.broadcast_outcomes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.game_id,
           CASE WHEN count(*) <= 40 THEN jsonb_agg(jsonb_build_object(
                  'matchId', to_jsonb(c) -> 'match_id', 'groupId', to_jsonb(c) -> 'grouping_id', 'hole', c.hole_number,
                  'result', CASE WHEN TG_OP <> 'DELETE' THEN c.result END,
                  'winnerId', CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(c) -> 'winner_player_id' END,
                  'at', CASE WHEN TG_OP <> 'DELETE' THEN c.entered_at ELSE GREATEST(c.entered_at,
                          (SELECT max(x.cleared_at) FROM public.cleared_cells x
                            WHERE x.game_id = c.game_id
                              AND (x.unit_label IS NULL OR (x.unit_label = c.hole_number::text
                                   AND (x.match_id = (to_jsonb(c) ->> 'match_id')::uuid
                                        OR x.grouping_id = (to_jsonb(c) ->> 'grouping_id')::uuid))))) END)) END AS cells
      FROM changed c GROUP BY c.game_id
  LOOP
    PERFORM realtime.send(
      jsonb_build_object('gameId', r.game_id, 'kind', 'outcomes', 'cells', r.cells),
      'changed', 'game:' || r.game_id, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;     -- a failed send never undoes the write
END; $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['match_hole_outcomes', 'skins_hole_outcomes'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS live_ins ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS live_upd ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS live_del ON public.%I', t);
    EXECUTE format('CREATE TRIGGER live_ins AFTER INSERT ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_outcomes()', t);
    EXECUTE format('CREATE TRIGGER live_upd AFTER UPDATE ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_outcomes()', t);
    EXECUTE format('CREATE TRIGGER live_del AFTER DELETE ON public.%I REFERENCING OLD TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.broadcast_outcomes()', t);
  END LOOP;
END $$;

-- ── Who may execute the new ones ───────────────────────────────────────────
-- can_score and call_off_ask keep the grants they have.
REVOKE ALL ON FUNCTION
  private.finishes_alone(public.games), private.finish_due(uuid, boolean), private.broadcast_outcomes(),
  public.game_finish_step(bigint, integer, boolean),
  public.finish_game_itself(bigint, integer, integer, text, jsonb, jsonb, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.game_finish_step(bigint, integer, boolean),
  public.finish_game_itself(bigint, integer, integer, text, jsonb, jsonb, boolean) TO service_role;

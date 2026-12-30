-- Cancel while correcting scores (P3-16): the scores go back to how the game finished.
--
--   1. Opening a finished game for corrections keeps a copy of its scores, holes and skins, in a table no login can
--      read. `games.correction_id` names the copy: null means there is nothing to go back to.
--   2. A score, a hole, a skin or a clear looks again whether the game is open once it has waited for it. Until now
--      one that was on its way when a game was finished, or a correction saved, could land afterwards.
--   3. What a Cancel puts back keeps who entered it and when, and sends no live message of its own.
--   4. `cancel_correction` puts the copy back and closes the correction, in one step.
--   5. A correction nobody comes back to closes a day after its last change: the worker saves it as a person would, or
--      just closes it when nothing is different.
--
-- Additive: the code on `main` works before and after. Its worker finds corrections in `game_finish` from the moment
-- this is pushed, and saves them rightly: what it asks and what it sends are the same as for a game that is on. A game
-- that is open for corrections when this is pushed has no copy, so it can't be canceled, only saved, and its day
-- starts now.

-- ── 1. The copy ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS private.correction_copies (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id    uuid NOT NULL UNIQUE REFERENCES public.games (id) ON DELETE CASCADE,
  scores     jsonb NOT NULL,      -- the rows as they were, whole: ids, times and who entered them
  holes      jsonb NOT NULL,
  skins      jsonb NOT NULL,
  scores_key text NOT NULL,       -- what they come to (`scores_key`)
  basis      text NOT NULL        -- what the result was worked out with (`result_basis`)
);
ALTER TABLE private.correction_copies ENABLE ROW LEVEL SECURITY;      -- and no policy, and no grant to anyone
REVOKE ALL ON TABLE private.correction_copies FROM PUBLIC, anon, authenticated, service_role;

-- Set by the trigger below and by nothing else: no login has a grant to write it. No foreign key, because the copy
-- already points at the game.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS correction_id uuid;
-- When it was opened, for every correction, with a copy or not. Set the same way.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS correction_opened_at timestamptz;

-- Replaces 015's: a correction isn't a change to the setup.
CREATE OR REPLACE FUNCTION private.setup_version_moves() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c_not_setup CONSTANT text[] := ARRAY['status', 'corrections_open', 'pairings_published_at', 'started_at',
  'finished_at', 'credited_at', 'updated_at', 'display_order', 'setup_version', 'finish_asked_by', 'finish_asked_at',
  'crew_declined', 'correction_id', 'correction_opened_at'];
BEGIN
  IF (to_jsonb(NEW) - c_not_setup) IS DISTINCT FROM (to_jsonb(OLD) - c_not_setup) THEN
    NEW.setup_version := OLD.setup_version + 1;
  END IF;
  RETURN NEW;
END; $$;

-- 003's `game_scores_key`, in two: what the scores come to, for the database itself, and the same answer for a login
-- that can see the game. The worker has no login, and has to know whether a correction changed anything.
CREATE OR REPLACE FUNCTION private.scores_key(p_game_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT md5(concat_ws('|',
    (SELECT string_agg(concat_ws(',', COALESCE(s.player_id, s.play_group_id), s.unit_label, s.value, s.annotations), ';'
                       ORDER BY COALESCE(s.player_id, s.play_group_id), s.unit_label) FROM public.score_entries s WHERE s.game_id = p_game_id),
    (SELECT string_agg(concat_ws(',', o.match_id, o.hole_number, o.result), ';' ORDER BY o.match_id, o.hole_number)
       FROM public.match_hole_outcomes o WHERE o.game_id = p_game_id),
    (SELECT string_agg(concat_ws(',', k.grouping_id, k.hole_number, k.result, k.winner_player_id), ';' ORDER BY k.grouping_id, k.hole_number)
       FROM public.skins_hole_outcomes k WHERE k.game_id = p_game_id),
    (SELECT string_agg(concat_ws(',', m.id, m.result), ';' ORDER BY m.id) FROM public.game_matches m WHERE m.game_id = p_game_id)));
$$;
CREATE OR REPLACE FUNCTION public.game_scores_key(p_game_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN private.can_see_game(p_game_id) THEN private.scores_key(p_game_id) END;
$$;

-- Everything but the scores that the result stands on, and the result. The app changes none of it during a
-- correction, but a login's own call can, and then the old scores no longer go with it. Not `setup_version`, which
-- also moves when the game is renamed, joins a crew, or a player's account is deleted.
CREATE OR REPLACE FUNCTION private.result_basis(p_game_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT md5(jsonb_build_array(
    (SELECT jsonb_build_array(g.game_type_id, g.entry_mode, g.competition_format, g.config, g.modifiers, g.course_id,
                              g.back_course_id, g.scorecard_schema) FROM public.games g WHERE g.id = p_game_id),
    (SELECT jsonb_agg(jsonb_build_array(p.id, p.play_group_id, p.team_id, p.handicap_strokes) ORDER BY p.id)
       FROM public.game_players p WHERE p.game_id = p_game_id),
    (SELECT jsonb_agg(jsonb_build_array(x.id, x.handicap_strokes) ORDER BY x.id) FROM public.play_groups x WHERE x.game_id = p_game_id),
    (SELECT jsonb_agg(jsonb_build_array(m.id, m.side_a_player_id, m.side_a_group_id, m.side_b_player_id, m.side_b_group_id,
                                        m.point_value, m.status, m.result, m.margin) ORDER BY m.id)
       FROM public.game_matches m WHERE m.game_id = p_game_id),
    (SELECT jsonb_agg(jsonb_build_array(r.id, r.value_kind, r.raw_score, r.position, r.points) ORDER BY r.id)
       FROM public.game_results r WHERE r.game_id = p_game_id))::text);
$$;

-- The games whose results come from the three tables copied here. Pick'em, brackets and the other types keep theirs
-- elsewhere: Phase 5 adds them, and until then they have no copy, no Cancel, and nobody closes them but a person.
CREATE OR REPLACE FUNCTION private.keeps_copy(g public.games) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (COALESCE(g.game_type_id IN ('gtt_stroke_play', 'gtt_match_play', 'gtt_skins'), false) OR g.sheet IS NOT NULL)
     AND g.competition_format IS DISTINCT FROM 'bracket';
$$;

-- Kept when a finished game is opened, whoever opens it and however; dropped when it closes or is reset. (Deleting
-- the game takes it along.) Opening one that is open already changes nothing. A game in a competition has a copy, but
-- waits for a person, as it does to be finished (Phase 4).
CREATE OR REPLACE FUNCTION private.correction_copy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'complete' OR NOT NEW.corrections_open THEN
    DELETE FROM private.correction_copies WHERE game_id = NEW.id;
    NEW.correction_id := NULL;
    NEW.correction_opened_at := NULL;
  ELSIF OLD.status = 'complete' AND NOT OLD.corrections_open THEN
    NEW.correction_opened_at := now();
    IF private.keeps_copy(NEW) THEN
      INSERT INTO private.correction_copies (game_id, scores, holes, skins, scores_key, basis)
      VALUES (NEW.id,
        (SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]') FROM public.score_entries s       WHERE s.game_id = NEW.id),
        (SELECT COALESCE(jsonb_agg(to_jsonb(o)), '[]') FROM public.match_hole_outcomes o WHERE o.game_id = NEW.id),
        (SELECT COALESCE(jsonb_agg(to_jsonb(k)), '[]') FROM public.skins_hole_outcomes k WHERE k.game_id = NEW.id),
        private.scores_key(NEW.id), private.result_basis(NEW.id))
      RETURNING id INTO NEW.correction_id;
      IF NEW.competition_id IS NULL THEN PERFORM private.queue_finish(NEW.id, now() + interval '1 day'); END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS correction_copy ON public.games;
CREATE TRIGGER correction_copy BEFORE UPDATE OF status, corrections_open ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.correction_copy();

-- ── 2. Nothing lands in a game that has just closed ────────────────────────
-- A policy answers from when the statement began. A score that then waits for the game, held by a Finish, a Save or a
-- Cancel, was let in while it was open and written once it wasn't. This asks again after the wait. It fires after
-- `entry_order` (triggers go by name), which has quietly dropped what is older than a reset or a Cancel. Someone who
-- can't see the game goes on to the policy, which refuses them and tells them nothing.
CREATE OR REPLACE FUNCTION private.entry_still_open() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.games g WHERE g.id = NEW.game_id FOR KEY SHARE;
  IF private.game_is_final(NEW.game_id) AND private.can_see_game(NEW.game_id) THEN
    RAISE EXCEPTION 'this game is finished' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END; $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['score_entries', 'match_hole_outcomes', 'skins_hole_outcomes'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS entry_still_open ON public.%I', t);
    EXECUTE format('CREATE TRIGGER entry_still_open BEFORE INSERT OR UPDATE ON public.%I
                    FOR EACH ROW WHEN (current_user = ''authenticated'') EXECUTE FUNCTION private.entry_still_open()', t);
  END LOOP;
END $$;

-- Replaces 010's, with the same second look, and a clear from before the whole game's mark does nothing.
CREATE OR REPLACE FUNCTION public.clear_entry(p_game_id uuid, p_unit_label text, p_entered_at timestamptz,
  p_player_id uuid DEFAULT NULL, p_play_group_id uuid DEFAULT NULL, p_match_id uuid DEFAULT NULL, p_grouping_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_may boolean;
BEGIN
  IF num_nonnulls(p_player_id, p_play_group_id, p_match_id, p_grouping_id) <> 1 OR p_unit_label IS NULL OR p_entered_at IS NULL THEN
    RAISE EXCEPTION 'name one cell and a time' USING ERRCODE = '22023';
  END IF;
  v_may := CASE WHEN p_match_id IS NOT NULL THEN private.can_score_match(p_game_id, p_match_id)
                WHEN p_grouping_id IS NOT NULL THEN private.can_score_grouping(p_game_id, p_grouping_id)
                ELSE private.can_score(p_game_id, p_player_id, p_play_group_id) END;
  IF v_may IS NOT TRUE THEN RAISE EXCEPTION 'not yours to score' USING ERRCODE = '42501'; END IF;
  PERFORM private.check_entry_time(p_entered_at);
  PERFORM private.hold_cell(p_game_id, COALESCE(p_player_id, p_play_group_id, p_match_id, p_grouping_id), p_unit_label);
  -- From before the game's reset, or before a Cancel, whose rows are older than it is: dropped, as a late score is.
  IF EXISTS (SELECT 1 FROM public.cleared_cells c
              WHERE c.game_id = p_game_id AND c.unit_label IS NULL AND c.cleared_at >= p_entered_at) THEN RETURN; END IF;
  IF private.game_is_final(p_game_id) THEN RAISE EXCEPTION 'not yours to score' USING ERRCODE = '42501'; END IF;      -- closed while this waited
  INSERT INTO public.cleared_cells AS c (game_id, player_id, play_group_id, match_id, grouping_id, unit_label, cleared_at)
  VALUES (p_game_id, p_player_id, p_play_group_id, p_match_id, p_grouping_id, p_unit_label, p_entered_at)
  ON CONFLICT ON CONSTRAINT cleared_cells_one DO UPDATE SET cleared_at = EXCLUDED.cleared_at WHERE c.cleared_at < EXCLUDED.cleared_at;
  IF p_match_id IS NOT NULL THEN
    DELETE FROM public.match_hole_outcomes o
     WHERE o.match_id = p_match_id AND o.hole_number::text = p_unit_label AND o.entered_at <= p_entered_at;
  ELSIF p_grouping_id IS NOT NULL THEN
    DELETE FROM public.skins_hole_outcomes o
     WHERE o.grouping_id = p_grouping_id AND o.hole_number::text = p_unit_label AND o.entered_at <= p_entered_at;
  ELSE
    DELETE FROM public.score_entries s
     WHERE s.game_id = p_game_id AND s.unit_label = p_unit_label AND s.entered_at <= p_entered_at
       AND (s.player_id = p_player_id OR s.play_group_id = p_play_group_id);
  END IF;
END; $$;

-- ── 3. Putting rows back ───────────────────────────────────────────────────
ALTER TABLE private.signals DROP CONSTRAINT IF EXISTS signals_kind_check;
ALTER TABLE private.signals ADD CONSTRAINT signals_kind_check
  CHECK (kind IN ('deleting_competition', 'detaching_competition', 'crediting_game', 'restoring_scores'));

-- Replaces the baseline's: a row a Cancel puts back keeps who entered it and when it came.
CREATE OR REPLACE FUNCTION private.set_submitter() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT private.signaled('restoring_scores', NEW.game_id) THEN
    NEW.submitted_by := (SELECT m.person_id FROM public.games g, private.me_in(g.crew_id) m WHERE g.id = NEW.game_id);
    NEW.submitted_at := now();
  END IF;
  RETURN NEW;
END; $$;

-- Replace 010's and 014's. A Cancel's rows send nothing: a phone would take the delete as the newer of the two and
-- show an empty cell. The game closing is a message of its own, and a phone reads the game again on it.
CREATE OR REPLACE FUNCTION private.broadcast_scores() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.game_id,
           CASE WHEN count(*) <= 40 THEN jsonb_agg(jsonb_build_object(
                  'playerId', c.player_id, 'playGroupId', c.play_group_id, 'unit', c.unit_label,
                  'value', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE c.value END,
                  'at', CASE WHEN TG_OP <> 'DELETE' THEN c.entered_at ELSE GREATEST(c.entered_at,
                          (SELECT max(x.cleared_at) FROM public.cleared_cells x
                            WHERE x.game_id = c.game_id
                              AND (x.unit_label IS NULL OR (x.unit_label = c.unit_label
                                   AND (x.player_id = c.player_id OR x.play_group_id = c.play_group_id))))) END)) END AS cells
      FROM changed c WHERE NOT private.signaled('restoring_scores', c.game_id) GROUP BY c.game_id
  LOOP
    PERFORM realtime.send(
      jsonb_build_object('gameId', r.game_id, 'kind', CASE WHEN r.cells IS NULL THEN 'refetch' ELSE 'scores' END,
                         'cells', r.cells),
      'changed', 'game:' || r.game_id, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;     -- a failed send never undoes the write
END; $$;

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
      FROM changed c WHERE NOT private.signaled('restoring_scores', c.game_id) GROUP BY c.game_id
  LOOP
    PERFORM realtime.send(
      jsonb_build_object('gameId', r.game_id, 'kind', 'outcomes', 'cells', r.cells),
      'changed', 'game:' || r.game_id, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;     -- a failed send never undoes the write
END; $$;

-- ── 4. Cancel ──────────────────────────────────────────────────────────────
-- True: closed, with every score as it was when the game was opened. False: something is different, and nothing was
-- done, because the caller didn't say they were sure. `p_correction_id` is the correction they were looking at, so a
-- Cancel from an old screen can't undo a later one.
CREATE OR REPLACE FUNCTION public.cancel_correction(p_game_id uuid, p_correction_id uuid, p_sure boolean DEFAULT false) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g public.games; c private.correction_copies; v_at timestamptz; v_table text; v_rows jsonb;
BEGIN
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id AND private.can_manage_game(x.id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM private.correction_copies x WHERE x.game_id = p_game_id AND x.id = p_correction_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'that correction is over' USING ERRCODE = '55000', HINT = 'correction_over'; END IF;
  IF private.result_basis(p_game_id) IS DISTINCT FROM c.basis THEN
    RAISE EXCEPTION 'the setup changed since it was opened' USING ERRCODE = '55000', HINT = 'setup_changed';
  END IF;
  IF p_sure IS NOT TRUE AND private.scores_key(p_game_id) IS DISTINCT FROM c.scores_key THEN RETURN false; END IF;

  -- One mark for the whole game, newer than anything entered in it: what was typed before the Cancel and arrives
  -- later is dropped, and a phone holding its own entry lets it go. It answers for every clear before it, as a reset's.
  v_at := GREATEST(clock_timestamp(),
    (SELECT max(s.entered_at) FROM public.score_entries s       WHERE s.game_id = p_game_id) + interval '1 microsecond',
    (SELECT max(o.entered_at) FROM public.match_hole_outcomes o WHERE o.game_id = p_game_id) + interval '1 microsecond',
    (SELECT max(k.entered_at) FROM public.skins_hole_outcomes k WHERE k.game_id = p_game_id) + interval '1 microsecond',
    (SELECT max(x.cleared_at) FROM public.cleared_cells x       WHERE x.game_id = p_game_id));

  -- A row that is as it was stays where it is. Whoever entered one may have been deleted since: then it is nobody's,
  -- as it would have been.
  PERFORM private.signal_on('restoring_scores', p_game_id);
  FOR v_table, v_rows IN VALUES ('score_entries', c.scores), ('match_hole_outcomes', c.holes), ('skins_hole_outcomes', c.skins) LOOP
    EXECUTE format('DELETE FROM public.%1$I t WHERE t.game_id = $1
                      AND NOT EXISTS (SELECT 1 FROM jsonb_populate_recordset(NULL::public.%1$I, $2) o WHERE o = t)', v_table)
      USING p_game_id, v_rows;
    EXECUTE format('INSERT INTO public.%1$I
                    SELECT (jsonb_populate_record(NULL::public.%1$I, r || CASE WHEN EXISTS (SELECT 1 FROM public.people p
                             WHERE p.id = (r ->> ''submitted_by'')::uuid) THEN ''{}'' ELSE ''{"submitted_by": null}'' END::jsonb)).*
                      FROM jsonb_array_elements($1) r
                     WHERE NOT EXISTS (SELECT 1 FROM public.%1$I t WHERE t.id = (r ->> ''id'')::uuid)', v_table)
      USING v_rows;
  END LOOP;
  PERFORM private.signal_off('restoring_scores', p_game_id);

  DELETE FROM public.cleared_cells WHERE game_id = p_game_id;
  INSERT INTO public.cleared_cells (game_id, cleared_at) VALUES (p_game_id, v_at);
  UPDATE public.games SET corrections_open = false WHERE id = p_game_id;      -- and `correction_copy` drops the copy
  RETURN true;
END; $$;

-- ── 5. A correction nobody comes back to ───────────────────────────────────
-- Replaces 014's. A finished game that is open for corrections is due a day after its last change, or after it was
-- opened. `last_scored` goes by when a change reached us, so one that was dropped as too old is no change.
CREATE OR REPLACE FUNCTION private.finish_due(p_game_id uuid, p_round_in boolean DEFAULT false) RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN g.status = 'complete' THEN GREATEST(g.correction_opened_at, private.last_scored(g.id)) + interval '1 day'
              ELSE LEAST(g.finish_asked_at + interval '3 days',
                         CASE WHEN p_round_in AND private.finishes_alone(g) THEN private.last_scored(g.id) + interval '7 days' END) END
    FROM public.games g
   WHERE g.id = p_game_id AND g.scoring_enabled AND g.started_at IS NOT NULL AND g.competition_id IS NULL
     AND (g.status = 'active' OR (g.status = 'complete' AND g.corrections_open AND private.keeps_copy(g)));
$$;

-- Replaces 014's. A change to a correction makes sure it is looked at a day on, for when the last look found scores that
-- make no result and ended there. Otherwise the event is waiting already, and puts itself back.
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
  PERFORM private.queue_finish(x.id, now() + interval '1 day') FROM public.games x
   WHERE x.id = ANY (ARRAY(SELECT c.game_id FROM changed c)) AND x.status = 'complete' AND x.corrections_open
     AND x.competition_id IS NULL AND private.keeps_copy(x)
     AND NOT EXISTS (SELECT 1 FROM public.events e
                      WHERE e.kind = 'game_finish' AND e.dedupe_key = x.id::text AND e.status = 'queued');
  RETURN NULL;
END; $$;

-- Replaces 014's, for a correction that is due. When nothing is different it closes here: the stored result is already
-- the right one, and there is nothing left for the worker to do ('never'). `finish_game_itself` is as it was: it asks
-- `finish_due` again with the game held, so a change that landed meanwhile puts the save off.
CREATE OR REPLACE FUNCTION public.game_finish_step(p_event_id bigint, p_attempt integer, p_round_in boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid; v_due timestamptz;
BEGIN
  SELECT (e.payload ->> 'gameId')::uuid INTO v_game FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'game_finish' AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
  IF NOT FOUND THEN RETURN 'lost'; END IF;
  PERFORM 1 FROM public.games g WHERE g.id = v_game FOR UPDATE;      -- a score on its way in lands first, and counts
  v_due := private.finish_due(v_game, p_round_in);
  IF v_due IS NULL THEN RETURN 'never'; END IF;
  IF v_due <= now() THEN
    UPDATE public.games g SET corrections_open = false FROM private.correction_copies c
     WHERE g.id = v_game AND c.game_id = g.id AND private.scores_key(g.id) = c.scores_key AND private.result_basis(g.id) = c.basis;
    IF FOUND THEN RETURN 'never'; END IF;
    RETURN 'finish';
  END IF;
  -- Not postpone_event: it waits a day at most.
  UPDATE public.events e SET status = 'queued', attempts = e.attempts - 1, run_after = v_due WHERE e.id = p_event_id;
  RETURN 'later';
EXCEPTION WHEN unique_violation THEN      -- one queued since is waiting, and looks again at its own time
  UPDATE public.events e SET status = 'done' WHERE e.id = p_event_id;
  RETURN 'later';
END; $$;

-- The ones that are open now. No copy, so nobody can say whether they were changed: they are saved, a day from now.
UPDATE public.games SET correction_opened_at = now()
 WHERE status = 'complete' AND corrections_open AND correction_opened_at IS NULL;
SELECT private.queue_finish(g.id, now() + interval '1 day') FROM public.games g
 WHERE g.status = 'complete' AND g.corrections_open AND g.correction_id IS NULL AND g.competition_id IS NULL AND private.keeps_copy(g);

-- ── Who may call what ──────────────────────────────────────────────────────
-- What is replaced keeps the grants it has.
REVOKE ALL ON FUNCTION private.result_basis(uuid), private.scores_key(uuid), private.keeps_copy(public.games), private.correction_copy(), private.entry_still_open(),
  public.cancel_correction(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_correction(uuid, uuid, boolean) TO authenticated;

-- A game once it has scores (P1-24). What the Phase 0 report of 24 Dec 2026 found missing in the baseline: v1
-- kept these rules inside its one save function, which did not come over. Additive: no table loses a column or
-- a row.
--
--   1. A version on a game's setup, so a save made from an old copy is refused instead of undoing someone's.
--   2. Once there are scores: a player who has any stays, and how the game scores stays. Once it is finished:
--      nothing its result was worked out from changes until it is reopened for a correction, or reset.
--   3. Three functions that save everything or nothing: the setup, the finish, a reset.
--   4. Taken off a trip or out of Who's in, or leaving the crew (D49): seats in games they have not played go,
--      seats with scores stay. (Coming off the team is P5-02's.)
--   5. Counting a call to the course service is the server's, not any login's (#1742).
--
-- The locks bind a statement a login makes itself, or makes through a function that runs as the caller: that is
-- what WHEN (current_user = 'authenticated') says. A function that runs as its owner (delete_game, recredit_games,
-- a crew's purge) and a foreign key's cascade have rules of their own, and a client cannot become the owner.

-- ── 1. The setup's version ─────────────────────────────────────────────────
-- Moved by any change to how the game is set up, whoever makes it, and by nothing a score does.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS setup_version integer NOT NULL DEFAULT 1;

-- A column added to games later counts as setup unless it is named here.
CREATE OR REPLACE FUNCTION private.setup_version_moves() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c_not_setup CONSTANT text[] := ARRAY['status', 'corrections_open', 'pairings_published_at', 'started_at',
  'finished_at', 'credited_at', 'updated_at', 'display_order', 'setup_version'];
BEGIN
  IF (to_jsonb(NEW) - c_not_setup) IS DISTINCT FROM (to_jsonb(OLD) - c_not_setup) THEN
    NEW.setup_version := OLD.setup_version + 1;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS setup_version_moves ON public.games;
CREATE TRIGGER setup_version_moves BEFORE UPDATE ON public.games
  FOR EACH ROW EXECUTE FUNCTION private.setup_version_moves();

CREATE OR REPLACE FUNCTION private.setup_part_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.games g SET setup_version = g.setup_version + 1
   WHERE g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c));
  RETURN NULL;
END; $$;
-- A match's result is not its setup.
CREATE OR REPLACE FUNCTION private.setup_match_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.games g SET setup_version = g.setup_version + 1
   WHERE g.id = ANY (ARRAY(
     SELECT DISTINCT n.game_id FROM changed n JOIN before o ON o.id = n.id
      WHERE (to_jsonb(n) - ARRAY['status', 'result', 'margin']) IS DISTINCT FROM (to_jsonb(o) - ARRAY['status', 'result', 'margin'])));
  RETURN NULL;
END; $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['game_players', 'play_groups', 'game_matches'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS setup_ins ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS setup_del ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS setup_upd ON public.%I', t);
    EXECUTE format('CREATE TRIGGER setup_ins AFTER INSERT ON public.%I REFERENCING NEW TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.setup_part_changed()', t);
    EXECUTE format('CREATE TRIGGER setup_del AFTER DELETE ON public.%I REFERENCING OLD TABLE AS changed
                    FOR EACH STATEMENT EXECUTE FUNCTION private.setup_part_changed()', t);
    IF t <> 'game_matches' THEN
      EXECUTE format('CREATE TRIGGER setup_upd AFTER UPDATE ON public.%I REFERENCING NEW TABLE AS changed
                      FOR EACH STATEMENT EXECUTE FUNCTION private.setup_part_changed()', t);
    END IF;
  END LOOP;
END $$;
CREATE TRIGGER setup_upd AFTER UPDATE ON public.game_matches REFERENCING OLD TABLE AS before NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION private.setup_match_changed();

-- The version moving alone sends nothing: the change that moved it already did. (Otherwise as in the baseline.)
CREATE OR REPLACE FUNCTION private.broadcast_game() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  g public.games := COALESCE(NEW, OLD);
  v_payload jsonb;
  v_board text := private.game_board_topic(g);
  v_old_board text;
BEGIN
  v_payload := jsonb_build_object('gameId', g.id, 'kind', 'game',
    'status', g.status, 'scoringEnabled', g.scoring_enabled, 'correctionsOpen', g.corrections_open,
    'startedAt', g.started_at);

  IF TG_OP = 'UPDATE' THEN
    -- A game that moved (into or out of a competition, or off a trip with it) leaves one board and joins
    -- another: each board is told, with no more than its own listeners may read.
    v_old_board := private.game_board_topic(OLD);
    IF v_old_board IS DISTINCT FROM v_board THEN
      IF v_old_board IS NOT NULL THEN
        PERFORM realtime.send(jsonb_build_object('gameId', g.id, 'kind', 'game_removed'), 'changed', v_old_board, true);
      END IF;
      IF v_board IS NOT NULL THEN
        PERFORM realtime.send(v_payload || jsonb_build_object('kind', 'game_added'), 'changed', v_board, true);
      END IF;
      PERFORM realtime.send(jsonb_build_object('gameId', g.id, 'kind', 'config'), 'changed', 'game:' || g.id, true);
      RETURN NULL;
    END IF;
    IF NEW.status = OLD.status AND NEW.scoring_enabled = OLD.scoring_enabled
       AND NEW.corrections_open = OLD.corrections_open THEN
      IF (to_jsonb(NEW) - 'started_at' - 'updated_at' - 'finished_at' - 'setup_version')
         = (to_jsonb(OLD) - 'started_at' - 'updated_at' - 'finished_at' - 'setup_version') THEN
        RETURN NULL;
      END IF;
      PERFORM realtime.send(jsonb_build_object('gameId', g.id, 'kind', 'config'), 'changed', 'game:' || g.id, true);
      RETURN NULL;
    END IF;
  ELSE
    v_payload := v_payload || jsonb_build_object('kind', CASE TG_OP WHEN 'INSERT' THEN 'game_added' ELSE 'game_removed' END);
  END IF;

  PERFORM realtime.send(v_payload, 'changed', 'game:' || g.id, true);
  IF v_board IS NOT NULL THEN
    PERFORM realtime.send(v_payload, 'changed', v_board, true);
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;
END; $$;

-- ── 2. What holds once there are scores ────────────────────────────────────
-- One seat: a score of its own or its group's, a hole of its group's skins, a match that has a hole or a result,
-- a stored result, or picks on a slate that has results.
CREATE OR REPLACE FUNCTION private.group_played(p_group_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_group_id IS NOT NULL AND (
         EXISTS (SELECT 1 FROM public.score_entries s WHERE s.play_group_id = p_group_id)
      OR EXISTS (SELECT 1 FROM public.skins_hole_outcomes k WHERE k.grouping_id = p_group_id)
      OR EXISTS (SELECT 1 FROM public.game_results r WHERE r.play_group_id = p_group_id)
      OR EXISTS (SELECT 1 FROM public.game_matches m
                  WHERE p_group_id IN (m.side_a_group_id, m.side_b_group_id)
                    AND (m.result IS NOT NULL OR EXISTS (SELECT 1 FROM public.match_hole_outcomes o WHERE o.match_id = m.id))));
$$;
CREATE OR REPLACE FUNCTION private.seat_played(p_player_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.game_players gp WHERE gp.id = p_player_id AND (
         EXISTS (SELECT 1 FROM public.score_entries s WHERE s.game_id = gp.game_id AND s.player_id = gp.id)
      OR EXISTS (SELECT 1 FROM public.game_results r WHERE r.game_id = gp.game_id AND r.player_id = gp.id)
      OR EXISTS (SELECT 1 FROM public.skins_hole_outcomes k WHERE k.game_id = gp.game_id AND k.winner_player_id = gp.id)
      OR EXISTS (SELECT 1 FROM public.game_matches m
                  WHERE m.game_id = gp.game_id AND gp.id IN (m.side_a_player_id, m.side_b_player_id)
                    AND (m.result IS NOT NULL OR EXISTS (SELECT 1 FROM public.match_hole_outcomes o WHERE o.match_id = m.id)))
      OR EXISTS (SELECT 1 FROM public.pickem_picks p JOIN public.pickem_slate_games sg ON sg.game_id = p.game_id
                  WHERE p.game_id = gp.game_id AND p.player_id = gp.id AND sg.result IS NOT NULL)
      OR EXISTS (SELECT 1 FROM public.bracket_entrant_members em
                   JOIN public.bracket_matches bm ON bm.game_id = em.game_id
                                                 AND em.entrant_id IN (bm.entrant_a_id, bm.entrant_b_id)
                  WHERE em.game_id = gp.game_id AND em.player_id = gp.id AND bm.winner_entrant_id IS NOT NULL)
      OR private.group_played(gp.play_group_id)));
$$;
-- A match: a hole, a result, or a score of either side's.
CREATE OR REPLACE FUNCTION private.match_played(p_match_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.game_matches m WHERE m.id = p_match_id AND (
         m.result IS NOT NULL
      OR EXISTS (SELECT 1 FROM public.match_hole_outcomes o WHERE o.match_id = m.id)
      OR EXISTS (SELECT 1 FROM public.score_entries s WHERE s.game_id = m.game_id
                    AND (s.player_id IN (m.side_a_player_id, m.side_b_player_id)
                      OR s.play_group_id IN (m.side_a_group_id, m.side_b_group_id)))));
$$;
-- Finished, and not reopened for a correction.
CREATE OR REPLACE FUNCTION private.game_is_final(p_game_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.games g WHERE g.id = p_game_id AND g.status = 'complete' AND NOT g.corrections_open);
$$;
CREATE OR REPLACE FUNCTION private.refuse_finished() RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'this game is finished' USING ERRCODE = '55000', HINT = 'game_finished';
END; $$;
CREATE OR REPLACE FUNCTION private.refuse_scored() RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'this game has scores' USING ERRCODE = '55000', HINT = 'game_has_scores';
END; $$;

-- Holds the game still while a lock looks for scores: a score on its way in has a share of this row, so this waits
-- for it, and a later one waits for this. (A login that sends a row at a time, against the very first score, can
-- meet it head on; the database then refuses one of the two, and a score is sent again. The functions in section
-- 3 take this lock first and can't.) Someone who doesn't run the game holds nothing, and the policy refuses them.
CREATE OR REPLACE FUNCTION private.hold_game(p_game_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can_manage_game(p_game_id) THEN RETURN false; END IF;
  PERFORM 1 FROM public.games g WHERE g.id = p_game_id FOR UPDATE;
  RETURN true;
END; $$;

-- The game's own row. The format, the course and the scoring type decide what every score is worth. The rest of
-- config and modifiers may change while the game is on, as in v1, except as said below.
CREATE OR REPLACE FUNCTION private.game_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_final boolean := OLD.status = 'complete' AND NOT OLD.corrections_open;
  v_was integer; v_now integer; v_played integer;
BEGIN
  IF v_final AND (NEW.config, NEW.modifiers, NEW.bracket_config) IS DISTINCT FROM (OLD.config, OLD.modifiers, OLD.bracket_config) THEN
    PERFORM private.refuse_finished();
  END IF;
  IF (NEW.game_type_id, NEW.entry_mode, NEW.competition_format, NEW.course_id, NEW.back_course_id, NEW.scorecard_schema,
      COALESCE(NEW.config ->> 'scoringType', 'traditional'), COALESCE(NEW.config -> 'stableford', '{}'))
     IS DISTINCT FROM
     (OLD.game_type_id, OLD.entry_mode, OLD.competition_format, OLD.course_id, OLD.back_course_id, OLD.scorecard_schema,
      COALESCE(OLD.config ->> 'scoringType', 'traditional'), COALESCE(OLD.config -> 'stableford', '{}')) THEN
    IF v_final THEN PERFORM private.refuse_finished(); END IF;
    PERFORM private.hold_game(OLD.id);
    IF NOT private.game_is_blank(OLD.id) THEN PERFORM private.refuse_scored(); END IF;
  END IF;

  -- Glorious finishing holes never changes what a hole already played is worth (v1's migrations 178 and 187).
  -- It doubles the last N of 18 (gloriousHoles.ts); 3 is GLORIOUS_HOLES_DEFAULT.
  IF NEW.game_type_id IN ('gtt_match_play', 'gtt_skins') THEN
    v_was := CASE WHEN OLD.modifiers ? 'glorious_holes' THEN COALESCE((OLD.modifiers -> 'glorious_holes' ->> 'holes')::integer, 3) ELSE 0 END;
    v_now := CASE WHEN NEW.modifiers ? 'glorious_holes' THEN COALESCE((NEW.modifiers -> 'glorious_holes' ->> 'holes')::integer, 3) ELSE 0 END;
    IF v_now <> v_was THEN
      PERFORM private.hold_game(OLD.id);
      SELECT max(h.hole_number) INTO v_played FROM (
        SELECT o.hole_number FROM public.match_hole_outcomes o WHERE o.game_id = OLD.id
        UNION ALL SELECT k.hole_number FROM public.skins_hole_outcomes k WHERE k.game_id = OLD.id) h;
      IF v_played > 18 - GREATEST(v_was, v_now) THEN
        RAISE EXCEPTION 'a hole this would revalue is already played' USING ERRCODE = '55000', HINT = 'glorious_played';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS game_lock ON public.games;
CREATE TRIGGER game_lock BEFORE UPDATE ON public.games
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION private.game_lock();

-- A player. Deleting a seat deletes its scores, so a seat with any stays. Moving between groups is free where
-- scores belong to the player, and not where they belong to the group (skins, a scramble, a pair in a match).
CREATE OR REPLACE FUNCTION private.seat_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.play_group_id, NEW.handicap_strokes) IS NOT DISTINCT FROM (OLD.play_group_id, OLD.handicap_strokes) THEN RETURN NEW; END IF;
    PERFORM private.hold_game(OLD.game_id);
    IF private.game_is_final(OLD.game_id) THEN PERFORM private.refuse_finished(); END IF;
    IF NEW.play_group_id IS DISTINCT FROM OLD.play_group_id
       AND (private.group_played(OLD.play_group_id) OR private.group_played(NEW.play_group_id)) THEN
      PERFORM private.refuse_scored();
    END IF;
    RETURN NEW;
  END IF;
  IF NOT private.hold_game(COALESCE(NEW.game_id, OLD.game_id)) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF private.game_is_final(COALESCE(NEW.game_id, OLD.game_id)) THEN PERFORM private.refuse_finished(); END IF;
  IF TG_OP = 'INSERT' THEN
    IF private.group_played(NEW.play_group_id) THEN PERFORM private.refuse_scored(); END IF;
    RETURN NEW;
  END IF;
  IF private.seat_played(OLD.id) THEN PERFORM private.refuse_scored(); END IF;
  RETURN OLD;
END; $$;
DROP TRIGGER IF EXISTS seat_lock ON public.game_players;
CREATE TRIGGER seat_lock BEFORE INSERT OR UPDATE OR DELETE ON public.game_players
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION private.seat_lock();

CREATE OR REPLACE FUNCTION private.group_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.handicap_strokes IS NOT DISTINCT FROM OLD.handicap_strokes THEN RETURN NEW; END IF;
  IF NOT private.hold_game(COALESCE(NEW.game_id, OLD.game_id)) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF private.game_is_final(COALESCE(NEW.game_id, OLD.game_id)) THEN PERFORM private.refuse_finished(); END IF;
  IF TG_OP = 'DELETE' AND private.group_played(OLD.id) THEN PERFORM private.refuse_scored(); END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;
DROP TRIGGER IF EXISTS group_lock ON public.play_groups;
CREATE TRIGGER group_lock BEFORE INSERT OR UPDATE OR DELETE ON public.play_groups
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION private.group_lock();

CREATE OR REPLACE FUNCTION private.match_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_sides boolean := TG_OP = 'DELETE';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_sides := (NEW.side_a_player_id, NEW.side_a_group_id, NEW.side_b_player_id, NEW.side_b_group_id)
               IS DISTINCT FROM (OLD.side_a_player_id, OLD.side_a_group_id, OLD.side_b_player_id, OLD.side_b_group_id);
    IF NOT v_sides AND (NEW.status, NEW.result, NEW.margin) IS NOT DISTINCT FROM (OLD.status, OLD.result, OLD.margin) THEN
      RETURN NEW;                       -- its order and its points are free
    END IF;
  END IF;
  IF NOT private.hold_game(COALESCE(NEW.game_id, OLD.game_id)) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF private.game_is_final(COALESCE(NEW.game_id, OLD.game_id)) THEN PERFORM private.refuse_finished(); END IF;
  IF v_sides AND private.match_played(OLD.id) THEN PERFORM private.refuse_scored(); END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;
DROP TRIGGER IF EXISTS match_lock ON public.game_matches;
CREATE TRIGGER match_lock BEFORE INSERT OR UPDATE OR DELETE ON public.game_matches
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION private.match_lock();

CREATE OR REPLACE FUNCTION private.result_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.hold_game(COALESCE(NEW.game_id, OLD.game_id)) THEN RETURN COALESCE(NEW, OLD); END IF;
  IF private.game_is_final(COALESCE(NEW.game_id, OLD.game_id)) THEN PERFORM private.refuse_finished(); END IF;
  RETURN COALESCE(NEW, OLD);
END; $$;
DROP TRIGGER IF EXISTS result_lock ON public.game_results;
CREATE TRIGGER result_lock BEFORE INSERT OR UPDATE OR DELETE ON public.game_results
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION private.result_lock();

-- ── 3. All or nothing ──────────────────────────────────────────────────────
-- Each takes the game's row FOR UPDATE first. A new score takes a share of that row (its foreign key), so a
-- score on its way in is finished before the locks above look for it, and a later one waits.
--
-- save_game_setup and finish_game run as the caller: the policies and the locks above decide, and neither can
-- do anything the caller could not do a row at a time.
--
-- The setup. A key left out is left alone. A list is the whole list: a row in it is added or changed, by id, and
-- one missing from it is removed. Never delete-and-add-again, which is what v1 did: scores belong to a seat here,
-- and go with it. Answers the new version.
CREATE OR REPLACE FUNCTION public.save_game_setup(p_game_id uuid, p_version integer, p_setup jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE g public.games; s jsonb := p_setup; v_on boolean; v_ready boolean;
BEGIN
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id FOR UPDATE;    -- the UPDATE policy: who runs the game
  IF NOT FOUND THEN RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501'; END IF;
  IF g.setup_version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'the setup changed since it was read' USING ERRCODE = '55000', HINT = 'setup_changed';
  END IF;

  UPDATE public.games SET
    name             = CASE WHEN s ? 'name'            THEN s ->> 'name' ELSE name END,
    game_type_id     = CASE WHEN s ? 'gameTypeId'      THEN s ->> 'gameTypeId' ELSE game_type_id END,
    entry_mode       = COALESCE(s ->> 'entryMode', entry_mode),
    config           = CASE WHEN s ? 'config'          THEN COALESCE(NULLIF(s -> 'config', 'null'), '{}') ELSE config END,
    modifiers        = CASE WHEN s ? 'modifiers'       THEN COALESCE(NULLIF(s -> 'modifiers', 'null'), '{}') ELSE modifiers END,
    course_id        = CASE WHEN s ? 'courseId'        THEN (s ->> 'courseId')::uuid ELSE course_id END,
    back_course_id   = CASE WHEN s ? 'backCourseId'    THEN (s ->> 'backCourseId')::uuid ELSE back_course_id END,
    scorecard_schema = CASE WHEN s ? 'scorecardSchema' THEN NULLIF(s -> 'scorecardSchema', 'null') ELSE scorecard_schema END,
    rules_for_today  = CASE WHEN s ? 'rulesForToday'   THEN s ->> 'rulesForToday' ELSE rules_for_today END,
    tee_time         = CASE WHEN s ? 'teeTime'         THEN s ->> 'teeTime' ELSE tee_time END
  WHERE id = p_game_id;

  IF s ? 'groups' THEN
    INSERT INTO public.play_groups (id, game_id, display_name, tee_time, handicap_strokes)
    SELECT n.id, p_game_id, n.name, n."teeTime", n.strokes
      FROM jsonb_to_recordset(s -> 'groups') AS n (id uuid, name text, "teeTime" text, strokes integer)
     WHERE NOT EXISTS (SELECT 1 FROM public.play_groups x WHERE x.id = n.id AND x.game_id = p_game_id);
    UPDATE public.play_groups x SET display_name = n.name, tee_time = n."teeTime", handicap_strokes = n.strokes
      FROM jsonb_to_recordset(s -> 'groups') AS n (id uuid, name text, "teeTime" text, strokes integer)
     WHERE x.id = n.id AND x.game_id = p_game_id
       AND (x.display_name, x.tee_time, x.handicap_strokes) IS DISTINCT FROM (n.name, n."teeTime", n.strokes);
  END IF;

  IF s ? 'players' THEN
    IF EXISTS (SELECT 1 FROM jsonb_to_recordset(s -> 'players') AS n (id uuid, "personId" uuid, "nameId" uuid)
                 JOIN public.game_players x ON x.id = n.id
                WHERE (x.game_id, x.person_id, x.competition_name_id) IS DISTINCT FROM (p_game_id, n."personId", n."nameId")) THEN
      RAISE EXCEPTION 'a seat does not change hands' USING ERRCODE = '55000', HINT = 'key_changed';
    END IF;
    INSERT INTO public.game_players (id, game_id, person_id, competition_name_id, name, account_id, play_group_id, team_id, handicap_strokes, seat)
    SELECT n.id, p_game_id, n."personId", n."nameId", n.name, n."accountId", n."groupId", n."teamId", n.strokes, n.seat
      FROM jsonb_to_recordset(s -> 'players') AS n (id uuid, "personId" uuid, "nameId" uuid, name text, "accountId" uuid,
                                                    "groupId" uuid, "teamId" uuid, strokes integer, seat integer)
     WHERE NOT EXISTS (SELECT 1 FROM public.game_players x WHERE x.id = n.id);
    UPDATE public.game_players x
       SET name = n.name, play_group_id = n."groupId", team_id = n."teamId", handicap_strokes = n.strokes, seat = n.seat
      FROM jsonb_to_recordset(s -> 'players') AS n (id uuid, name text, "groupId" uuid, "teamId" uuid, strokes integer, seat integer)
     WHERE x.id = n.id AND x.game_id = p_game_id
       AND (x.name, x.play_group_id, x.team_id, x.handicap_strokes, x.seat)
           IS DISTINCT FROM (n.name, n."groupId", n."teamId", n.strokes, n.seat);
  END IF;

  IF s ? 'matches' THEN
    INSERT INTO public.game_matches (id, game_id, match_number, display_order, side_a_player_id, side_a_group_id,
                                     side_b_player_id, side_b_group_id, point_value, status)
    SELECT n.id, p_game_id, n.number, COALESCE(n."order", 0), n."aPlayerId", n."aGroupId", n."bPlayerId", n."bGroupId", n.points,
           CASE WHEN g.scoring_enabled THEN 'active' ELSE 'pending' END
      FROM jsonb_to_recordset(s -> 'matches') AS n (id uuid, number integer, "order" integer, "aPlayerId" uuid, "aGroupId" uuid,
                                                    "bPlayerId" uuid, "bGroupId" uuid, points numeric)
     WHERE NOT EXISTS (SELECT 1 FROM public.game_matches x WHERE x.id = n.id AND x.game_id = p_game_id);
    UPDATE public.game_matches x
       SET match_number = n.number, display_order = COALESCE(n."order", 0), side_a_player_id = n."aPlayerId",
           side_a_group_id = n."aGroupId", side_b_player_id = n."bPlayerId", side_b_group_id = n."bGroupId", point_value = n.points
      FROM jsonb_to_recordset(s -> 'matches') AS n (id uuid, number integer, "order" integer, "aPlayerId" uuid, "aGroupId" uuid,
                                                    "bPlayerId" uuid, "bGroupId" uuid, points numeric)
     WHERE x.id = n.id AND x.game_id = p_game_id
       AND (x.match_number, x.display_order, x.side_a_player_id, x.side_a_group_id, x.side_b_player_id, x.side_b_group_id, x.point_value)
           IS DISTINCT FROM (n.number, COALESCE(n."order", 0), n."aPlayerId", n."aGroupId", n."bPlayerId", n."bGroupId", n.points);
    DELETE FROM public.game_matches x
     WHERE x.game_id = p_game_id AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(s -> 'matches') AS n (id uuid) WHERE n.id = x.id);
  END IF;
  -- Players and groups go last, when nothing in the new setup points at them.
  IF s ? 'players' THEN
    DELETE FROM public.game_players x
     WHERE x.game_id = p_game_id AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(s -> 'players') AS n (id uuid) WHERE n.id = x.id);
  END IF;
  IF s ? 'groups' THEN
    DELETE FROM public.play_groups x
     WHERE x.game_id = p_game_id AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(s -> 'groups') AS n (id uuid) WHERE n.id = x.id);
  END IF;

  -- Scoring on or off: scoring_enabled, status and pairings_published_at move together.
  v_on := (s ->> 'scoring')::boolean;
  IF v_on IS DISTINCT FROM g.scoring_enabled AND v_on IS NOT NULL THEN
    IF g.status IN ('complete', 'canceled') THEN RAISE EXCEPTION 'this game is finished' USING ERRCODE = '55000', HINT = 'game_finished'; END IF;
    IF v_on THEN
      SELECT CASE
          WHEN x.game_type_id IS NULL THEN false
          WHEN x.game_type_id = 'gtt_match_play' OR x.competition_format = 'matches' THEN
            EXISTS (SELECT 1 FROM public.game_matches m WHERE m.game_id = x.id)
            AND NOT EXISTS (SELECT 1 FROM public.game_matches m WHERE m.game_id = x.id
                             AND (COALESCE(m.side_a_player_id, m.side_a_group_id) IS NULL OR COALESCE(m.side_b_player_id, m.side_b_group_id) IS NULL))
          WHEN x.game_type_id IN ('gtt_skins', 'gtt_scramble', 'gtt_rack_n_stack') THEN
            EXISTS (SELECT 1 FROM public.game_players p WHERE p.game_id = x.id AND p.play_group_id IS NOT NULL)
          ELSE EXISTS (SELECT 1 FROM public.game_players p WHERE p.game_id = x.id)
        END INTO v_ready FROM public.games x WHERE x.id = p_game_id;
      IF NOT v_ready THEN RAISE EXCEPTION 'this game is not set up' USING ERRCODE = '55000', HINT = 'game_not_ready'; END IF;
      UPDATE public.games SET scoring_enabled = true, status = 'active', pairings_published_at = COALESCE(pairings_published_at, now())
       WHERE id = p_game_id;
      UPDATE public.game_matches SET status = 'active' WHERE game_id = p_game_id AND status = 'pending';
    ELSE
      UPDATE public.games SET scoring_enabled = false, status = 'pending', pairings_published_at = NULL WHERE id = p_game_id;
      UPDATE public.game_matches SET status = 'pending' WHERE game_id = p_game_id AND status = 'active';
    END IF;
  END IF;
  RETURN (SELECT x.setup_version FROM public.games x WHERE x.id = p_game_id);
END; $$;

-- What the results are worked out from, in one value: every score, hole and match result as it stands.
CREATE OR REPLACE FUNCTION public.game_scores_key(p_game_id uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN private.can_see_game(p_game_id) THEN md5(concat_ws('|',
    (SELECT string_agg(concat_ws(',', COALESCE(s.player_id, s.play_group_id), s.unit_label, s.value, s.annotations), ';'
                       ORDER BY COALESCE(s.player_id, s.play_group_id), s.unit_label) FROM public.score_entries s WHERE s.game_id = p_game_id),
    (SELECT string_agg(concat_ws(',', o.match_id, o.hole_number, o.result), ';' ORDER BY o.match_id, o.hole_number)
       FROM public.match_hole_outcomes o WHERE o.game_id = p_game_id),
    (SELECT string_agg(concat_ws(',', k.grouping_id, k.hole_number, k.result, k.winner_player_id), ';' ORDER BY k.grouping_id, k.hole_number)
       FROM public.skins_hole_outcomes k WHERE k.game_id = p_game_id),
    (SELECT string_agg(concat_ws(',', m.id, m.result), ';' ORDER BY m.id) FROM public.game_matches m WHERE m.game_id = p_game_id))) END;
$$;

-- The finish: the results, each match's result, and the status, together. The engine works them out on the
-- server from what it read; if a score or the setup moved since, nothing is written and the server reads again.
CREATE OR REPLACE FUNCTION public.finish_game(p_game_id uuid, p_version integer, p_scores_key text, p_results jsonb,
                                              p_matches jsonb DEFAULT '[]') RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE g public.games;
BEGIN
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id FOR UPDATE;    -- the UPDATE policy: who runs the game
  IF NOT FOUND THEN RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501'; END IF;
  IF g.status = 'canceled' OR (g.status = 'complete' AND NOT g.corrections_open) THEN RAISE EXCEPTION 'this game is finished' USING ERRCODE = '55000', HINT = 'game_finished'; END IF;
  IF NOT g.scoring_enabled THEN RAISE EXCEPTION 'scoring is not on' USING ERRCODE = '55000', HINT = 'game_not_ready'; END IF;
  IF g.setup_version IS DISTINCT FROM p_version THEN
    RAISE EXCEPTION 'the setup changed since it was read' USING ERRCODE = '55000', HINT = 'setup_changed';
  END IF;
  IF public.game_scores_key(p_game_id) IS DISTINCT FROM p_scores_key THEN
    RAISE EXCEPTION 'a score changed since the results were worked out' USING ERRCODE = '55000', HINT = 'scores_changed';
  END IF;
  DELETE FROM public.game_results WHERE game_id = p_game_id;
  INSERT INTO public.game_results (game_id, player_id, play_group_id, team_id, entrant_id, value_kind, raw_score, position, points,
                                   competition_points_earned)
  SELECT p_game_id, r."playerId", r."groupId", r."teamId", r."entrantId", r."valueKind", r."rawScore", r.position, r.points, r."competitionPoints"
    FROM jsonb_to_recordset(p_results) AS r ("playerId" uuid, "groupId" uuid, "teamId" uuid, "entrantId" uuid, "valueKind" text,
                                             "rawScore" numeric, position integer, points numeric, "competitionPoints" numeric);
  UPDATE public.game_matches m SET status = r.status, result = r.result, margin = r.margin
    FROM jsonb_to_recordset(p_matches) AS r (id uuid, status text, result text, margin text)
   WHERE m.id = r.id AND m.game_id = p_game_id;
  UPDATE public.games SET status = 'complete', corrections_open = false WHERE id = p_game_id;
END; $$;

-- Back to before the first score, in every shape a score is stored in, finished or not. The players, the groups
-- and the settings stay. It runs as its owner because nobody may delete a finished game's scores a row at a time.
CREATE OR REPLACE FUNCTION public.reset_game(p_game_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.games x WHERE x.id = p_game_id AND private.can_manage_game(x.id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.game_results        WHERE game_id = p_game_id;
  DELETE FROM public.score_entries       WHERE game_id = p_game_id;
  DELETE FROM public.match_hole_outcomes WHERE game_id = p_game_id;
  DELETE FROM public.skins_hole_outcomes WHERE game_id = p_game_id;
  DELETE FROM public.game_recredits      WHERE game_id = p_game_id;     -- it described a result that is gone
  UPDATE public.pickem_slate_games SET result = NULL WHERE game_id = p_game_id AND result IS NOT NULL;
  UPDATE public.bracket_matches SET winner_entrant_id = NULL WHERE game_id = p_game_id AND winner_entrant_id IS NOT NULL;
  UPDATE public.game_matches m SET result = NULL, margin = NULL, status = CASE WHEN g.scoring_enabled THEN 'active' ELSE 'pending' END
    FROM public.games g WHERE m.game_id = p_game_id AND g.id = p_game_id;
  -- Blank now, so finish_stamps clears started, finished and the credited roster.
  UPDATE public.games SET corrections_open = false,
         status = CASE WHEN status = 'canceled' THEN status WHEN scoring_enabled THEN 'active' ELSE 'pending' END
   WHERE id = p_game_id;
END; $$;

-- ── 4. Taken off, or gone (D49) ────────────────────────────────────────────
-- Their seats in games still to be finished: one with a score stays, on their name; one without goes. It never
-- refuses, so nobody is stuck on a trip because of a score. In the trip, in the competition, or (neither named)
-- everywhere in the crew.
CREATE OR REPLACE FUNCTION private.vacate_seats(p_person_id uuid, p_trip_id uuid, p_competition_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_game uuid; v_seat uuid;
BEGIN
  FOR v_game IN
    SELECT g.id FROM public.games g
     WHERE g.id IN (SELECT gp.game_id FROM public.game_players gp WHERE gp.person_id = p_person_id)
       AND g.status IN ('pending', 'active')
       AND (p_trip_id IS NULL OR g.trip_id = p_trip_id) AND (p_competition_id IS NULL OR g.competition_id = p_competition_id)
     ORDER BY g.id FOR UPDATE                           -- waits for a score on its way in, as in section 3
  LOOP
    SELECT gp.id INTO v_seat FROM public.game_players gp WHERE gp.game_id = v_game AND gp.person_id = p_person_id;
    CONTINUE WHEN v_seat IS NULL OR private.seat_played(v_seat);
    DELETE FROM public.pickem_picks WHERE game_id = v_game AND player_id = v_seat;
    DELETE FROM public.game_players WHERE id = v_seat;
  END LOOP;
END; $$;

CREATE OR REPLACE FUNCTION private.seats_vacated() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Not when the trip or the competition is itself being deleted: its games are dealt with there.
  IF TG_TABLE_NAME = 'trip_people' THEN
    IF EXISTS (SELECT 1 FROM public.trips t WHERE t.id = OLD.trip_id) THEN
      PERFORM private.vacate_seats(OLD.person_id, OLD.trip_id, NULL);
    END IF;
  ELSIF TG_TABLE_NAME = 'competition_people' THEN
    IF EXISTS (SELECT 1 FROM public.competitions c WHERE c.id = OLD.competition_id) THEN
      PERFORM private.vacate_seats(OLD.person_id, NULL, OLD.competition_id);
    END IF;
  ELSE
    PERFORM private.vacate_seats(OLD.id, NULL, NULL);
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS seats_vacated ON public.trip_people;
CREATE TRIGGER seats_vacated AFTER DELETE ON public.trip_people
  FOR EACH ROW EXECUTE FUNCTION private.seats_vacated();
DROP TRIGGER IF EXISTS seats_vacated ON public.competition_people;
CREATE TRIGGER seats_vacated AFTER DELETE ON public.competition_people
  FOR EACH ROW EXECUTE FUNCTION private.seats_vacated();
DROP TRIGGER IF EXISTS seats_vacated ON public.people;
CREATE TRIGGER seats_vacated AFTER UPDATE OF state ON public.people
  FOR EACH ROW WHEN (NEW.state = 'former' AND OLD.state <> 'former') EXECUTE FUNCTION private.seats_vacated();

-- As in 002, but an invited person's unplayed seats go before asking whether they have any results: with none
-- left they are deleted, not kept by name.
CREATE OR REPLACE FUNCTION public.remove_person(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people; v_has_results boolean;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;
  IF NOT FOUND OR p.state = 'former'
     OR NOT (private.is_crew_admin(p.crew_id) OR COALESCE(p.account_id = (SELECT auth.uid()), false)) THEN
    -- (COALESCE: a person with no login has a NULL account_id, and NOT (false OR NULL) is not true. Without it
    -- any member could remove any invited person; found by a check in draft 10.)
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.crews c WHERE c.id = p.crew_id FOR NO KEY UPDATE;
  IF p.state <> 'member' THEN PERFORM private.vacate_seats(p.id, NULL, NULL); END IF;
  v_has_results := EXISTS (SELECT 1 FROM public.game_players x WHERE x.person_id = p.id)
                OR EXISTS (SELECT 1 FROM public.game_credited_roster x WHERE x.person_id = p.id)
                OR EXISTS (SELECT 1 FROM public.game_recredits x WHERE x.person_id = p.id);
  IF p.state <> 'member' AND NOT v_has_results THEN
    DELETE FROM public.people WHERE id = p.id;          -- everything that hangs off them goes by cascade
    RETURN;
  END IF;
  DELETE FROM public.trip_people tp USING public.trips t
   WHERE tp.person_id = p.id AND t.id = tp.trip_id AND (t.end_date IS NULL OR t.end_date >= current_date);
  DELETE FROM public.competition_organizers WHERE person_id = p.id;
  DELETE FROM public.game_organizers WHERE person_id = p.id;
  UPDATE public.team_members SET is_captain = false WHERE person_id = p.id;
  DELETE FROM public.person_contacts WHERE person_id = p.id;
  DELETE FROM public.invites WHERE person_id = p.id;
  UPDATE public.people
     SET account_id = NULL, state = 'former', role = 'member', left_at = now()
   WHERE id = p.id;                               -- keep_one_admin refuses this for the last admin, at commit
END; $$;

-- ── 5. The course service's daily count (#1742) ────────────────────────────
-- Any login could run it, and use up the day's searches for everyone. golfApiCap.ts asks with the service key.
REVOKE EXECUTE ON FUNCTION public.record_api_call(text, integer) FROM authenticated;

-- ── Who may execute the new ones ───────────────────────────────────────────
REVOKE ALL ON FUNCTION
  private.setup_version_moves(), private.setup_part_changed(), private.setup_match_changed(), private.group_played(uuid),
  private.seat_played(uuid), private.match_played(uuid), private.game_is_final(uuid), private.hold_game(uuid), private.refuse_finished(),
  private.refuse_scored(), private.game_lock(), private.seat_lock(), private.group_lock(), private.match_lock(),
  private.result_lock(), private.vacate_seats(uuid, uuid, uuid), private.seats_vacated(),
  public.save_game_setup(uuid, integer, jsonb), public.game_scores_key(uuid),
  public.finish_game(uuid, integer, text, jsonb, jsonb), public.reset_game(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.save_game_setup(uuid, integer, jsonb), public.game_scores_key(uuid),
  public.finish_game(uuid, integer, text, jsonb, jsonb), public.reset_game(uuid)
  TO authenticated, service_role;

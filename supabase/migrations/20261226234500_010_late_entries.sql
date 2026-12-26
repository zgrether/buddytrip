-- An older entry never replaces a newer one for the same cell, however late it arrives (P1-28, #1795).
--
-- A score is sent again when its first try is lost, and a slow first try can land after its own correction. Until
-- now the last one to arrive won. Now each entry carries the time it was made, and the newest entry wins:
--
--   1. `entered_at` on the three tables people score in. A write no newer than what is stored changes no row, so
--      it sends no live update and queues no standings.
--   2. A clear is an entry too. The row goes, so an empty cell is empty to everything that asks, and its time stays
--      in `cleared_cells`, where a late score finds it.
--   3. A reset carries its time: what was entered after it stays, what arrives from before it is refused, and the
--      same reset again does nothing.
--   4. A time more than a minute ahead of ours is refused (`clock_ahead`), or it would hold a cell until then.
--
-- As in 003, the rules bind a statement a login makes itself: WHEN (current_user = 'authenticated'). Additive: the
-- code on `main`, which sends no time, saves as before, and each save counts as made when it arrives. Taking DELETE
-- on the three tables away from logins waits until no code uses it.

-- ── 1. When each entry was made ────────────────────────────────────────────
ALTER TABLE public.score_entries       ADD COLUMN IF NOT EXISTS entered_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.match_hole_outcomes ADD COLUMN IF NOT EXISTS entered_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.skins_hole_outcomes ADD COLUMN IF NOT EXISTS entered_at timestamptz NOT NULL DEFAULT now();
GRANT INSERT (entered_at), UPDATE (entered_at) ON TABLE public.score_entries       TO authenticated;
GRANT INSERT (entered_at), UPDATE (entered_at) ON TABLE public.match_hole_outcomes TO authenticated;
GRANT INSERT (entered_at), UPDATE (entered_at) ON TABLE public.skins_hole_outcomes TO authenticated;

-- ── 2. What was cleared, and when ──────────────────────────────────────────
-- One row per cell, with the ids and the label its score had; a row with none of them is the whole game's reset.
-- It is not a score: nothing that asks whether a game was played reads it. A player, match or group takes its own
-- rows with it.
CREATE TABLE IF NOT EXISTS public.cleared_cells (
  game_id       uuid NOT NULL REFERENCES public.games (id) ON DELETE CASCADE,
  player_id     uuid,
  play_group_id uuid,
  match_id      uuid,
  grouping_id   uuid,
  unit_label    text CHECK (char_length(unit_label) <= 64),
  cleared_at    timestamptz NOT NULL,
  FOREIGN KEY (player_id, game_id)     REFERENCES public.game_players (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (play_group_id, game_id) REFERENCES public.play_groups (id, game_id)  ON DELETE CASCADE,
  FOREIGN KEY (match_id, game_id)      REFERENCES public.game_matches (id, game_id) ON DELETE CASCADE,
  FOREIGN KEY (grouping_id, game_id)   REFERENCES public.play_groups (id, game_id)  ON DELETE CASCADE,
  CONSTRAINT cleared_cells_one UNIQUE NULLS NOT DISTINCT (game_id, player_id, play_group_id, match_id, grouping_id, unit_label),
  CONSTRAINT cleared_cells_cell_or_game CHECK (num_nonnulls(player_id, play_group_id, match_id, grouping_id) = num_nonnulls(unit_label))
);
ALTER TABLE public.cleared_cells ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cleared_cells FROM anon, authenticated;
GRANT SELECT ON TABLE public.cleared_cells TO authenticated;      -- written by the functions below
GRANT ALL ON TABLE public.cleared_cells TO service_role;
DROP POLICY IF EXISTS cleared_cells_select ON public.cleared_cells;
CREATE POLICY cleared_cells_select ON public.cleared_cells FOR SELECT TO authenticated
  USING (game_id IN (SELECT private.visible_game_ids()));

-- ── 3. The newest entry wins ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.check_entry_time(p_entered_at timestamptz) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF p_entered_at > clock_timestamp() + interval '1 minute' THEN
    RAISE EXCEPTION 'that time is ahead of the server''s' USING ERRCODE = '55000', HINT = 'clock_ahead';
  END IF;
END; $$;

-- One save or clear of a cell at a time, and none while the game is being reset (it holds the game FOR UPDATE).
-- The cells share 256 locks: a request that saves a thousand cells must not use up the server's lock table.
CREATE OR REPLACE FUNCTION private.hold_cell(p_game_id uuid, p_of uuid, p_unit text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.games g WHERE g.id = p_game_id FOR KEY SHARE;
  PERFORM pg_advisory_xact_lock(1010, hashtext(p_of || ':' || p_unit) & 255);
END; $$;

-- An upsert passes here twice: as the row it would add, against the clears, and as the change to the row that is
-- there. Returning NULL drops the write with no error; the app reads what is stored and tells the phone.
CREATE OR REPLACE FUNCTION private.entry_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n jsonb; v_player uuid; v_group uuid; v_match uuid; v_grouping uuid; v_unit text;
BEGIN
  PERFORM private.check_entry_time(NEW.entered_at);
  IF TG_OP = 'UPDATE' THEN
    RETURN CASE WHEN NEW.entered_at <= OLD.entered_at THEN NULL ELSE NEW END;
  END IF;
  n := to_jsonb(NEW);
  v_player := n ->> 'player_id'; v_group := n ->> 'play_group_id'; v_match := n ->> 'match_id'; v_grouping := n ->> 'grouping_id';
  v_unit := COALESCE(n ->> 'unit_label', n ->> 'hole_number');
  PERFORM private.hold_cell(NEW.game_id, COALESCE(v_player, v_group, v_match, v_grouping), v_unit);
  IF EXISTS (SELECT 1 FROM public.cleared_cells c
              WHERE c.game_id = NEW.game_id AND c.cleared_at >= NEW.entered_at
                AND (c.unit_label IS NULL
                     OR (c.unit_label = v_unit AND (c.player_id = v_player OR c.play_group_id = v_group
                                                    OR c.match_id = v_match OR c.grouping_id = v_grouping))))
     AND private.can_see_game(NEW.game_id) THEN          -- anyone else goes on to the policy, which refuses them
    RETURN NULL;
  END IF;
  RETURN NEW;
END; $$;

-- A change that sends no time was made now.
CREATE OR REPLACE FUNCTION private.entry_stamp() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c_not_entry CONSTANT text[] := ARRAY['id', 'submitted_by', 'submitted_at'];
BEGIN
  IF NEW.entered_at = OLD.entered_at AND (to_jsonb(NEW) - c_not_entry) IS DISTINCT FROM (to_jsonb(OLD) - c_not_entry) THEN
    NEW.entered_at := GREATEST(clock_timestamp(), OLD.entered_at + interval '1 microsecond');
  END IF;
  RETURN NEW;
END; $$;

-- Triggers fire in the order of their names: these come before keep_keys and set_submitter.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['score_entries', 'match_hole_outcomes', 'skins_hole_outcomes'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS entry_order_ins ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS entry_order_upd ON public.%I', t);
    EXECUTE format('DROP TRIGGER IF EXISTS entry_stamp ON public.%I', t);
    EXECUTE format('CREATE TRIGGER entry_order_ins BEFORE INSERT ON public.%I
                    FOR EACH ROW WHEN (current_user = ''authenticated'') EXECUTE FUNCTION private.entry_order()', t);
    EXECUTE format('CREATE TRIGGER entry_order_upd BEFORE UPDATE OF entered_at ON public.%I
                    FOR EACH ROW WHEN (current_user = ''authenticated'') EXECUTE FUNCTION private.entry_order()', t);
    EXECUTE format('CREATE TRIGGER entry_stamp BEFORE UPDATE ON public.%I
                    FOR EACH ROW WHEN (current_user = ''authenticated'') EXECUTE FUNCTION private.entry_stamp()', t);
  END LOOP;
END $$;

-- ── 4. Clearing a cell ─────────────────────────────────────────────────────
-- Whoever may score the cell may clear it. Exactly one of the four ids says whose cell it is.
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

-- ── 5. A reset carries its time (reverses 003's reset_game, which took none) ───────────────────────────────
DROP FUNCTION IF EXISTS public.reset_game(uuid);
CREATE OR REPLACE FUNCTION public.reset_game(p_game_id uuid, p_entered_at timestamptz DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g public.games; v_at timestamptz := COALESCE(p_entered_at, clock_timestamp());
BEGIN
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id AND private.can_manage_game(x.id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501'; END IF;
  PERFORM private.check_entry_time(v_at);
  -- The same reset again, or an older one: it has been done, and what came since is not its to touch.
  IF EXISTS (SELECT 1 FROM public.cleared_cells c WHERE c.game_id = p_game_id AND c.unit_label IS NULL AND c.cleared_at >= v_at) THEN RETURN; END IF;
  -- Finished after this reset was asked for: its result counts scores the reset would leave.
  IF g.status = 'complete' AND g.finished_at > v_at THEN
    RAISE EXCEPTION 'the game was finished since' USING ERRCODE = '55000', HINT = 'setup_changed';
  END IF;
  DELETE FROM public.cleared_cells WHERE game_id = p_game_id AND cleared_at <= v_at;    -- the reset answers for them
  INSERT INTO public.cleared_cells (game_id, cleared_at) VALUES (p_game_id, v_at);
  DELETE FROM public.game_results        WHERE game_id = p_game_id;
  DELETE FROM public.score_entries       WHERE game_id = p_game_id AND entered_at <= v_at;
  DELETE FROM public.match_hole_outcomes WHERE game_id = p_game_id AND entered_at <= v_at;
  DELETE FROM public.skins_hole_outcomes WHERE game_id = p_game_id AND entered_at <= v_at;
  DELETE FROM public.game_recredits      WHERE game_id = p_game_id;     -- it described a result that is gone
  UPDATE public.pickem_slate_games SET result = NULL WHERE game_id = p_game_id AND result IS NOT NULL;
  UPDATE public.bracket_matches SET winner_entrant_id = NULL WHERE game_id = p_game_id AND winner_entrant_id IS NOT NULL;
  UPDATE public.game_matches m SET result = NULL, margin = NULL, status = CASE WHEN g.scoring_enabled THEN 'active' ELSE 'pending' END
   WHERE m.game_id = p_game_id;
  -- Blank now, unless something newer came in, so finish_stamps clears started, finished and the credited roster.
  UPDATE public.games SET corrections_open = false,
         status = CASE WHEN status = 'canceled' THEN status WHEN scoring_enabled THEN 'active' ELSE 'pending' END
   WHERE id = p_game_id;
END; $$;

-- ── 6. A score's live message says when it was entered, and a clear's when it was cleared ─────────────────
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
      FROM changed c GROUP BY c.game_id
  LOOP
    PERFORM realtime.send(
      jsonb_build_object('gameId', r.game_id, 'kind', CASE WHEN r.cells IS NULL THEN 'refetch' ELSE 'scores' END,
                         'cells', r.cells),
      'changed', 'game:' || r.game_id, true);
  END LOOP;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;     -- a failed send never undoes the write
END; $$;

-- ── Who may call what ──────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION private.check_entry_time(timestamptz), private.hold_cell(uuid, uuid, text), private.entry_order(),
  private.entry_stamp(), public.clear_entry(uuid, text, timestamptz, uuid, uuid, uuid, uuid), public.reset_game(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.clear_entry(uuid, text, timestamptz, uuid, uuid, uuid, uuid), public.reset_game(uuid, timestamptz)
  TO authenticated, service_role;

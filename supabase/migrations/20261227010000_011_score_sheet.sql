-- What the score sheet needs (P2-04, GAME_LOOP.md section 6).
--
--   1. `games.sheet`: which of the app's sheets a game was started from.
--   2. `remove_player`: takes someone out of a game that has scores, theirs included, before it is finished.
--   3. No login deletes a score row directly (#1799). `clear_entry`, `reset_game` and `remove_player` do it.

-- ── 1. The sheet ───────────────────────────────────────────────────────────
-- The name of a definition in src/lib/sheets/library.ts, and null for golf. No CHECK: a new sheet is a change to
-- the app alone. The game keeps its own copy of the rules in `config`, so this only says where they came from, and
-- a login sets it once, when it makes the game.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS sheet text;
GRANT INSERT (sheet) ON TABLE public.games TO authenticated;

-- ── 2. Taking a player out ─────────────────────────────────────────────────
-- save_game_setup never removes a seat that has scores, since a list that is out of date could take someone's by
-- accident. This names one player. Their scores and what was cleared of them go with the seat, together.
-- It runs as its owner, so 003's locks don't apply and the checks are here. Asked twice, the second does nothing.
-- Answers the setup's new version, so the screen that asked can go on saving.
--
-- What isn't theirs alone stays: a match with a hole in it, or a group's scores, is refused as the locks refuse it.
CREATE OR REPLACE FUNCTION public.remove_player(p_game_id uuid, p_player_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g public.games;
BEGIN
  -- A score on its way in has a share of this row: it lands first and goes too, or waits and finds no player.
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id AND private.can_manage_game(x.id) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not an organizer of this game' USING ERRCODE = '42501'; END IF;
  IF g.status IN ('complete', 'canceled') THEN PERFORM private.refuse_finished(); END IF;      -- open for corrections too
  DELETE FROM public.score_entries WHERE game_id = p_game_id AND player_id = p_player_id;
  IF EXISTS (SELECT 1 FROM public.game_players p WHERE p.id = p_player_id AND p.game_id = p_game_id AND private.seat_played(p.id)) THEN
    PERFORM private.refuse_scored();
  END IF;
  DELETE FROM public.game_players WHERE id = p_player_id AND game_id = p_game_id;
  RETURN (SELECT x.setup_version FROM public.games x WHERE x.id = p_game_id);
END; $$;
REVOKE ALL ON FUNCTION public.remove_player(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_player(uuid, uuid) TO authenticated, service_role;

-- ── 3. Scores are cleared, never deleted, by a login ───────────────────────
-- A row deleted directly leaves nothing in `cleared_cells`, so an older score arriving late would come back, which
-- 010 exists to prevent. v1's `scores`, `matchOutcomes` and `skinsOutcomes` routers still delete this way. They
-- serve v1's trip screens, which don't run on this database, and go with them. The DELETE policies stay as a
-- second line, should the grant ever come back.
REVOKE DELETE ON TABLE public.score_entries, public.match_hole_outcomes, public.skins_hole_outcomes FROM authenticated;

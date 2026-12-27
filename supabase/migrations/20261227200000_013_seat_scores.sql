-- Everyone playing a score sheet game keeps score for everyone (P2-10, Zach's look, 27 Dec).
--
-- Replaces the baseline's `private.score_access` (001) with one more way to 'any': the game was started from a
-- score sheet, is in no competition and on no trip, and the caller has a seat in it. The seat is found through
-- `me_in`, so it counts only while its person is a current member of the crew. A member without a seat still
-- gets 'own', which holds nothing for them. A game in a competition or on a trip keeps its `entry_policy`, and
-- golf keeps its own units until Part D.
--
-- Entering, changing and clearing all ask this. Finishing, settings, removing players and deleting ask
-- `can_manage_game`, which doesn't change.
CREATE OR REPLACE FUNCTION private.score_access(p_game_id uuid, OUT access text, OUT person_id uuid, OUT game_type_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE g record; v_open boolean; v_shared boolean;
BEGIN
  access := 'no';
  SELECT gm.id, gm.crew_id, gm.trip_id, gm.competition_id, gm.owner_account_id, gm.game_type_id,
         gm.scoring_enabled, gm.status, gm.corrections_open, gm.sheet
    INTO g FROM public.games gm WHERE gm.id = p_game_id;
  IF NOT FOUND OR NOT g.scoring_enabled OR g.status = 'canceled'
     OR (g.status = 'complete' AND NOT g.corrections_open) THEN RETURN; END IF;
  IF NOT private.can_see_game_row(g.crew_id, g.trip_id, g.competition_id, g.owner_account_id) THEN RETURN; END IF;
  game_type_id := g.game_type_id;
  IF private.can_manage_game_row(g.id, g.crew_id, g.trip_id, g.competition_id, g.owner_account_id) THEN
    access := 'any'; RETURN;
  END IF;
  SELECT CASE WHEN g.competition_id IS NOT NULL
              THEN (SELECT c.entry_policy = 'open' FROM public.competitions c WHERE c.id = g.competition_id)
              WHEN g.trip_id IS NOT NULL
              THEN (SELECT t.entry_policy = 'open' FROM public.trips t WHERE t.id = g.trip_id)
              ELSE false END INTO v_open;
  IF v_open THEN access := 'any'; RETURN; END IF;
  SELECT m.person_id INTO person_id FROM private.me_in(g.crew_id) m;
  IF person_id IS NULL THEN RETURN; END IF;
  v_shared := g.sheet IS NOT NULL AND g.competition_id IS NULL AND g.trip_id IS NULL
    AND EXISTS (SELECT 1 FROM public.game_players me WHERE me.game_id = g.id AND me.person_id = score_access.person_id);
  access := CASE WHEN v_shared THEN 'any' ELSE 'own' END;
END; $$;

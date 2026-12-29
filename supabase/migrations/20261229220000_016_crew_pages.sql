-- The Crews tab, a crew's page and New crew (P3-02, P3-13; CREW_PAGES.md, part 2).
--
--   1. `counted_seats`: which finished games count, for whom, and who won. One rule for a crew's Stats and, later,
--      Your games (P4-14). `crew_stats`: played, won and rounds of golf for each person in a crew.
--   2. `crew_but_one`: the crew that has everyone in a game but one. It and `crew_for_game` ask one function.
--   3. `make_crew`: a crew and its people in one step, with no game. `create_crew` and `create_crew_from_game` use
--      the same parts.
--   4. The email check, for someone making a crew with no game.
--   5. `my_crews`: the Crews tab's list.
--
-- Additive: the code on `main` works before and after this.

-- ── 1. Stats ───────────────────────────────────────────────────────────────
-- One row for each player with a result, in those of these games that count: finished, and played by more than one.
-- A score sheet has a winner: whoever's result is first, all of them in a tie, and both of a pair. A round of golf
-- is only a round played, whatever the format (Zach, 29 Dec). Anything else isn't counted yet.
--
-- It answers about any game it's given, so no client can call it: the caller picks the games.
CREATE OR REPLACE FUNCTION private.counted_seats(p_games uuid[])
RETURNS TABLE (game_id uuid, player_id uuid, person_id uuid, golf boolean, won boolean, finished_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' ROWS 1000 AS $$
  SELECT s.game_id, s.player_id, s.person_id, s.golf, s.first AND NOT s.golf, s.finished_at
    FROM (SELECT g.id AS game_id, gp.id AS player_id, gp.person_id, g.sheet IS NULL AS golf, g.finished_at,
                 COALESCE(COALESCE(mine.position, pair.position) = 1, false) AS first,
                 count(*) OVER (PARTITION BY g.id) AS players
            FROM public.games g
            JOIN public.game_players gp ON gp.game_id = g.id
            LEFT JOIN public.game_results mine ON mine.game_id = g.id AND mine.player_id = gp.id
            LEFT JOIN public.game_results pair ON pair.game_id = g.id AND pair.play_group_id = gp.play_group_id
           WHERE g.id = ANY (p_games) AND g.status = 'complete'
             AND (g.sheet IS NOT NULL OR g.game_type_id IN ('gtt_stroke_play', 'gtt_match_play', 'gtt_skins'))
             AND (mine.id IS NOT NULL OR pair.id IS NOT NULL)) s
   WHERE s.players > 1;
$$;

-- For a member. The crew's own games: a trip's and a competition's are seen by their own people only (D44).
-- Someone who has left is still in it, by name, or the wins wouldn't add up. A guest isn't.
CREATE OR REPLACE FUNCTION public.crew_stats(p_crew_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_crew_id IS NULL OR p_crew_id NOT IN (SELECT private.my_crew_ids()) THEN
    RAISE EXCEPTION 'not in this crew' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH seats AS MATERIALIZED (
      SELECT * FROM private.counted_seats(ARRAY(
        SELECT g.id FROM public.games g
         WHERE g.crew_id = p_crew_id AND g.trip_id IS NULL AND g.competition_id IS NULL))
    ), played AS (
      SELECT s.game_id, s.golf, min(s.finished_at) AS finished_at FROM seats s GROUP BY s.game_id, s.golf
    ), each AS (
      SELECT s.person_id, count(*) FILTER (WHERE NOT s.golf) AS played, count(*) FILTER (WHERE s.won) AS won,
             count(*) FILTER (WHERE s.golf) AS rounds
        FROM seats s GROUP BY s.person_id
    )
    SELECT jsonb_build_object(
      'games', (SELECT count(*) FROM played g WHERE NOT g.golf),
      'rounds', (SELECT count(*) FROM played g WHERE g.golf),
      'since', (SELECT min(g.finished_at) FROM played g),
      'people', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'state', p.state,
                                                              'played', e.played, 'won', e.won, 'rounds', e.rounds)
                                           ORDER BY e.won DESC, e.played DESC, p.name, p.id)
                            FROM each e JOIN public.people p ON p.id = e.person_id), '[]'::jsonb)));
END; $$;

-- ── 2. Everyone but one ────────────────────────────────────────────────────
-- 015's `crew_for_game`, for a crew that is p_short people short: 0 is everyone, 1 is everyone but one.
--
-- Nothing unless exactly one of the crews the caller is a member of now fits: one person there for every typed name
-- but p_short of them. Capitals and spaces at the ends don't count. Looks at the people in those crews only: never
-- at a crew's name, or at a crew the caller isn't in.
--
-- One short, two of the crew must have played, or any game of two would fit every crew the caller is in (Zach,
-- 29 Dec). And a crew that has everyone is asked about first.
CREATE OR REPLACE FUNCTION private.crew_that_fits(p_game_id uuid, p_short integer) RETURNS TABLE (crew_id uuid, player_id uuid, person_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE v_me uuid := (SELECT auth.uid()); v_playing boolean; v_names integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.games g WHERE g.id = p_game_id AND g.owner_account_id = v_me AND NOT g.crew_declined) THEN
    RETURN;
  END IF;
  SELECT COALESCE(bool_or(gp.account_id = v_me), false), count(*) FILTER (WHERE gp.account_id IS DISTINCT FROM v_me)
    INTO v_playing, v_names FROM public.game_players gp WHERE gp.game_id = p_game_id;
  IF p_short > 0 AND v_names - p_short + v_playing::integer < 2 THEN RETURN; END IF;
  RETURN QUERY
  WITH names AS (
    SELECT gp.id, lower(btrim(gp.name)) AS name FROM public.game_players gp
     WHERE gp.game_id = p_game_id AND gp.account_id IS DISTINCT FROM v_me
  ), found AS (
    SELECT m.crew_id, n.id AS player_id, min(p.id::text)::uuid AS person_id, count(*) AS people
      FROM private.my_people() m
      JOIN public.people p ON p.crew_id = m.crew_id AND p.state IN ('member', 'pending') AND NOT (v_playing AND p.id = m.person_id)
      JOIN names n ON n.name = lower(btrim(p.name))
     WHERE NOT m.crew_archived
     GROUP BY m.crew_id, n.id
  ), fits AS (
    SELECT f.crew_id FROM found f GROUP BY f.crew_id
    HAVING max(f.people) = 1 AND count(DISTINCT f.person_id) = v_names - p_short
  )
  SELECT f.crew_id, f.player_id, f.person_id FROM found f
   WHERE f.crew_id IN (SELECT fits.crew_id FROM fits) AND (SELECT count(*) FROM fits) = 1
     AND (p_short = 0 OR NOT EXISTS (SELECT 1 FROM found a GROUP BY a.crew_id HAVING count(*) = v_names));
END; $$;

CREATE OR REPLACE FUNCTION public.crew_for_game(p_game_id uuid) RETURNS TABLE (crew_id uuid, player_id uuid, person_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM private.crew_that_fits(p_game_id, 0);
$$;

-- "Add it to Mom, Dad & me? Steve stays a guest." The player with no row is Steve.
CREATE OR REPLACE FUNCTION public.crew_but_one(p_game_id uuid) RETURNS TABLE (crew_id uuid, player_id uuid, person_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM private.crew_that_fits(p_game_id, 1);
$$;

-- ── 3. A new crew, with its people ─────────────────────────────────────────
-- p_people: [{id, name, email, role}]. Everyone is invited, an email with an account like any other: they join by
-- tapping Join (Zach, 28 Dec). No email is sent. `add_person` refuses anyone who isn't the crew's admin. Answers
-- [{id, personId}] for those who came with an id: the seat they take over.
CREATE OR REPLACE FUNCTION private.add_people(p_crew_id uuid, p_people jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_person uuid; v_seats jsonb := '[]'; r record;
BEGIN
  FOR r IN SELECT * FROM jsonb_to_recordset(p_people) AS x (id uuid, name text, email text, role text) LOOP
    v_person := public.add_person(p_crew_id, r.name, r.email);
    IF r.role = 'admin' THEN UPDATE public.people SET role = 'admin' WHERE id = v_person; END IF;
    IF r.id IS NOT NULL THEN v_seats := v_seats || jsonb_build_object('id', r.id, 'personId', v_person); END IF;
  END LOOP;
  RETURN v_seats;
END; $$;

-- The crew and everyone in it are saved together or not at all. The phone makes the crew's id, so a lost reply sent
-- again finds the crew it already made. Whoever makes a crew is its first admin.
CREATE OR REPLACE FUNCTION public.make_crew(p_crew_id uuid, p_name text, p_color text, p_mark text, p_people jsonb DEFAULT '[]')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me) THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  -- Two at once: the second waits here for the first.
  INSERT INTO public.crews (id, name, color, mark) VALUES (p_crew_id, p_name, p_color, p_mark) ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    IF p_crew_id IN (SELECT private.my_crew_ids()) THEN RETURN p_crew_id; END IF;
    RAISE EXCEPTION 'not your crew' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.people (crew_id, account_id, name, state, role)
  SELECT p_crew_id, a.id, a.display_name, 'member', 'admin' FROM public.accounts a WHERE a.id = v_me;
  PERFORM private.add_people(p_crew_id, p_people);
  RETURN p_crew_id;
END; $$;

-- Replaces 004's: a crew with nobody in it yet but its maker.
CREATE OR REPLACE FUNCTION public.create_crew(p_name text, p_color text DEFAULT 'default', p_mark text DEFAULT 'pmdf')
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.make_crew(gen_random_uuid(), p_name, p_color, p_mark);
$$;

-- Replaces 015's. Sent twice, or for a game that has a crew: answers that crew.
CREATE OR REPLACE FUNCTION public.create_crew_from_game(p_game_id uuid, p_name text, p_color text, p_mark text,
  p_people jsonb DEFAULT '[]') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid; v_person uuid; v_seats jsonb;
BEGIN
  v_crew := private.hold_my_loose_game(p_game_id);
  IF v_crew IS NOT NULL THEN RETURN v_crew; END IF;
  v_crew := public.create_crew(p_name, p_color, p_mark);
  v_seats := private.add_people(v_crew, p_people);
  SELECT m.person_id INTO v_person FROM private.my_people() m WHERE m.crew_id = v_crew;
  PERFORM private.give_game_crew(p_game_id, v_crew, v_person, v_seats);
  RETURN v_crew;
END; $$;

-- ── 4. Does an email have an account ───────────────────────────────────────
-- 015's check, for someone making a crew with no game: there is nothing to be the owner of yet. Our server's only,
-- and it shares the sixty an hour.
CREATE OR REPLACE FUNCTION public.email_has_account_for_new_crew(p_asker uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = p_asker) THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501';
  END IF;
  RETURN private.look_up_account(p_asker, p_email);
END; $$;

-- ── 5. The Crews tab ───────────────────────────────────────────────────────
-- Every crew the caller is a member of, last played first; one that hasn't played goes by the day it was made.
-- `people` counts everyone in it, the caller and the invited too; `others` is the first three besides them, by name.
-- `played_at` is empty until the crew has played a game of its own. One on a trip or in a competition doesn't show
-- here, or it would tell members who aren't in it (D44).
CREATE OR REPLACE FUNCTION public.my_crews()
RETURNS TABLE (id uuid, name text, color text, mark text, archived_at timestamptz, my_person_id uuid, my_role text,
               people integer, others text[], played_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
#variable_conflict use_column
BEGIN RETURN QUERY
  SELECT c.id, c.name, c.color, c.mark, c.archived_at, m.person_id, CASE WHEN m.is_admin THEN 'admin' ELSE 'member' END,
         (SELECT count(*) FROM public.people p WHERE p.crew_id = c.id AND p.state IN ('member', 'pending'))::integer,
         ARRAY(SELECT p.name FROM public.people p
                WHERE p.crew_id = c.id AND p.state IN ('member', 'pending') AND p.id <> m.person_id ORDER BY p.name, p.id LIMIT 3),
         last.played_at
    FROM private.my_people() m
    JOIN public.crews c ON c.id = m.crew_id
    CROSS JOIN LATERAL (
      SELECT max(COALESCE(g.finished_at, g.started_at)) AS played_at FROM public.games g
       WHERE g.crew_id = c.id AND g.trip_id IS NULL AND g.competition_id IS NULL AND g.status IN ('active', 'complete')) last
   ORDER BY COALESCE(last.played_at, c.created_at) DESC, c.id;
END; $$;

-- ── Who may call what ──────────────────────────────────────────────────────
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'private.counted_seats(uuid[])', 'public.crew_stats(uuid)', 'private.crew_that_fits(uuid, integer)',
    'public.crew_but_one(uuid)', 'private.add_people(uuid, jsonb)', 'public.make_crew(uuid, text, text, text, jsonb)',
    'public.email_has_account_for_new_crew(uuid, text)', 'public.my_crews()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.crew_stats(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crew_but_one(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.make_crew(uuid, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_crews() TO authenticated;
GRANT EXECUTE ON FUNCTION public.email_has_account_for_new_crew(uuid, text) TO service_role;

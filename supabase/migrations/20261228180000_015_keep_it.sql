-- Keeping a game (P2-07, P2-08; GAME_LOOP.md, Part C).
--
--   1. `accounts.named_at`: when someone chose their name. Empty means the name is still a guess from sign-up.
--   2. `save_free_sheet`: the sheet someone kept while signed out becomes their game, once.
--   3. `put_game_in_crew` and `create_crew_from_game`: a game with no crew gets one.
--   4. `crew_for_game`: the one crew of mine that everyone in a game is in. `games.crew_declined`: Not now.
--   5. The email check, for someone making a crew from a game.
--   6. Who may sign up while sign-ups are being tested.
--
-- Additive: the code on `main` works before and after this.

-- ── 1. A name someone chose ────────────────────────────────────────────────
-- handle_new_user names an account from Google, or from the first part of its email. Neither was chosen, so the app
-- asks. Any change to the name by any route is a choice, the same name again included.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'accounts' AND column_name = 'named_at') THEN
    ALTER TABLE public.accounts ADD COLUMN named_at timestamptz;
    UPDATE public.accounts SET named_at = created_at;       -- whoever is here already isn't asked
  END IF;
END $$;

CREATE OR REPLACE FUNCTION private.account_named() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.named_at := now();
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.account_named() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS named ON public.accounts;
CREATE TRIGGER named BEFORE UPDATE OF display_name ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION private.account_named();

-- ── 2. The free sheet ──────────────────────────────────────────────────────
-- The phone made the game's id when the sheet was started, so sending it again finds the game it already made. The
-- game, its players, its scores and a new account's name are saved together or not at all.
--
-- p_players: [{id, name}], in order. p_scores: [{playerId, label, value, enteredAt}].
-- p_me: which player I am, or null when I'm not playing; p_my_name is then the name a new account gets.
CREATE OR REPLACE FUNCTION public.save_free_sheet(p_game_id uuid, p_sheet text, p_config jsonb, p_players jsonb,
  p_scores jsonb, p_me uuid DEFAULT NULL, p_my_name text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c_players CONSTANT integer := 4;
  c_scores  CONSTANT integer := 2000;
  v_me uuid := (SELECT auth.uid());
  v_named timestamptz; v_name text;
BEGIN
  SELECT a.named_at INTO v_named FROM public.accounts a WHERE a.id = v_me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;

  -- Two at once: the second waits here for the first.
  INSERT INTO public.games (id, owner_account_id, game_type_id, sheet, config, status, scoring_enabled, pairings_published_at)
  VALUES (p_game_id, v_me, 'gtt_generic_card', p_sheet, p_config, 'active', true, now())
  ON CONFLICT (id) DO NOTHING;
  IF NOT FOUND THEN
    -- Already saved, by me. It may have a crew by now.
    IF EXISTS (SELECT 1 FROM public.games g WHERE g.id = p_game_id
                AND (g.owner_account_id = v_me OR g.created_by IN (SELECT private.my_person_ids()))) THEN RETURN; END IF;
    RAISE EXCEPTION 'not your game' USING ERRCODE = '42501';
  END IF;

  IF p_sheet IS NULL OR p_config IS NULL OR jsonb_typeof(p_players) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_scores) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_players) NOT BETWEEN 1 AND c_players OR jsonb_array_length(p_scores) > c_scores THEN
    RAISE EXCEPTION 'that is not a free sheet' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.game_players (id, game_id, name, account_id, seat)
  SELECT (p.value ->> 'id')::uuid, p_game_id, btrim(p.value ->> 'name'),
         CASE WHEN (p.value ->> 'id')::uuid = p_me THEN v_me END, p.ordinality - 1
    FROM jsonb_array_elements(p_players) WITH ORDINALITY AS p;
  IF p_me IS NOT NULL THEN
    SELECT gp.name INTO v_name FROM public.game_players gp WHERE gp.id = p_me AND gp.game_id = p_game_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'that is not one of the players' USING ERRCODE = '22023'; END IF;
  END IF;

  -- A phone whose clock is ahead can't make a score that later ones never replace.
  INSERT INTO public.score_entries (game_id, player_id, unit_label, value, entered_at)
  SELECT p_game_id, s."playerId", s.label, s.value, LEAST(s."enteredAt", clock_timestamp())
    FROM jsonb_to_recordset(p_scores) AS s ("playerId" uuid, label text, value integer, "enteredAt" timestamptz);

  IF v_named IS NULL THEN
    v_name := COALESCE(v_name, NULLIF(btrim(p_my_name), ''));
    IF v_name IS NULL THEN RAISE EXCEPTION 'a new account needs a name' USING ERRCODE = '55000', HINT = 'your_name_needed'; END IF;
    UPDATE public.accounts SET display_name = v_name WHERE id = v_me;
  END IF;
END; $$;

-- ── 3. A game gets a crew ──────────────────────────────────────────────────
-- Seats keep their ids, and scores, groups, sides, strokes, holes and results point at seats. So who sits in a seat
-- changes and nothing that was played does, finished or not. It can't be undone: a game never changes crew.
--
-- The caller owns the game and is p_by in the crew: both functions below have checked. p_seats: [{id, personId}]; a
-- seat that isn't in it, or has no person, stays a typed name. A login's own seat becomes that login's person.
CREATE OR REPLACE FUNCTION private.give_game_crew(p_game_id uuid, p_crew_id uuid, p_by uuid, p_seats jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_seats) AS s (id uuid)
              WHERE NOT EXISTS (SELECT 1 FROM public.game_players gp WHERE gp.id = s.id AND gp.game_id = p_game_id)) THEN
    RAISE EXCEPTION 'that is not one of the players' USING ERRCODE = '22023';
  END IF;
  UPDATE public.games SET crew_id = p_crew_id, owner_account_id = NULL, created_by = p_by WHERE id = p_game_id;
  INSERT INTO public.game_organizers (game_id, person_id, granted_by) VALUES (p_game_id, p_by, p_by) ON CONFLICT DO NOTHING;
  UPDATE public.game_players gp
     SET person_id = w.person_id, name = CASE WHEN w.person_id IS NULL THEN gp.name END, account_id = NULL
    FROM (SELECT x.id, COALESCE(p.id, s."personId") AS person_id
            FROM public.game_players x
            LEFT JOIN public.people p ON p.crew_id = p_crew_id AND p.account_id = x.account_id AND p.state = 'member'
            LEFT JOIN jsonb_to_recordset(p_seats) AS s (id uuid, "personId" uuid) ON s.id = x.id
           WHERE x.game_id = p_game_id) w
   WHERE gp.id = w.id AND (w.person_id IS NOT NULL OR gp.account_id IS NOT NULL);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'one person can''t be two players' USING ERRCODE = '55000', HINT = 'person_twice';
END; $$;

-- Locks a game with no crew that is the caller's. A game of theirs that has one already: answers that crew.
CREATE OR REPLACE FUNCTION private.hold_my_loose_game(p_game_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g public.games;
BEGIN
  SELECT * INTO g FROM public.games x WHERE x.id = p_game_id FOR UPDATE;
  IF g.crew_id IS NULL AND g.owner_account_id = (SELECT auth.uid()) THEN RETURN NULL; END IF;
  IF g.created_by IN (SELECT private.my_person_ids()) THEN RETURN g.crew_id; END IF;
  RAISE EXCEPTION 'not your game' USING ERRCODE = '42501';
END; $$;

-- Into a crew the caller is a member of. Sent twice, the second does nothing.
CREATE OR REPLACE FUNCTION public.put_game_in_crew(p_game_id uuid, p_crew_id uuid, p_seats jsonb DEFAULT '[]') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_has uuid; v_by uuid;
BEGIN
  v_has := private.hold_my_loose_game(p_game_id);
  IF v_has = p_crew_id THEN RETURN; END IF;
  SELECT m.person_id INTO v_by FROM private.my_people() m WHERE m.crew_id = p_crew_id AND NOT m.crew_archived;
  IF v_by IS NULL THEN RAISE EXCEPTION 'not in this crew' USING ERRCODE = '42501'; END IF;
  IF v_has IS NOT NULL THEN RAISE EXCEPTION 'this game has a crew' USING ERRCODE = '55000', HINT = 'game_has_crew'; END IF;
  PERFORM private.give_game_crew(p_game_id, p_crew_id, v_by, p_seats);
END; $$;

-- A new crew, whose admin is the caller. p_people: [{id, name, email, role}]; id is the seat they take over, or
-- missing for someone who wasn't in the game. Everyone is invited, an email with an account like any other: they join
-- by tapping Join (Zach, 28 Dec). No email is sent. Sent twice, or for a game that has a crew: answers that crew.
CREATE OR REPLACE FUNCTION public.create_crew_from_game(p_game_id uuid, p_name text, p_color text, p_mark text,
  p_people jsonb DEFAULT '[]') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid; v_person uuid; v_seats jsonb := '[]'; r record;
BEGIN
  v_crew := private.hold_my_loose_game(p_game_id);
  IF v_crew IS NOT NULL THEN RETURN v_crew; END IF;
  v_crew := public.create_crew(p_name, p_color, p_mark);
  FOR r IN SELECT * FROM jsonb_to_recordset(p_people) AS x (id uuid, name text, email text, role text) LOOP
    v_person := public.add_person(v_crew, r.name, r.email);
    IF r.role = 'admin' THEN UPDATE public.people SET role = 'admin' WHERE id = v_person; END IF;
    IF r.id IS NOT NULL THEN v_seats := v_seats || jsonb_build_object('id', r.id, 'personId', v_person); END IF;
  END LOOP;
  SELECT m.person_id INTO v_person FROM private.my_people() m WHERE m.crew_id = v_crew;
  PERFORM private.give_game_crew(p_game_id, v_crew, v_person, v_seats);
  RETURN v_crew;
END; $$;

-- ── 4. Add it to Mom, Dad & me? ────────────────────────────────────────────
-- Not now, for this game, on every phone.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS crew_declined boolean NOT NULL DEFAULT false;
GRANT UPDATE (crew_declined) ON TABLE public.games TO authenticated;

-- Which crew, and which player is which person in it. Nothing unless exactly one of the crews the caller is a member
-- of now has exactly one person for every typed name. Capitals and spaces at the ends don't count. Looks at the
-- people in those crews only: never at a crew's name, or at a crew the caller isn't in.
CREATE OR REPLACE FUNCTION public.crew_for_game(p_game_id uuid) RETURNS TABLE (crew_id uuid, player_id uuid, person_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE v_me uuid := (SELECT auth.uid()); v_playing boolean; v_names integer; v_crews uuid[];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.games g WHERE g.id = p_game_id AND g.owner_account_id = v_me AND NOT g.crew_declined) THEN
    RETURN;
  END IF;
  SELECT COALESCE(bool_or(gp.account_id = v_me), false), count(*) FILTER (WHERE gp.account_id IS DISTINCT FROM v_me)
    INTO v_playing, v_names FROM public.game_players gp WHERE gp.game_id = p_game_id;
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
    HAVING max(f.people) = 1 AND count(DISTINCT f.person_id) = v_names
  )
  SELECT f.crew_id, f.player_id, f.person_id FROM found f
   WHERE f.crew_id IN (SELECT fits.crew_id FROM fits) AND (SELECT count(*) FROM fits) = 1;
END; $$;

-- Replaces 012's: Not now isn't a change to the setup.
CREATE OR REPLACE FUNCTION private.setup_version_moves() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE c_not_setup CONSTANT text[] := ARRAY['status', 'corrections_open', 'pairings_published_at', 'started_at',
  'finished_at', 'credited_at', 'updated_at', 'display_order', 'setup_version', 'finish_asked_by', 'finish_asked_at',
  'crew_declined'];
BEGIN
  IF (to_jsonb(NEW) - c_not_setup) IS DISTINCT FROM (to_jsonb(OLD) - c_not_setup) THEN
    NEW.setup_version := OLD.setup_version + 1;
  END IF;
  RETURN NEW;
END; $$;

-- ── 5. Does an email have an account ───────────────────────────────────────
-- 002's answer and its sixty an hour, now shared by its two doors. Both are our server's only.
CREATE OR REPLACE FUNCTION private.look_up_account(p_asker uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c_per_hour CONSTANT integer := 60; v_count integer;
BEGIN
  INSERT INTO private.account_lookups AS l (account_id) VALUES (p_asker)
  ON CONFLICT (account_id) DO UPDATE
     SET count      = CASE WHEN l.hour_began <= now() - interval '1 hour' THEN 1 ELSE l.count + 1 END,
         hour_began = CASE WHEN l.hour_began <= now() - interval '1 hour' THEN now() ELSE l.hour_began END
   WHERE l.count < c_per_hour OR l.hour_began <= now() - interval '1 hour'
  RETURNING l.count INTO v_count;
  IF v_count IS NULL THEN
    RAISE EXCEPTION 'too many email checks this hour' USING ERRCODE = '55000', HINT = 'lookup_limit';
  END IF;
  RETURN EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)));
END; $$;

-- Replaces 002's. For an admin of the crew.
CREATE OR REPLACE FUNCTION public.email_has_account(p_asker uuid, p_crew_id uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.people p
                  WHERE p.crew_id = p_crew_id AND p.account_id = p_asker AND p.state = 'member' AND p.role = 'admin') THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  RETURN private.look_up_account(p_asker, p_email);
END; $$;

-- For whoever's game it is, while it has no crew: the crew they are making isn't there yet.
CREATE OR REPLACE FUNCTION public.email_has_account_for_game(p_asker uuid, p_game_id uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.games g WHERE g.id = p_game_id AND g.owner_account_id = p_asker) THEN
    RAISE EXCEPTION 'not your game' USING ERRCODE = '42501';
  END IF;
  RETURN private.look_up_account(p_asker, p_email);
END; $$;

-- ── 6. Who may sign up while it's being tested ─────────────────────────────
-- Supabase's Before User Created hook, turned on in its dashboard (Authentication, Hooks) before sign-ups are, and
-- off again at launch. While it's on, only an address in this table gets a new account, by email or by Google; an
-- empty table lets nobody in. Addresses go in from the dashboard's SQL Editor only: never in the repo.
CREATE TABLE IF NOT EXISTS private.sign_up_allowlist (
  email    text PRIMARY KEY CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  added_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.sign_up_allowlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.sign_up_allowlist FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.may_sign_up(event jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM private.sign_up_allowlist a WHERE a.email = lower(btrim(event -> 'user' ->> 'email'))) THEN
    RETURN '{}'::jsonb;
  END IF;
  RETURN jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'sign_ups_closed'));
END; $$;

-- ── Who may call what ──────────────────────────────────────────────────────
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.save_free_sheet(uuid, text, jsonb, jsonb, jsonb, uuid, text)', 'public.put_game_in_crew(uuid, uuid, jsonb)',
    'public.create_crew_from_game(uuid, text, text, text, jsonb)', 'public.crew_for_game(uuid)',
    'public.email_has_account(uuid, uuid, text)', 'public.email_has_account_for_game(uuid, uuid, text)',
    'public.may_sign_up(jsonb)', 'private.give_game_crew(uuid, uuid, uuid, jsonb)', 'private.hold_my_loose_game(uuid)',
    'private.look_up_account(uuid, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.save_free_sheet(uuid, text, jsonb, jsonb, jsonb, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.put_game_in_crew(uuid, uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_crew_from_game(uuid, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crew_for_game(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.email_has_account(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_has_account_for_game(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.may_sign_up(jsonb) TO supabase_auth_admin;

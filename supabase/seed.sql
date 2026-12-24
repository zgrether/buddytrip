-- Local test data: eight logins and two crews, with a bit of everything a screen has to draw.
--
--   scripts/start-local-supabase.sh seed      rebuilds the local database, then loads this
--
-- Local only. The passwords are in this file, so never run it on a hosted project. The automated tests don't
-- use it: they make what they need, and share only the first four logins (global-setup.ts makes them too).
--
-- Every login's password is BuddyTripTest2026!
--
--   test-owner@     Test Owner     admin of The Usual Crew
--   test-planner@   Test Planner   organizes its trip and its series; not an admin
--   test-member@    Test Member    plays in everything, runs nothing
--   test-outsider@  Test Outsider  has a crew of their own, and asks to join this one
--   brad@ marcus@ jeremy@          players (Jeremy is on no trip and in no competition)
--   dana@                          an admin who isn't on the trip
-- (all @buddytrip.app)
--
-- It goes in the way the app would put it there: through the app's functions where there is one, and as the
-- person who would do it, so the triggers fill in who made what.

\set ON_ERROR_STOP on
BEGIN;

-- ── Logins ─────────────────────────────────────────────────────────────────
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_user_meta_data, raw_app_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new)
SELECT '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
       v.login || '@buddytrip.app', extensions.crypt('BuddyTripTest2026!', extensions.gen_salt('bf')), now(),
       jsonb_build_object('name', v.name), '{"provider":"email","providers":["email"]}', now(), now(), '', '', '', ''
  FROM (VALUES ('test-owner', 'Test Owner'), ('test-planner', 'Test Planner'), ('test-member', 'Test Member'),
               ('test-outsider', 'Test Outsider'), ('brad', 'Brad Gallagher'), ('marcus', 'Marcus Thornton'),
               ('jeremy', 'Jeremy Maddox'), ('dana', 'Dana Whitfield-Ramirez')) AS v (login, name);
INSERT INTO auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
SELECT u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now()
  FROM auth.users u;

-- ── Helpers, gone when this ends ───────────────────────────────────────────
CREATE FUNCTION pg_temp.login(p_login text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM auth.users WHERE email = p_login || '@buddytrip.app';
$$;
-- Whoever the next statements are by.
CREATE FUNCTION pg_temp.be(p_login text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.login(p_login), 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.person(p_crew uuid, p_name text) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.people WHERE crew_id = p_crew AND name = p_name;
$$;
-- A round: holes 1 to p_holes for everyone in the game, 3 to 6 strokes, the same every time.
CREATE FUNCTION pg_temp.score(p_game uuid, p_holes integer) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.score_entries (game_id, player_id, unit_label, value)
  SELECT p_game, s.id, h::text, 3 + (h * 7 + s.n * 5) % 4
    FROM (SELECT id, row_number() OVER (ORDER BY seat) AS n FROM public.game_players WHERE game_id = p_game) s,
         generate_series(1, p_holes) h;
$$;

DO $$
DECLARE
  crew uuid; other uuid; trip uuid; cup uuid; cup_stage uuid; series uuid; series_stage uuid;
  blue uuid; red uuid; kid uuid; g uuid; link uuid;
  owner uuid; planner uuid; mem uuid; brad uuid; marcus uuid; jeremy uuid; dana uuid; pat uuid; sam uuid; gone uuid;
BEGIN
  -- ── The crew: two admins, five members, one invited, one suggested, one who left ──
  PERFORM pg_temp.be('test-owner');
  crew := public.create_crew('The Usual Crew', 'green', 'golf');
  INSERT INTO public.people (crew_id, account_id, name, state, role)
  SELECT crew, a.id, a.display_name, 'member', CASE WHEN a.display_name LIKE 'Dana%' THEN 'admin' ELSE 'member' END
    FROM public.accounts a WHERE a.display_name NOT IN ('Test Owner', 'Test Outsider');
  owner := pg_temp.person(crew, 'Test Owner');       planner := pg_temp.person(crew, 'Test Planner');
  mem := pg_temp.person(crew, 'Test Member');        brad := pg_temp.person(crew, 'Brad Gallagher');
  marcus := pg_temp.person(crew, 'Marcus Thornton'); jeremy := pg_temp.person(crew, 'Jeremy Maddox');
  dana := pg_temp.person(crew, 'Dana Whitfield-Ramirez');
  pat := public.add_person(crew, 'Pat Oyelaran', 'pat@example.com');
  gone := public.add_person(crew, 'Chris Weller', 'chris@example.com');
  INSERT INTO public.invites (crew_id, kind, person_id) VALUES (crew, 'person', pat);
  INSERT INTO public.invites (crew_id, kind) VALUES (crew, 'crew_link') RETURNING token INTO link;
  PERFORM pg_temp.be('test-member');
  sam := public.suggest_person(crew, 'Sam Ito', 'sam@example.com');
  PERFORM pg_temp.be('test-outsider');
  other := public.create_crew('Someone Else''s Crew', 'purple', 'dice-5');
  PERFORM public.request_to_join(link);

  -- ── A trip, its cup and its games ──
  PERFORM pg_temp.be('test-planner');
  trip := public.create_trip(crew, 'Bandon Dunes');
  UPDATE public.trips SET destination = 'Bandon, OR', start_date = current_date - 1, end_date = current_date + 2 WHERE id = trip;
  INSERT INTO public.trip_people (trip_id, person_id, crew_id, invited_at)
  VALUES (trip, owner, crew, now()), (trip, mem, crew, now()), (trip, brad, crew, now()), (trip, marcus, crew, now()),
         (trip, pat, crew, now()), (trip, gone, crew, now()),
         (trip, sam, crew, NULL);                                       -- a draft, waiting on the crew's admin
  cup := public.create_competition(crew, 'The Bandon Cup', 'cup', 'head_to_head', trip);
  UPDATE public.competitions SET tagline = 'Bring the trophy home', status = 'active', opened_at = now() WHERE id = cup;
  SELECT id INTO cup_stage FROM public.competition_stages WHERE competition_id = cup;
  INSERT INTO public.teams (competition_id, name, short_name, color) VALUES (cup, 'The Usual Suspects', 'SUS', 'blue') RETURNING id INTO blue;
  INSERT INTO public.teams (competition_id, name, short_name, color) VALUES (cup, 'Not Golfing, Just Vibing', 'VIB', 'red') RETURNING id INTO red;
  INSERT INTO public.competition_names (competition_id, name) VALUES (cup, 'Uncle Rob') RETURNING id INTO kid;
  INSERT INTO public.team_members (competition_id, person_id, competition_name_id, team_id, is_captain, sort_order)
  VALUES (cup, owner, NULL, blue, true, 0), (cup, brad, NULL, blue, false, 1), (cup, gone, NULL, blue, false, 2),
         (cup, planner, NULL, red, true, 0), (cup, mem, NULL, red, false, 1), (cup, NULL, kid, red, false, 2);

  -- Yesterday: finished, with results and a credited roster.
  INSERT INTO public.games (crew_id, trip_id, competition_id, stage_id, game_type_id, name, points_total, display_order, scheduled_at)
  VALUES (crew, trip, cup, cup_stage, 'gtt_stroke_play', 'Pacific Dunes', 6, 0, now() - interval '1 day') RETURNING id INTO g;
  INSERT INTO public.game_players (game_id, person_id, competition_name_id, seat)
  VALUES (g, owner, NULL, 0), (g, mem, NULL, 1), (g, gone, NULL, 2), (g, NULL, kid, 3);
  UPDATE public.games SET status = 'active', scoring_enabled = true WHERE id = g;
  PERFORM pg_temp.score(g, 18);
  INSERT INTO public.game_results (game_id, player_id, value_kind, raw_score, position)
  SELECT g, s.player_id, 'rank', sum(s.value), rank() OVER (ORDER BY sum(s.value))
    FROM public.score_entries s WHERE s.game_id = g GROUP BY s.player_id;
  UPDATE public.games SET status = 'complete', finished_at = now() - interval '20 hours' WHERE id = g;

  -- Today: live, through nine.
  INSERT INTO public.games (crew_id, trip_id, competition_id, stage_id, game_type_id, name, points_total, display_order, scheduled_at)
  VALUES (crew, trip, cup, cup_stage, 'gtt_stroke_play', 'Old Macdonald', 6, 1, now()) RETURNING id INTO g;
  INSERT INTO public.game_players (game_id, person_id, seat) VALUES (g, owner, 0), (g, planner, 1), (g, mem, 2), (g, brad, 3);
  UPDATE public.games SET status = 'active', scoring_enabled = true WHERE id = g;
  PERFORM pg_temp.score(g, 9);

  -- Tomorrow: a match, not started. And one nobody has decided on yet.
  INSERT INTO public.games (crew_id, trip_id, competition_id, stage_id, game_type_id, name, points_total, display_order, scheduled_at)
  VALUES (crew, trip, cup, cup_stage, 'gtt_match_play', 'Sheep Ranch', 2, 2, now() + interval '1 day') RETURNING id INTO g;
  WITH a AS (INSERT INTO public.game_players (game_id, person_id, seat) VALUES (g, owner, 0) RETURNING id),
       b AS (INSERT INTO public.game_players (game_id, person_id, seat) VALUES (g, planner, 1) RETURNING id)
  INSERT INTO public.game_matches (game_id, match_number, side_a_player_id, side_b_player_id) SELECT g, 1, a.id, b.id FROM a, b;
  INSERT INTO public.games (crew_id, trip_id, competition_id, stage_id, name, display_order)
  VALUES (crew, trip, cup, cup_stage, 'Last day', 3);

  -- Just for fun, on the trip, started by someone who organizes nothing.
  PERFORM pg_temp.be('test-member');
  INSERT INTO public.games (crew_id, trip_id, game_type_id, name) VALUES (crew, trip, 'gtt_generic_card', 'Euchre') RETURNING id INTO g;
  INSERT INTO public.game_players (game_id, person_id, seat) VALUES (g, mem, 0), (g, brad, 1), (g, marcus, 2), (g, pat, 3);

  -- ── A series the crew plays at home ──
  PERFORM pg_temp.be('test-planner');
  series := public.create_competition(crew, 'Thursday Nights', 'series', 'series');
  UPDATE public.competitions SET status = 'active', opened_at = now() WHERE id = series;
  SELECT id INTO series_stage FROM public.competition_stages WHERE competition_id = series;
  INSERT INTO public.competition_people (competition_id, person_id, crew_id) VALUES (series, owner, crew), (series, mem, crew), (series, marcus, crew);
  INSERT INTO public.games (crew_id, competition_id, stage_id, game_type_id, name) VALUES (crew, series, series_stage, 'gtt_generic_card', 'Week 1') RETURNING id INTO g;
  INSERT INTO public.game_players (game_id, person_id, seat) VALUES (g, planner, 0), (g, mem, 1), (g, marcus, 2);
  -- And one still being planned: its people see only that it exists.
  PERFORM public.create_competition(crew, 'Next Year''s Cup', 'cup', 'standings');

  -- ── A crew game, with a name typed in, and a game in no crew ──
  PERFORM pg_temp.be('jeremy');
  INSERT INTO public.games (crew_id, game_type_id, name) VALUES (crew, 'gtt_generic_yard', 'Cornhole') RETURNING id INTO g;
  INSERT INTO public.game_players (game_id, person_id, name, seat) VALUES (g, jeremy, NULL, 0), (g, dana, NULL, 1), (g, NULL, 'The neighbor', 2);
  PERFORM pg_temp.be('test-member');
  INSERT INTO public.games (owner_account_id, game_type_id, name) VALUES (pg_temp.login('test-member'), 'gtt_stroke_play', 'Muni, after work') RETURNING id INTO g;
  INSERT INTO public.game_players (game_id, account_id, name, seat) VALUES (g, pg_temp.login('test-member'), 'Test Member', 0), (g, NULL, 'Kim', 1);
  UPDATE public.games SET status = 'active', scoring_enabled = true WHERE id = g;
  PERFORM pg_temp.score(g, 4);

  -- Chris leaves after the first round: the name stays on its results.
  PERFORM pg_temp.be('test-owner');
  PERFORM public.remove_person(gone);
END $$;

COMMIT;

SELECT (SELECT count(*) FROM auth.users) AS logins, (SELECT count(*) FROM public.crews) AS crews,
       (SELECT count(*) FROM public.people) AS people, (SELECT count(*) FROM public.games) AS games,
       (SELECT count(*) FROM public.score_entries) AS scores;

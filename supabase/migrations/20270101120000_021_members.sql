-- 021: what Members needs (P3-04, P3-14; CREW_PAGES.md sections 5a, 5b, 5f and 5h).
--   1. Past members: the list, and inviting one back as the same person.
--   2. Who is waiting for an admin, with the email of someone who asked by the crew's link; and approving one as a past
--      member. An invited person is matched only to an email its owner has confirmed.
--   3. How many are waiting, on the Crews tab.
--   4. The crew's link, made and replaced in one step.
--   5. A crew made from a game takes the id the phone made for it, as `make_crew` does.
--   6. The only one who has joined can't leave.
--   7. Everyone in a crew hears that it's gone for good (#1865).
--   8. The old two-argument `invite_to_send` goes.
-- No table, row or policy is changed. Three functions are dropped and made again, because they have other columns or
-- arguments now, and dropping one drops its grants: the last section states them again. The code that is out calls them by
-- name, with arguments that still work, and reads columns by name.

-- ── 1. Past members ────────────────────────────────────────────────────────
-- For the crew's admins. Every finished game they were in counts, on a trip and in a competition too: many past members
-- come from old trips, and it says how many and when, not which (D44). With p_name, only the people with that name,
-- whatever its capitals and the spaces at its ends: "Is this the Dad who was in the crew?"
CREATE OR REPLACE FUNCTION public.past_members(p_crew_id uuid, p_name text DEFAULT NULL, p_after_name text DEFAULT NULL,
                                               p_after_id uuid DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, name text, games integer, last_played timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF p_crew_id IS NULL OR p_crew_id NOT IN (SELECT private.my_admin_crew_ids()) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT p.id, p.name, played.games, played.last_played
    FROM (SELECT x.id, x.name FROM public.people x
           WHERE x.crew_id = p_crew_id AND x.state = 'former'
             AND (p_name IS NULL OR lower(btrim(x.name)) = lower(btrim(p_name)))
             AND (p_after_id IS NULL OR (x.name, x.id) > (p_after_name, p_after_id))
           ORDER BY x.name, x.id LIMIT LEAST(GREATEST(p_limit, 1), 101)) p
    CROSS JOIN LATERAL (
      SELECT count(DISTINCT g.id)::integer AS games, max(COALESCE(g.finished_at, g.started_at)) AS last_played
        FROM public.game_players gp JOIN public.games g ON g.id = gp.game_id AND g.status = 'complete'
       WHERE gp.person_id = p.id) played
   ORDER BY p.name, p.id;
END; $$;

-- Back to invited: the same row, so their results and old trips are still theirs. As a member, whatever they were. It
-- asks nobody's permission, and leaves them with no email: whoever calls it has checked, and adds one or a login.
CREATE OR REPLACE FUNCTION private.bring_back(p_person_id uuid, p_crew_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.people
     SET state = 'pending', role = 'member', left_at = NULL, suggested_by = NULL, invited_at = NULL, invite_count = 0
   WHERE id = p_person_id AND crew_id = p_crew_id AND state = 'former';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not a past member of this crew' USING ERRCODE = '55000', HINT = 'person_not_past';
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.invite_past_member(p_person_id uuid, p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid := (SELECT p.crew_id FROM public.people p WHERE p.id = p_person_id);
BEGIN
  IF v_crew IS NULL OR NOT private.is_crew_admin(v_crew) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  IF v_crew NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'this crew is archived or deleted' USING ERRCODE = '55000', HINT = 'crew_ended';
  END IF;
  PERFORM private.bring_back(p_person_id, v_crew);
  INSERT INTO public.person_contacts (person_id, crew_id, email) VALUES (p_person_id, v_crew, p_email);
END; $$;

-- ── 2. Who is waiting for an admin ─────────────────────────────────────────
-- The first to ask first. Someone who came by the crew's link has a login and no row in `person_contacts`, so an admin
-- is shown the address they sign in with, if they have confirmed it, and only while they wait: once they are in, or
-- dismissed, nobody is (Zach, 1 Jan). invited_as: that address is invited here already, and approving makes them that person.
CREATE OR REPLACE FUNCTION public.people_waiting(p_crew_id uuid, p_after_at timestamptz DEFAULT NULL, p_after_id uuid DEFAULT NULL,
                                                 p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, name text, email text, by_link boolean, suggested_by text, invited_as text, asked_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
BEGIN
  IF p_crew_id IS NULL OR p_crew_id NOT IN (SELECT private.my_admin_crew_ids()) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT p.id, p.name, COALESCE(k.email, lower(u.email)), p.account_id IS NOT NULL, s.name,
         (SELECT x.name FROM public.people x WHERE x.id = private.invited_as(p.crew_id, p.account_id)), p.created_at
    FROM public.people p
    LEFT JOIN public.person_contacts k ON k.person_id = p.id
    LEFT JOIN auth.users u ON u.id = p.account_id AND u.email_confirmed_at IS NOT NULL
    LEFT JOIN public.people s ON s.id = p.suggested_by
   WHERE p.crew_id = p_crew_id AND p.state = 'suggested'
     AND (p_after_id IS NULL OR (p.created_at, p.id) > (p_after_at, p_after_id))
   ORDER BY p.created_at, p.id LIMIT LEAST(GREATEST(p_limit, 1), 101);
END; $$;

-- The invited person whose email this login has confirmed. Until now `review_suggested` didn't ask for confirmed.
CREATE OR REPLACE FUNCTION private.invited_as(p_crew_id uuid, p_account_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id FROM auth.users u
    JOIN public.person_contacts k ON k.crew_id = p_crew_id AND k.email = lower(u.email) AND NOT k.is_suggestion
    JOIN public.people p ON p.id = k.person_id AND p.state = 'pending'
   WHERE u.id = p_account_id AND u.email_confirmed_at IS NOT NULL;
$$;

-- As in 018, with p_as_past: the past member this is. Someone who asked by the link becomes that person, with their
-- name and results, and is in. For a member's suggestion the email goes onto that person, who is invited.
DROP FUNCTION IF EXISTS public.review_suggested(uuid, boolean);
CREATE OR REPLACE FUNCTION public.review_suggested(p_person_id uuid, p_approve boolean, p_as_past uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people; v_invited uuid; v_email text;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id AND state = 'suggested' FOR UPDATE;
  IF NOT FOUND OR NOT private.is_crew_admin(p.crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  IF NOT p_approve THEN
    DELETE FROM public.people WHERE id = p_person_id;
    RETURN;
  END IF;
  -- Declining is allowed: it lets nobody in.
  IF p.crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'this crew is archived or deleted' USING ERRCODE = '55000', HINT = 'crew_ended';
  END IF;
  -- From the crew link, and already invited by the address they sign in with: they become that person, with
  -- its name, trips and results.
  IF p.account_id IS NOT NULL THEN
    SELECT x.id INTO v_invited FROM public.people x
     WHERE x.id = private.invited_as(p.crew_id, p.account_id) AND x.state = 'pending' FOR UPDATE;
    IF v_invited IS NOT NULL THEN
      -- Two answers to who they are. The admin takes one of them out first.
      IF p_as_past IS NOT NULL THEN
        RAISE EXCEPTION 'they are invited as someone else' USING ERRCODE = '55000', HINT = 'email_in_crew';
      END IF;
      PERFORM private.join_person(v_invited, p.account_id);
      RETURN;
    END IF;
  END IF;
  IF p_as_past IS NOT NULL THEN
    PERFORM private.bring_back(p_as_past, p.crew_id);
    IF p.account_id IS NOT NULL THEN
      PERFORM private.join_person(p_as_past, p.account_id);
      RETURN;
    END IF;
    -- As join_person does for a request: that row goes, and any trip it was listed on keeps them.
    SELECT k.email INTO v_email FROM public.person_contacts k WHERE k.person_id = p.id;
    INSERT INTO public.trip_people (trip_id, person_id, crew_id, invited_at)
    SELECT tp.trip_id, p_as_past, tp.crew_id, tp.invited_at FROM public.trip_people tp WHERE tp.person_id = p.id
    ON CONFLICT DO NOTHING;
    DELETE FROM public.people WHERE id = p.id;
    INSERT INTO public.person_contacts (person_id, crew_id, email) VALUES (p_as_past, p.crew_id, v_email);
    RETURN;
  END IF;
  -- This is where a suggested address that is already someone here is found: contact_email refuses the next
  -- line, and the admin is told. Declining removes the suggestion.
  UPDATE public.person_contacts SET is_suggestion = false WHERE person_id = p.id;
  UPDATE public.people
     SET state = CASE WHEN p.account_id IS NOT NULL THEN 'member' ELSE 'pending' END
   WHERE id = p_person_id;        -- approving invites them to no trip (D27 (5))
END; $$;

-- ── 3. The Crews tab ───────────────────────────────────────────────────────
-- As in 016, and `waiting`: how many people wait for an admin's answer. 0 for a member, and in an archived crew, which
-- takes nobody new.
DROP FUNCTION IF EXISTS public.my_crews();
CREATE OR REPLACE FUNCTION public.my_crews()
RETURNS TABLE (id uuid, name text, color text, mark text, archived_at timestamptz, my_person_id uuid, my_role text,
               people integer, others text[], played_at timestamptz, waiting integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' ROWS 10 AS $$
#variable_conflict use_column
BEGIN RETURN QUERY
  SELECT c.id, c.name, c.color, c.mark, c.archived_at, m.person_id, CASE WHEN m.is_admin THEN 'admin' ELSE 'member' END,
         (SELECT count(*) FROM public.people p WHERE p.crew_id = c.id AND p.state IN ('member', 'pending'))::integer,
         ARRAY(SELECT p.name FROM public.people p
                WHERE p.crew_id = c.id AND p.state IN ('member', 'pending') AND p.id <> m.person_id ORDER BY p.name, p.id LIMIT 3),
         last.played_at,
         CASE WHEN m.is_admin AND c.archived_at IS NULL
              THEN (SELECT count(*) FROM public.people p WHERE p.crew_id = c.id AND p.state = 'suggested')::integer ELSE 0 END
    FROM private.my_people() m
    JOIN public.crews c ON c.id = m.crew_id
    CROSS JOIN LATERAL (
      SELECT max(COALESCE(g.finished_at, g.started_at)) AS played_at FROM public.games g
       WHERE g.crew_id = c.id AND g.trip_id IS NULL AND g.competition_id IS NULL AND g.status IN ('active', 'complete')) last
   ORDER BY COALESCE(last.played_at, c.created_at) DESC, c.id;
END; $$;

-- ── 4. The crew's link ─────────────────────────────────────────────────────
-- The one it has, or a new one. Reset names the link to end: two admins at once, or a lost reply sent again, then end it
-- once and get the same new one. It used to be two writes, and a crew could be left with no link.
CREATE OR REPLACE FUNCTION public.crew_invite(p_crew_id uuid, p_replaces uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_token uuid;
BEGIN
  IF p_crew_id IS NULL OR NOT private.is_crew_admin(p_crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.crews c WHERE c.id = p_crew_id FOR NO KEY UPDATE;      -- one at a time
  IF p_crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'this crew is archived or deleted' USING ERRCODE = '55000', HINT = 'crew_ended';
  END IF;
  SELECT i.token INTO v_token FROM public.invites i
   WHERE i.crew_id = p_crew_id AND i.kind = 'crew_link' AND i.revoked_at IS NULL AND i.token IS DISTINCT FROM p_replaces
     AND (i.expires_at IS NULL OR i.expires_at > now()) AND (i.max_uses IS NULL OR i.uses < i.max_uses);
  IF v_token IS NOT NULL THEN RETURN v_token; END IF;
  UPDATE public.invites SET revoked_at = now() WHERE crew_id = p_crew_id AND kind = 'crew_link' AND revoked_at IS NULL;
  INSERT INTO public.invites (kind, crew_id, created_by)
  VALUES ('crew_link', p_crew_id, (SELECT m.person_id FROM private.me_in(p_crew_id) m))
  RETURNING token INTO v_token;
  RETURN v_token;
END; $$;

-- ── 5. A crew made from a game ─────────────────────────────────────────────
-- As in 016, and the phone makes the crew's id. Another id back means the game had a crew already and nobody was added, so
-- our server emails nobody. An id that is a crew already, and not this game's, is refused: nobody is added to it.
DROP FUNCTION IF EXISTS public.create_crew_from_game(uuid, text, text, text, jsonb);
CREATE OR REPLACE FUNCTION public.create_crew_from_game(p_game_id uuid, p_name text, p_color text, p_mark text,
  p_people jsonb DEFAULT '[]', p_crew_id uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid; v_person uuid; v_seats jsonb;
BEGIN
  v_crew := private.hold_my_loose_game(p_game_id);
  IF v_crew IS NOT NULL THEN RETURN v_crew; END IF;
  IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = p_crew_id) THEN
    RAISE EXCEPTION 'not a new crew' USING ERRCODE = '42501';
  END IF;
  v_crew := public.make_crew(COALESCE(p_crew_id, gen_random_uuid()), p_name, p_color, p_mark);
  v_seats := private.add_people(v_crew, p_people);
  SELECT m.person_id INTO v_person FROM private.my_people() m WHERE m.crew_id = v_crew;
  PERFORM private.give_game_crew(p_game_id, v_crew, v_person, v_seats);
  RETURN v_crew;
END; $$;

-- ── 6. The only one who has joined ─────────────────────────────────────────
-- As in 004. A crew nobody has joined is deleted (D46), and nobody is left to bring it back, so the last one in it deletes
-- it instead, and has 30 days to change their mind (Zach, 1 Jan). The crew is held first: of two who leave at the same
-- moment, the second finds they are the last. A deleted crew holds nobody back, and deleting an account doesn't come here.
CREATE OR REPLACE FUNCTION public.remove_person(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;
  IF NOT FOUND OR p.state = 'former'
     OR NOT (private.is_crew_admin(p.crew_id) OR COALESCE(p.account_id = (SELECT auth.uid()), false)) THEN
    -- (COALESCE: a person with no login has a NULL account_id, and NOT (false OR NULL) is not true. Without it
    -- any member could remove any invited person; found by a check in draft 10.)
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p.state = 'member' THEN
    PERFORM 1 FROM public.crews c WHERE c.id = p.crew_id FOR NO KEY UPDATE;
    IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = p.crew_id AND c.deleted_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM public.people x WHERE x.crew_id = p.crew_id AND x.state = 'member' AND x.id <> p.id) THEN
      RAISE EXCEPTION 'nobody else has joined this crew' USING ERRCODE = '55000', HINT = 'only_member';
    END IF;
  END IF;
  PERFORM private.person_leaves(p_person_id);
END; $$;

-- ── 7. Gone for good ───────────────────────────────────────────────────────
-- As in 018, but its members hear it too, or their screen goes on saying an admin can bring it back. Still one message
-- for each person, and still none from the purge.
CREATE OR REPLACE FUNCTION private.broadcast_crew() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM realtime.send(
            jsonb_build_object('kind', 'crew', 'crewId', NEW.id, 'name', NEW.name, 'color', NEW.color, 'mark', NEW.mark,
                               'archivedAt', NEW.archived_at, 'deletedAt', NEW.deleted_at, 'gone', private.crew_is_gone(NEW.deleted_at)),
            'changed', 'account:' || p.account_id, true)
     FROM public.people p
    WHERE p.crew_id = NEW.id AND p.state = 'member' AND p.account_id IS NOT NULL;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;       -- a failed send never undoes the write
END; $$;

-- ── 8. The old send ────────────────────────────────────────────────────────
DROP FUNCTION IF EXISTS public.invite_to_send(bigint, integer);

-- ── Who may call what ──────────────────────────────────────────────────────
-- The new ones, and the three dropped and made again (`catalogue.guard.test.ts` checks both).
REVOKE ALL ON FUNCTION
  public.past_members(uuid, text, text, uuid, integer), private.bring_back(uuid, uuid), public.invite_past_member(uuid, text),
  public.people_waiting(uuid, timestamptz, uuid, integer), private.invited_as(uuid, uuid), public.crew_invite(uuid, uuid),
  public.review_suggested(uuid, boolean, uuid), public.my_crews(), public.create_crew_from_game(uuid, text, text, text, jsonb, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.past_members(uuid, text, text, uuid, integer), public.invite_past_member(uuid, text),
  public.people_waiting(uuid, timestamptz, uuid, integer), public.crew_invite(uuid, uuid),
  public.review_suggested(uuid, boolean, uuid), public.my_crews(), public.create_crew_from_game(uuid, text, text, text, jsonb, uuid)
  TO authenticated;

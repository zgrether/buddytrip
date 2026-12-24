-- Deleting an account (P1-12, D20 corrected). What the Phase 0 report of 24 Dec 2026 found, and Zach's two rulings
-- of the same day. Additive: no table loses a column or a row.
--
--   1. Leaving a crew and deleting the login clean up the same way.
--   2. A deleted crew holds nobody back (ruled 24 Dec).
--   3. A no-crew game another account is in is kept, and passes to them (ruled 24 Dec).
--   4. A login can ask what stands in the way of deleting it, and what would go with it.
--   5. A deleted login, whose token lasts up to an hour, can't make a crew with nobody in it.

-- ── 1. One way out ─────────────────────────────────────────────────────────
-- What remove_person did after its check (003), now also what a deleted login does in each of its crews. It asks
-- nobody's permission, so no client can run it.
CREATE OR REPLACE FUNCTION private.person_leaves(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people; v_has_results boolean;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;
  IF NOT FOUND OR p.state = 'former' THEN RETURN; END IF;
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
  PERFORM private.person_leaves(p_person_id);
END; $$;

-- ── 2. A deleted crew ──────────────────────────────────────────────────────
-- As in 002, but not for a crew that is deleted: its only admin can't name another while it is, so they were
-- held until it was purged.
CREATE OR REPLACE FUNCTION private.keep_one_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.role = 'admin' AND OLD.state = 'member' THEN
    PERFORM 1 FROM public.crews c WHERE c.id = OLD.crew_id FOR NO KEY UPDATE;
  END IF;
  IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = OLD.crew_id AND c.deleted_at IS NULL)
     AND EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = OLD.crew_id AND p.state = 'member')
     AND NOT EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = OLD.crew_id AND p.state = 'member' AND p.role = 'admin')
  THEN
    RAISE EXCEPTION 'a crew needs an admin' USING ERRCODE = '55000', HINT = 'last_admin';
  END IF;
  RETURN NULL;
END; $$;

-- ── 3. A no-crew game someone else is in ───────────────────────────────────
-- Who it passes to when its owner's login goes: the account that has been in it longest. Null: nobody else is.
CREATE OR REPLACE FUNCTION private.next_game_owner(p_game_id uuid, p_leaving uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT gp.account_id FROM public.game_players gp
   WHERE gp.game_id = p_game_id AND gp.account_id IS NOT NULL AND gp.account_id <> p_leaving
   ORDER BY gp.created_at, gp.seat, gp.id LIMIT 1;
$$;

-- The login is going. The app's server deletes it through Supabase's admin API, so there is no caller here and
-- every trip or competition it alone organized passes on (002) instead of refusing.
CREATE OR REPLACE FUNCTION private.detach_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid; v_next uuid;
BEGIN
  FOR v_id IN SELECT p.id FROM public.people p WHERE p.account_id = OLD.id ORDER BY p.crew_id LOOP
    PERFORM private.person_leaves(v_id);
  END LOOP;
  -- What is left with this owner goes by cascade.
  FOR v_id IN SELECT g.id FROM public.games g WHERE g.owner_account_id = OLD.id ORDER BY g.id FOR UPDATE LOOP
    v_next := private.next_game_owner(v_id, OLD.id);
    IF v_next IS NOT NULL THEN
      UPDATE public.games SET owner_account_id = v_next WHERE id = v_id;
      PERFORM private.home_sync_game(v_id);
    END IF;
  END LOOP;
  RETURN OLD;
END; $$;

-- ── 4. Before it is deleted ────────────────────────────────────────────────
-- needsAdmin: crews that refuse it, until the caller makes someone else an admin. crewsGo: crews nobody else has
-- joined, which are deleted with it (D46). gamesGo: how many no-crew games go.
CREATE OR REPLACE FUNCTION public.my_deletion() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT c.id, c.name, p.role,
           EXISTS (SELECT 1 FROM public.people o WHERE o.crew_id = c.id AND o.state = 'member' AND o.id <> p.id) AS others,
           EXISTS (SELECT 1 FROM public.people o WHERE o.crew_id = c.id AND o.state = 'member' AND o.role = 'admin' AND o.id <> p.id) AS other_admin
      FROM public.people p JOIN public.crews c ON c.id = p.crew_id
     WHERE p.account_id = (SELECT auth.uid()) AND p.state = 'member' AND c.deleted_at IS NULL)
  SELECT jsonb_build_object(
    'needsAdmin', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) ORDER BY m.name, m.id)
                              FROM mine m WHERE m.others AND NOT m.other_admin), '[]'),
    'crewsGo',    COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) ORDER BY m.name, m.id)
                              FROM mine m WHERE NOT m.others), '[]'),
    'gamesGo',    (SELECT count(*) FROM public.games g
                    WHERE g.owner_account_id = (SELECT auth.uid())
                      AND private.next_game_owner(g.id, g.owner_account_id) IS NULL));
$$;

-- ── 5. A login that is gone ────────────────────────────────────────────────
-- Both read the account for its name, so with no account they put nobody in the crew and reported no error.
CREATE OR REPLACE FUNCTION public.create_crew(p_name text, p_color text DEFAULT 'default', p_mark text DEFAULT 'pmdf')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); v_crew uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me) THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.crews (name, color, mark) VALUES (p_name, p_color, p_mark) RETURNING id INTO v_crew;
  INSERT INTO public.people (crew_id, account_id, name, state, role)
  SELECT v_crew, a.id, a.display_name, 'member', 'admin' FROM public.accounts a WHERE a.id = v_me;
  RETURN v_crew;
END; $$;

CREATE OR REPLACE FUNCTION public.request_to_join(p_token uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); i public.invites; v_person uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me) THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.invites WHERE token = p_token AND kind = 'crew_link' FOR UPDATE;
  IF NOT FOUND OR i.revoked_at IS NOT NULL OR (i.expires_at IS NOT NULL AND i.expires_at < now())
     OR (i.max_uses IS NOT NULL AND i.uses >= i.max_uses)
     OR EXISTS (SELECT 1 FROM public.crews c
                 WHERE c.id = i.crew_id AND (c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'this link is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
  END IF;
  SELECT x.id INTO v_person FROM public.people x WHERE x.crew_id = i.crew_id AND x.account_id = v_me;
  IF v_person IS NULL THEN
    INSERT INTO public.people (crew_id, account_id, name, state)
    SELECT i.crew_id, a.id, a.display_name, 'suggested' FROM public.accounts a WHERE a.id = v_me
    RETURNING id INTO v_person;
    UPDATE public.invites SET uses = uses + 1 WHERE id = i.id;
  END IF;
  RETURN v_person;
END; $$;

-- ── Who may execute the new ones ───────────────────────────────────────────
-- A replaced function keeps the grants it had.
REVOKE ALL ON FUNCTION
  private.person_leaves(uuid), private.next_game_owner(uuid, uuid), public.my_deletion()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_deletion() TO authenticated, service_role;

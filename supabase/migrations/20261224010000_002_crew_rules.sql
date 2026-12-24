-- Crew, people and organizer rules (P1-09, P1-10, P1-20). What the Phase 0 report of 23 Dec 2026 found missing
-- in the baseline, and Zach's two rulings of the same day. Additive: no table loses a column or a row.
--
--   1. Correcting an invited person's email ends the invite that went to the old one.
--   2. Two admins can't both leave at the same moment and leave a crew with none.
--   3. Approving someone from the crew link who was also invited by email makes one person, not two.
--   4. An invite's sending is recorded ("invited Dec 17").
--   5. Whether an email has an account: for our server only, for a crew's admin, with an hourly limit.
--   6. A trip or competition keeps an organizer (ruled 23 Dec: as Teams keeps a private channel's owner).
--   7. An invited person can be made an admin; it counts once they join with the email invited (ruled 23 Dec).
--   8. The app's server can ask what the caller may do with one thing, instead of keeping the rules twice.

-- ── 7. An invited admin ────────────────────────────────────────────────────
-- Every helper asks for state = 'member' as well as the role, so the role grants nothing before they join.
ALTER TABLE public.people DROP CONSTRAINT IF EXISTS people_admin_is_member;
ALTER TABLE public.people DROP CONSTRAINT IF EXISTS people_admin_is_member_or_invited;
ALTER TABLE public.people ADD CONSTRAINT people_admin_is_member_or_invited
  CHECK (role <> 'admin' OR state IN ('member', 'pending'));

CREATE OR REPLACE FUNCTION private.people_role_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.role IS NOT DISTINCT FROM OLD.role THEN RETURN NEW; END IF;
  -- Joining with another email than the one invited drops the role (join_person). No client can write state.
  IF OLD.state = 'pending' AND NEW.state = 'member' AND NEW.role = 'member' THEN RETURN NEW; END IF;
  IF (SELECT auth.uid()) IS NOT NULL AND NOT private.is_crew_admin(OLD.crew_id) THEN
    RAISE EXCEPTION 'only an admin changes a role' USING ERRCODE = '42501';
  END IF;
  IF NEW.role = 'admin' AND NEW.state NOT IN ('member', 'pending') THEN
    RAISE EXCEPTION 'that person is not in the crew now' USING ERRCODE = '55000', HINT = 'person_not_current';
  END IF;
  RETURN NEW;
END; $$;

-- The one place a login goes onto an invited person: from the Join tap, and from an approval that finds them.
CREATE OR REPLACE FUNCTION private.join_person(p_person_id uuid, p_account_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_invited_as boolean; v_request uuid;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.person_contacts c JOIN auth.users u ON lower(u.email) = c.email
                  WHERE c.person_id = p_person_id AND u.id = p_account_id) INTO v_invited_as;
  -- They may also have asked to join from the crew link. That row goes, and any trip it was listed on keeps them.
  SELECT x.id INTO v_request FROM public.people x JOIN public.people p ON p.crew_id = x.crew_id
   WHERE p.id = p_person_id AND x.account_id = p_account_id AND x.state = 'suggested';
  IF v_request IS NOT NULL THEN
    INSERT INTO public.trip_people (trip_id, person_id, crew_id, invited_at)
    SELECT tp.trip_id, p_person_id, tp.crew_id, tp.invited_at FROM public.trip_people tp WHERE tp.person_id = v_request
    ON CONFLICT DO NOTHING;
    DELETE FROM public.people WHERE id = v_request;
  END IF;
  DELETE FROM public.person_contacts WHERE person_id = p_person_id;
  UPDATE public.people
     SET account_id = p_account_id, state = 'member', role = CASE WHEN v_invited_as THEN role ELSE 'member' END
   WHERE id = p_person_id;
END; $$;

CREATE OR REPLACE FUNCTION public.accept_invite(p_token uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid()); i public.invites; p public.people;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM public.invites WHERE token = p_token AND kind = 'person' FOR UPDATE;
  IF NOT FOUND OR i.revoked_at IS NOT NULL OR (i.expires_at IS NOT NULL AND i.expires_at < now())
     OR (i.max_uses IS NOT NULL AND i.uses >= i.max_uses) THEN
    RAISE EXCEPTION 'this invite is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
  END IF;
  IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = i.crew_id AND c.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'this invite is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
  END IF;
  SELECT * INTO p FROM public.people WHERE id = i.person_id FOR UPDATE;
  IF p.account_id IS NOT NULL OR p.left_at IS NOT NULL THEN
    RAISE EXCEPTION 'this invite was already used' USING ERRCODE = '55000', HINT = 'invite_used';
  END IF;
  -- Someone still waiting for approval from the crew link isn't in the crew yet, and may use their invite.
  IF EXISTS (SELECT 1 FROM public.people x
              WHERE x.crew_id = p.crew_id AND x.account_id = v_me AND x.state <> 'suggested') THEN
    RAISE EXCEPTION 'already in this crew' USING ERRCODE = '55000', HINT = 'already_in_crew';   -- D38 (4)
  END IF;
  PERFORM private.join_person(p.id, v_me);
  -- Joining the crew invites them to no trip (D45 (4)): a draft trip row stays a draft until that trip's
  -- organizer invites them.
  UPDATE public.invites SET uses = uses + 1 WHERE id = i.id;
  RETURN p.crew_id;
END; $$;

-- ── 3. One person, not two ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.review_suggested(p_person_id uuid, p_approve boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people; v_invited uuid;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id AND state = 'suggested' FOR UPDATE;
  IF NOT FOUND OR NOT private.is_crew_admin(p.crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  IF NOT p_approve THEN
    DELETE FROM public.people WHERE id = p_person_id;
    RETURN;
  END IF;
  -- From the crew link, and already invited by the address they sign in with: they become that person, with
  -- its name, trips and results.
  IF p.account_id IS NOT NULL THEN
    SELECT x.id INTO v_invited
      FROM public.person_contacts c
      JOIN auth.users u ON u.id = p.account_id AND lower(u.email) = c.email
      JOIN public.people x ON x.id = c.person_id AND x.state = 'pending'
     WHERE c.crew_id = p.crew_id AND NOT c.is_suggestion
       FOR UPDATE OF x;
    IF v_invited IS NOT NULL THEN
      PERFORM private.join_person(v_invited, p.account_id);
      RETURN;
    END IF;
  END IF;
  -- This is where a suggested address that is already someone here is found: contact_email refuses the next
  -- line, and the admin is told. Declining removes the suggestion.
  UPDATE public.person_contacts SET is_suggestion = false WHERE person_id = p.id;
  UPDATE public.people
     SET state = CASE WHEN p.account_id IS NOT NULL THEN 'member' ELSE 'pending' END
   WHERE id = p_person_id;        -- approving invites them to no trip (D27 (5))
END; $$;

-- ── 1. A corrected email ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.contact_corrected() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.invites SET revoked_at = now() WHERE person_id = NEW.person_id AND revoked_at IS NULL;
  UPDATE public.people SET invited_at = NULL, invite_count = 0 WHERE id = NEW.person_id;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS contact_corrected ON public.person_contacts;
CREATE TRIGGER contact_corrected AFTER UPDATE OF email ON public.person_contacts
  FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email) EXECUTE FUNCTION private.contact_corrected();

-- ── 4. Sending an invite ───────────────────────────────────────────────────
-- The link to send: the person's live one, or a new one.
CREATE OR REPLACE FUNCTION public.person_invite(p_person_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people; v_token uuid;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;      -- two taps make one link
  IF NOT FOUND OR NOT private.is_crew_admin(p.crew_id) OR p.crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  IF p.state <> 'pending' THEN
    RAISE EXCEPTION 'only someone who has not joined is invited' USING ERRCODE = '55000', HINT = 'person_not_invited';
  END IF;
  SELECT i.token INTO v_token FROM public.invites i
   WHERE i.person_id = p.id AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())
     AND (i.max_uses IS NULL OR i.uses < i.max_uses)
   ORDER BY i.created_at DESC LIMIT 1;
  IF v_token IS NULL THEN
    INSERT INTO public.invites (kind, crew_id, person_id, created_by)
    SELECT 'person', p.crew_id, p.id, m.person_id FROM private.me_in(p.crew_id) m
    RETURNING token INTO v_token;
  END IF;
  RETURN v_token;
END; $$;

-- After it was sent. False when that link has ended since (their email was corrected meanwhile): what went out
-- no longer works, so they read as not invited yet.
CREATE OR REPLACE FUNCTION public.invite_sent(p_person_id uuid, p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;
  IF NOT FOUND OR NOT private.is_crew_admin(p.crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  UPDATE public.people SET invited_at = now(), invite_count = invite_count + 1
   WHERE id = p.id AND state = 'pending'
     AND EXISTS (SELECT 1 FROM public.invites i WHERE i.person_id = p.id AND i.token = p_token AND i.revoked_at IS NULL);
  RETURN FOUND;
END; $$;

-- ── 5. Does this email have an account ─────────────────────────────────────
-- One row per login that asks: how many times since its hour began. In private, so no client reaches it.
CREATE TABLE IF NOT EXISTS private.account_lookups (
  account_id uuid PRIMARY KEY REFERENCES public.accounts (id) ON DELETE CASCADE,
  hour_began timestamptz NOT NULL DEFAULT now(),
  count      integer NOT NULL DEFAULT 1
);
ALTER TABLE private.account_lookups ENABLE ROW LEVEL SECURITY;      -- and no policy, and no grant to any role
REVOKE ALL ON TABLE private.account_lookups FROM PUBLIC, anon, authenticated, service_role;

-- Yes or no, never whose (D37). It answers about any address, so no login can run it: only our server, which
-- says who is asking. The count is per login, not per crew, because anyone can make another crew.
CREATE OR REPLACE FUNCTION public.email_has_account(p_asker uuid, p_crew_id uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c_per_hour CONSTANT integer := 60; v_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.people p
                  WHERE p.crew_id = p_crew_id AND p.account_id = p_asker AND p.state = 'member' AND p.role = 'admin') THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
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

-- ── 2. The last admin ──────────────────────────────────────────────────────
-- Losing an admin locks the crew's row before counting, so the second of two at the same moment waits for the
-- first to commit, and then counts without them.
CREATE OR REPLACE FUNCTION private.keep_one_admin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.role = 'admin' AND OLD.state = 'member' THEN
    PERFORM 1 FROM public.crews c WHERE c.id = OLD.crew_id FOR NO KEY UPDATE;
  END IF;
  IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = OLD.crew_id)
     AND EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = OLD.crew_id AND p.state = 'member')
     AND NOT EXISTS (SELECT 1 FROM public.people p WHERE p.crew_id = OLD.crew_id AND p.state = 'member' AND p.role = 'admin')
  THEN
    RAISE EXCEPTION 'a crew needs an admin' USING ERRCODE = '55000', HINT = 'last_admin';
  END IF;
  RETURN NULL;
END; $$;

-- The same wait for leaving, taken first: the last two members leaving together must be noticed too
-- (crew_last_member), or the crew is left with nobody in it and is never purged.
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

-- ── 6. The last organizer ──────────────────────────────────────────────────
-- A trip or competition that loses its last organizer (one who has joined, and is still one of its people):
--   they took themselves off, or left the crew: refused, until they make someone else an organizer;
--   someone else took them off, or their login was deleted: whoever has been on it longest takes over.
-- One that is over never holds anybody back: the longest-standing person takes over there too. With nobody else
-- on it who has joined there is nobody to name, so the last one may go; an admin of the crew can delete it.
-- Its row is locked before counting, for the reason keep_one_admin locks the crew.
CREATE OR REPLACE FUNCTION private.keep_trip_organizer(p_trip_id uuid, p_leaving uuid, p_by_self boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t record; v_next uuid;
BEGIN
  -- Not found while the trip, or its crew, is itself being deleted.
  SELECT x.name, COALESCE(x.end_date < current_date, false) AS is_over INTO t
    FROM public.trips x JOIN public.crews c ON c.id = x.crew_id WHERE x.id = p_trip_id FOR NO KEY UPDATE OF x;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.trip_organizers o JOIN public.people p ON p.id = o.person_id
                           WHERE o.trip_id = p_trip_id AND p.state = 'member' AND p.id <> p_leaving) THEN
    RETURN;
  END IF;
  SELECT p.id INTO v_next FROM public.trip_people tp JOIN public.people p ON p.id = tp.person_id
   WHERE tp.trip_id = p_trip_id AND tp.invited_at IS NOT NULL AND p.state = 'member' AND p.id <> p_leaving
   ORDER BY tp.created_at, p.created_at, p.id LIMIT 1;
  IF v_next IS NULL THEN RETURN; END IF;
  IF p_by_self AND NOT t.is_over THEN
    RAISE EXCEPTION 'a trip needs an organizer' USING ERRCODE = '55000', HINT = 'last_organizer', DETAIL = t.name;
  END IF;
  INSERT INTO public.trip_organizers (trip_id, person_id) VALUES (p_trip_id, v_next) ON CONFLICT DO NOTHING;
END; $$;

CREATE OR REPLACE FUNCTION private.keep_competition_organizer(p_competition_id uuid, p_leaving uuid, p_by_self boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c record; v_next uuid;
BEGIN
  SELECT x.name, x.trip_id, x.status IN ('completed', 'canceled')
         OR COALESCE((SELECT t.end_date < current_date FROM public.trips t WHERE t.id = x.trip_id), false) AS is_over
    INTO c
    FROM public.competitions x JOIN public.crews w ON w.id = x.crew_id
   WHERE x.id = p_competition_id AND (x.trip_id IS NULL OR EXISTS (SELECT 1 FROM public.trips t WHERE t.id = x.trip_id))
     FOR NO KEY UPDATE OF x;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.competition_organizers o JOIN public.people p ON p.id = o.person_id
                           WHERE o.competition_id = p_competition_id AND p.state = 'member' AND p.id <> p_leaving
                             AND private.in_competition_pool(p_competition_id, c.trip_id, p.id)) THEN
    RETURN;
  END IF;
  SELECT p.id INTO v_next
    FROM (SELECT tp.person_id, tp.created_at FROM public.trip_people tp
           WHERE tp.trip_id = c.trip_id AND tp.invited_at IS NOT NULL
          UNION ALL
          SELECT cp.person_id, cp.created_at FROM public.competition_people cp
           WHERE c.trip_id IS NULL AND cp.competition_id = p_competition_id) x
    JOIN public.people p ON p.id = x.person_id
   WHERE p.state = 'member' AND p.id <> p_leaving
   ORDER BY x.created_at, p.created_at, p.id LIMIT 1;
  IF v_next IS NULL THEN RETURN; END IF;
  IF p_by_self AND NOT c.is_over THEN
    RAISE EXCEPTION 'a competition needs an organizer' USING ERRCODE = '55000', HINT = 'last_organizer', DETAIL = c.name;
  END IF;
  INSERT INTO public.competition_organizers (competition_id, person_id) VALUES (p_competition_id, v_next) ON CONFLICT DO NOTHING;
END; $$;

-- Is this person the caller? Asked while their login is still on their row.
CREATE OR REPLACE FUNCTION private.is_me(p_person_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.people p WHERE p.id = p_person_id AND p.account_id = (SELECT auth.uid()));
$$;

-- The ways to stop being an organizer: the job is taken away, or the place on the trip or in Who's in is.
-- (Coming off a trip takes its organizer row by cascade, so that case arrives here as the first.)
CREATE OR REPLACE FUNCTION private.organizer_gone() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_comp uuid;
BEGIN
  IF TG_TABLE_NAME = 'trip_organizers' THEN
    PERFORM private.keep_trip_organizer(OLD.trip_id, OLD.person_id, private.is_me(OLD.person_id));
    RETURN NULL;
  ELSIF TG_TABLE_NAME = 'competition_organizers' THEN
    -- Someone already out of it was replaced when they went.
    IF private.in_competition_pool(OLD.competition_id, (SELECT c.trip_id FROM public.competitions c WHERE c.id = OLD.competition_id), OLD.person_id) THEN
      PERFORM private.keep_competition_organizer(OLD.competition_id, OLD.person_id, private.is_me(OLD.person_id));
    END IF;
    RETURN NULL;
  ELSIF TG_TABLE_NAME = 'competition_people' THEN
    v_comp := OLD.competition_id;
  ELSE                                                      -- off a trip, or back to a draft on it
    SELECT c.id INTO v_comp FROM public.competitions c WHERE c.trip_id = OLD.trip_id;
  END IF;
  IF EXISTS (SELECT 1 FROM public.competition_organizers o WHERE o.competition_id = v_comp AND o.person_id = OLD.person_id) THEN
    PERFORM private.keep_competition_organizer(v_comp, OLD.person_id, private.is_me(OLD.person_id));
  END IF;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS organizer_gone ON public.trip_organizers;
CREATE TRIGGER organizer_gone AFTER DELETE ON public.trip_organizers
  FOR EACH ROW EXECUTE FUNCTION private.organizer_gone();
DROP TRIGGER IF EXISTS organizer_gone ON public.competition_organizers;
CREATE TRIGGER organizer_gone AFTER DELETE ON public.competition_organizers
  FOR EACH ROW EXECUTE FUNCTION private.organizer_gone();
DROP TRIGGER IF EXISTS organizer_gone ON public.competition_people;
CREATE TRIGGER organizer_gone AFTER DELETE ON public.competition_people
  FOR EACH ROW EXECUTE FUNCTION private.organizer_gone();
DROP TRIGGER IF EXISTS organizer_gone ON public.trip_people;
CREATE TRIGGER organizer_gone AFTER DELETE ON public.trip_people
  FOR EACH ROW EXECUTE FUNCTION private.organizer_gone();
DROP TRIGGER IF EXISTS organizer_drafted ON public.trip_people;
CREATE TRIGGER organizer_drafted AFTER UPDATE OF invited_at ON public.trip_people
  FOR EACH ROW WHEN (OLD.invited_at IS NOT NULL AND NEW.invited_at IS NULL) EXECUTE FUNCTION private.organizer_gone();

-- And leaving the crew, or deleting the login, with a job still held: a trip that is over keeps its people, and
-- a deleted login goes through no function of ours.
CREATE OR REPLACE FUNCTION private.organizer_left_crew() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
  FOR v_id IN SELECT o.trip_id FROM public.trip_organizers o WHERE o.person_id = OLD.id ORDER BY 1 LOOP
    PERFORM private.keep_trip_organizer(v_id, OLD.id, false);
  END LOOP;
  FOR v_id IN SELECT o.competition_id FROM public.competition_organizers o WHERE o.person_id = OLD.id ORDER BY 1 LOOP
    PERFORM private.keep_competition_organizer(v_id, OLD.id, false);
  END LOOP;
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS organizer_left_crew ON public.people;
CREATE TRIGGER organizer_left_crew AFTER UPDATE OF state ON public.people
  FOR EACH ROW WHEN (OLD.state = 'member' AND NEW.state <> 'member') EXECUTE FUNCTION private.organizer_left_crew();

-- ── 8. What may I do with this ─────────────────────────────────────────────
-- For the server's own checks (P1-20): the same helpers the policies call, which the API does not expose.
-- 'manage'; 'see'; 'locked' (a competition still In planning, whose tile is all they get, D36 (2)); or null, the
-- same answer for a thing that isn't there.
CREATE OR REPLACE FUNCTION public.my_access(p_kind text, p_id uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  CASE p_kind
    WHEN 'crew' THEN
      IF private.is_crew_admin(p_id) THEN RETURN 'manage'; END IF;
      IF (SELECT m.person_id FROM private.me_in(p_id) m) IS NOT NULL THEN RETURN 'see'; END IF;
    WHEN 'trip' THEN
      IF private.can_manage_trip(p_id) THEN RETURN 'manage'; END IF;
      IF p_id IN (SELECT private.my_trip_ids()) THEN RETURN 'see'; END IF;
    WHEN 'competition' THEN
      IF private.can_manage_competition(p_id) THEN RETURN 'manage'; END IF;
      IF private.can_open_competition(p_id) THEN RETURN 'see'; END IF;
      IF p_id IN (SELECT private.my_competition_ids()) THEN RETURN 'locked'; END IF;
    WHEN 'game' THEN
      IF private.can_manage_game(p_id) THEN RETURN 'manage'; END IF;
      IF private.can_see_game(p_id) THEN RETURN 'see'; END IF;
    ELSE RAISE EXCEPTION 'no such kind of thing' USING ERRCODE = '22023';
  END CASE;
  RETURN NULL;
END; $$;

-- ── Who may execute the new ones ───────────────────────────────────────────
-- A replaced function keeps the grants it had.
REVOKE ALL ON FUNCTION
  private.join_person(uuid, uuid), private.contact_corrected(), private.keep_trip_organizer(uuid, uuid, boolean),
  private.keep_competition_organizer(uuid, uuid, boolean), private.is_me(uuid), private.organizer_gone(),
  private.organizer_left_crew(), public.person_invite(uuid), public.invite_sent(uuid, uuid),
  public.email_has_account(uuid, uuid, text), public.my_access(text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.person_invite(uuid), public.invite_sent(uuid, uuid), public.my_access(text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.email_has_account(uuid, uuid, text) TO service_role;

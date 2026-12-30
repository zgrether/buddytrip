-- A crew's settings, archiving and deleting (P3-03, P3-06; CREW_PAGES.md, part 3).
--
--   1. Everyone in a crew is told when its name, color, icon, archived or deleted state changes, on their own topic, so
--      every screen that shows the crew can change without a reload.
--   2. An archived crew takes nobody new: a personal invite, approving someone suggested and a new link are refused. The
--      invite works again once the crew is back. This reverses "a personal invite into an archived crew still works"
--      (CREWS_FOUNDATION.md, section 17, item 23; Zach, 30 Dec).
--   3. An archived or deleted crew keeps its name, color and icon. An admin brings it back first.
--   4. The day it was archived is the database's, as the day it was deleted already is.
--   5. "Delete everything now" is only for a crew that is deleted already.
--
--   6. An index for every key to a person, a game or a crew that had none.
--
-- It changes no row: only functions, triggers, indexes and one policy. The code on `main` works before and after: Home reads
-- itself again for any message on its topic, and nothing else listens there yet.

-- ── 1. Telling the crew ────────────────────────────────────────────────────
-- One message for each person with a login, on `account:`. The crew's own topic can't do it: Home and the Crews tab would
-- need one for each crew, and nobody can join a deleted crew's. It carries what those people could read of the crew
-- when it was sent, so a screen changes what it shows and reads nothing.
CREATE OR REPLACE FUNCTION private.broadcast_crew() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c public.crews := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  PERFORM realtime.send(
            jsonb_build_object('kind', 'crew', 'crewId', c.id, 'name', c.name, 'color', c.color, 'mark', c.mark,
                               'archivedAt', c.archived_at, 'deletedAt', c.deleted_at, 'gone', TG_OP = 'DELETE'),
            'changed', 'account:' || p.account_id, true)
     FROM public.people p
    WHERE p.crew_id = c.id AND p.state = 'member' AND p.account_id IS NOT NULL
      -- Gone for good: only its admins could still see it.
      AND (TG_OP = 'UPDATE' OR c.deleted_at IS NULL OR p.role = 'admin');
  RETURN c;
EXCEPTION WHEN OTHERS THEN RETURN c;       -- a failed send never undoes the write
END; $$;
DROP TRIGGER IF EXISTS live ON public.crews;
CREATE TRIGGER live AFTER UPDATE OF name, color, mark, archived_at, deleted_at ON public.crews
  FOR EACH ROW WHEN ((OLD.name, OLD.color, OLD.mark, OLD.archived_at, OLD.deleted_at)
                     IS DISTINCT FROM (NEW.name, NEW.color, NEW.mark, NEW.archived_at, NEW.deleted_at))
  EXECUTE FUNCTION private.broadcast_crew();
-- Before, while its people are still there to be told.
DROP TRIGGER IF EXISTS live_gone ON public.crews;
CREATE TRIGGER live_gone BEFORE DELETE ON public.crews
  FOR EACH ROW EXECUTE FUNCTION private.broadcast_crew();

-- ── 2. Nobody new in an archived crew ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.invite_preview(p_token uuid)
RETURNS TABLE (status text, kind text, crew_name text, crew_color text, crew_mark text, person_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN i.revoked_at IS NOT NULL OR c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL THEN 'not_valid'
              WHEN i.expires_at IS NOT NULL AND i.expires_at < now() THEN 'not_valid'
              WHEN i.max_uses IS NOT NULL AND i.uses >= i.max_uses THEN 'used'
              WHEN i.kind = 'person' AND p.account_id IS NOT NULL THEN 'used'
              WHEN i.kind = 'person' AND p.left_at IS NOT NULL THEN 'removed'
              ELSE 'ok' END,
         i.kind, c.name, c.color, c.mark, p.name
    FROM public.invites i
    JOIN public.crews c ON c.id = i.crew_id
    LEFT JOIN public.people p ON p.id = i.person_id
   WHERE i.token = p_token;
$$;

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
  IF EXISTS (SELECT 1 FROM public.crews c
              WHERE c.id = i.crew_id AND (c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL)) THEN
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
  -- Declining is allowed: it lets nobody in.
  IF p.crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'this crew is archived or deleted' USING ERRCODE = '55000', HINT = 'crew_ended';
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

DROP POLICY IF EXISTS invites_insert ON public.invites;
CREATE POLICY invites_insert ON public.invites FOR INSERT TO authenticated
  WITH CHECK (private.is_crew_admin(crew_id) AND crew_id IN (SELECT private.my_active_crew_ids()));

-- ── 3 and 4. What stays as it was, and the day it was archived ─────────────
-- Whose crew it is, the policy has already answered: a member's write reaches no row, and so never this.
CREATE OR REPLACE FUNCTION private.crew_keeps_its_look() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.archived_at IS NOT NULL OR OLD.deleted_at IS NOT NULL)
     AND (NEW.name, NEW.color, NEW.mark) IS DISTINCT FROM (OLD.name, OLD.color, OLD.mark) THEN
    RAISE EXCEPTION 'this crew is archived or deleted' USING ERRCODE = '55000', HINT = 'crew_ended';
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS keeps_its_look ON public.crews;
CREATE TRIGGER keeps_its_look BEFORE UPDATE OF name, color, mark ON public.crews
  FOR EACH ROW EXECUTE FUNCTION private.crew_keeps_its_look();

CREATE OR REPLACE FUNCTION private.crew_archive_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.archived_at IS NOT NULL THEN NEW.archived_at := COALESCE(OLD.archived_at, now()); END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS archive_stamp ON public.crews;
CREATE TRIGGER archive_stamp BEFORE UPDATE OF archived_at ON public.crews
  FOR EACH ROW EXECUTE FUNCTION private.crew_archive_stamp();

-- ── 5. Delete everything now ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_crew_now(p_crew_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_crew_admin(p_crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  -- Held, so another admin's Restore is either before this, and it's refused, or after, and there's nothing to restore.
  PERFORM 1 FROM public.crews c WHERE c.id = p_crew_id AND c.deleted_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'this crew is not deleted' USING ERRCODE = '55000', HINT = 'crew_not_deleted';
  END IF;
  DELETE FROM public.games WHERE crew_id = p_crew_id;
  DELETE FROM public.crews WHERE id = p_crew_id;
END; $$;

-- ── Who may call what ──────────────────────────────────────────────────────
-- What is replaced keeps the grants it has. The new ones are triggers', and nobody's to call.
REVOKE ALL ON FUNCTION private.broadcast_crew(), private.crew_keeps_its_look(), private.crew_archive_stamp()
  FROM PUBLIC, anon, authenticated, service_role;

-- ── 6. Deleting a person, a game or a crew finds what points at it ──────────
-- A key with no index makes each delete read the whole other table, once for each person or game that goes. All of
-- them are here: the ones on trips and competitions grow slowly, but are read once for each person in the crew, and an
-- index nobody writes to costs next to nothing. `catalogue.guard.test.ts` asks the same of any new key.
CREATE INDEX IF NOT EXISTS game_organizers_by_granter         ON public.game_organizers (granted_by)        WHERE granted_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS competition_standings_by_person    ON public.competition_standings (person_id)   WHERE person_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS people_by_suggester                ON public.people (suggested_by)               WHERE suggested_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS invites_by_creator                 ON public.invites (created_by)                WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS game_recredits_by_recrediter       ON public.game_recredits (recredited_by)      WHERE recredited_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS trips_by_creator                   ON public.trips (created_by)                  WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS trip_organizers_by_granter         ON public.trip_organizers (granted_by)        WHERE granted_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS competitions_by_creator            ON public.competitions (created_by)           WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS competitions_by_clinch_told        ON public.competitions (clinch_notified_person_id) WHERE clinch_notified_person_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS competition_organizers_by_granter  ON public.competition_organizers (granted_by) WHERE granted_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS competition_names_by_creator       ON public.competition_names (created_by)      WHERE created_by IS NOT NULL;
-- These had an index only for some of their rows, so a delete couldn't use it.
CREATE INDEX IF NOT EXISTS games_by_crew                      ON public.games (crew_id)                     WHERE crew_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS invites_by_crew                    ON public.invites (crew_id);
CREATE INDEX IF NOT EXISTS game_credited_roster_by_game       ON public.game_credited_roster (game_id);

-- A crew's settings, archiving and deleting (P3-03, P3-06; CREW_PAGES.md, part 3).
--
--   1. Everyone in a crew is told when its name, color, icon, archived or deleted state changes, on their own topic, so
--      every screen that shows the crew can change without a reload.
--   2. An archived crew takes nobody new: a personal invite, approving someone suggested and a new link are refused. The
--      invite works again once the crew is back. This reverses "a personal invite into an archived crew still works"
--      (CREWS_FOUNDATION.md, section 17, item 23; Zach, 30 Dec).
--   3. An archived or deleted crew keeps its name, color and icon. An admin brings it back first.
--   4. The day it was archived is the database's, as the day it was deleted already is.
--   5. "Delete everything now" is only for a crew that is deleted already. It ends the crew's 30 days there and then, so
--      nobody sees it or brings it back, and the worker deletes it 200 games at a time. In one go a large crew takes longer
--      than the 8 seconds any call gets, the worker's too, and would never have been deleted. A crew can now be half gone,
--      so once its 30 days are over nothing brings it back, one more call always waits until it is all gone, and nobody
--      is sent anything about games they can't see.
--
--   6. An index for every key to a person, a game or a crew that had none.
--
-- It changes no row: only functions, triggers, indexes, policies and one list of words. The code on `main` works before and after: Home reads
-- itself again for any message on its topic, and nothing else listens there yet.

-- ── 1. Telling the crew ────────────────────────────────────────────────────
-- One message for each person with a login, on `account:`. The crew's own topic can't do it: Home and the Crews tab would
-- need one for each crew, and nobody can join a deleted crew's. It carries what those people could read of the crew
-- when it was sent, so a screen changes what it shows and reads nothing.
-- Its 30 days are over: nobody brings it back.
CREATE OR REPLACE FUNCTION private.crew_is_gone(p_deleted_at timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(p_deleted_at <= now() - interval '30 days', false);
$$;
CREATE OR REPLACE FUNCTION private.broadcast_crew() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM realtime.send(
            jsonb_build_object('kind', 'crew', 'crewId', NEW.id, 'name', NEW.name, 'color', NEW.color, 'mark', NEW.mark,
                               'archivedAt', NEW.archived_at, 'deletedAt', NEW.deleted_at, 'gone', private.crew_is_gone(NEW.deleted_at)),
            'changed', 'account:' || p.account_id, true)
     FROM public.people p
    WHERE p.crew_id = NEW.id AND p.state = 'member' AND p.account_id IS NOT NULL
      -- Gone for good: only its admins could still see it.
      AND (p.role = 'admin' OR NOT private.crew_is_gone(NEW.deleted_at));
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN NULL;       -- a failed send never undoes the write
END; $$;
DROP TRIGGER IF EXISTS live ON public.crews;
CREATE TRIGGER live AFTER UPDATE OF name, color, mark, archived_at, deleted_at ON public.crews
  FOR EACH ROW WHEN ((OLD.name, OLD.color, OLD.mark, OLD.archived_at, OLD.deleted_at)
                     IS DISTINCT FROM (NEW.name, NEW.color, NEW.mark, NEW.archived_at, NEW.deleted_at))
  EXECUTE FUNCTION private.broadcast_crew();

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
-- A crew whose 30 days are over is nobody's, whether the worker has got to it or not.
DROP POLICY IF EXISTS crews_select ON public.crews;
CREATE POLICY crews_select ON public.crews FOR SELECT TO authenticated USING (
  id IN (SELECT private.my_crew_ids()) OR (private.is_crew_admin(id) AND NOT private.crew_is_gone(deleted_at)));
DROP POLICY IF EXISTS crews_update ON public.crews;
CREATE POLICY crews_update ON public.crews FOR UPDATE TO authenticated
  USING (private.is_crew_admin(id) AND NOT private.crew_is_gone(deleted_at)) WITH CHECK (private.is_crew_admin(id));

ALTER TABLE private.signals DROP CONSTRAINT IF EXISTS signals_kind_check;
ALTER TABLE private.signals ADD CONSTRAINT signals_kind_check
  CHECK (kind IN ('deleting_competition', 'detaching_competition', 'crediting_game', 'restoring_scores', 'ending_crew', 'purging_crew'));
CREATE OR REPLACE FUNCTION private.crew_delete_stamp() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- The policy says so too, as of when the request began. This is as of now, once it has waited for a purge that held the
  -- crew, and it goes for our server as well.
  IF NEW.deleted_at IS NULL AND OLD.deleted_at <= clock_timestamp() - interval '30 days' THEN
    RAISE EXCEPTION 'this crew is gone' USING ERRCODE = '55000', HINT = 'crew_gone';
  END IF;
  IF NEW.deleted_at IS NOT NULL AND NOT private.signaled('ending_crew', NEW.id) THEN
    NEW.deleted_at := COALESCE(OLD.deleted_at, now());
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.delete_crew_now(p_crew_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_deleted timestamptz;
BEGIN
  IF NOT private.is_crew_admin(p_crew_id) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  -- Held, so another admin's Restore is either before this, and it's refused, or after, and there's nothing to restore.
  SELECT c.deleted_at INTO v_deleted FROM public.crews c WHERE c.id = p_crew_id FOR UPDATE;
  IF v_deleted IS NULL THEN
    RAISE EXCEPTION 'this crew is not deleted' USING ERRCODE = '55000', HINT = 'crew_not_deleted';
  END IF;
  IF private.crew_is_gone(v_deleted) THEN RETURN; END IF;       -- asked twice
  PERFORM private.signal_on('ending_crew', p_crew_id);
  UPDATE public.crews SET deleted_at = now() - interval '30 days' WHERE id = p_crew_id;
  PERFORM private.signal_off('ending_crew', p_crew_id);
  PERFORM private.enqueue('crew_purge', jsonb_build_object('crewId', p_crew_id), p_crew_id::text || ':now');
END; $$;

-- 200 games a call, and again until there are none: then the crew and everything under it. The worker calls it as before,
-- and each call is an event of its own, with its own tries. What it deletes and the next call are saved together, so one
-- that is cut off leaves both as they were. Two at once take turns.
CREATE OR REPLACE FUNCTION public.purge_crew(p_crew_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.crews c WHERE c.id = p_crew_id AND private.crew_is_gone(c.deleted_at) FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM private.signal_on('purging_crew', p_crew_id);
  DELETE FROM public.games WHERE id IN (SELECT g.id FROM public.games g WHERE g.crew_id = p_crew_id LIMIT 200);
  IF EXISTS (SELECT 1 FROM public.games g WHERE g.crew_id = p_crew_id) THEN
    PERFORM private.enqueue('crew_purge', jsonb_build_object('crewId', p_crew_id), p_crew_id::text || ':now');
  ELSE
    DELETE FROM public.crews WHERE id = p_crew_id;
  END IF;
  PERFORM private.signal_off('purging_crew', p_crew_id);
  RETURN true;
END; $$;

-- Five failed tries and an event is given up on. A crew that is still there is tried again a day later, for as long as it is;
-- each time shows in `events` as dead (WATCHLIST.md).
CREATE OR REPLACE FUNCTION private.purge_again() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue('crew_purge', jsonb_build_object('crewId', c.id), c.id::text || ':now', now() + interval '1 day')
     FROM public.crews c WHERE c.id::text = NEW.payload ->> 'crewId' AND private.crew_is_gone(c.deleted_at);
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS purge_again ON public.events;
CREATE TRIGGER purge_again AFTER UPDATE OF status ON public.events
  FOR EACH ROW WHEN (NEW.status = 'dead' AND OLD.status <> 'dead' AND NEW.kind = 'crew_purge') EXECUTE FUNCTION private.purge_again();

-- Nobody can see a deleted crew's games, so a purge says nothing about them. Until now it sent about five messages a game.
CREATE OR REPLACE FUNCTION private.purging() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM private.signals s WHERE s.txid = txid_current() AND s.kind = 'purging_crew');
$$;
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('people', 'broadcast_people', ''), ('score_entries', 'broadcast_scores', ''),
    ('match_hole_outcomes', 'broadcast_outcomes', ''), ('skins_hole_outcomes', 'broadcast_outcomes', ''),
    ('game_results', 'broadcast_game_signal', '''results'''), ('play_groups', 'broadcast_game_signal', '''config'''),
    ('game_players', 'broadcast_game_signal', '''config'''), ('game_organizers', 'broadcast_game_signal', '''config'''),
    ('game_matches', 'broadcast_game_signal', '''config'''), ('pickem_games', 'broadcast_game_signal', '''config'''),
    ('pickem_slate_games', 'broadcast_game_signal', '''config'''), ('bracket_entrants', 'broadcast_game_signal', '''config'''),
    ('bracket_entrant_members', 'broadcast_game_signal', '''config'''), ('bracket_matches', 'broadcast_game_signal', '''config'''))
    AS v (tbl, fn, arg)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS live_del ON public.%I', t.tbl);
    EXECUTE format('CREATE TRIGGER live_del AFTER DELETE ON public.%I REFERENCING OLD TABLE AS changed
                    FOR EACH STATEMENT WHEN (NOT private.purging()) EXECUTE FUNCTION private.%I(%s)', t.tbl, t.fn, t.arg);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS live ON public.games;
CREATE TRIGGER live AFTER INSERT OR UPDATE OR DELETE ON public.games
  FOR EACH ROW WHEN (NOT private.purging()) EXECUTE FUNCTION private.broadcast_game();

-- ── Who may call what ──────────────────────────────────────────────────────
-- What is replaced keeps the grants it has. The new ones are triggers', and nobody's to call.
REVOKE ALL ON FUNCTION private.broadcast_crew(), private.crew_keeps_its_look(), private.crew_archive_stamp(), private.crew_is_gone(timestamptz),
  private.purge_again(), private.purging() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.crew_is_gone(timestamptz) TO authenticated;      -- the policies call it as whoever is asking
GRANT EXECUTE ON FUNCTION private.purging() TO authenticated, service_role;     -- and so do the triggers; it says nothing about any crew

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

-- Invite emails (P1-37). Our server asks for them to be sent; the worker sends them. Rulings of 26 Dec 2026, on the
-- Phase 0 report. Additive: no table loses a column or a row.
--
--   1. `queue_invites`: an admin's server asks for invites to be emailed. Once a day per address per crew, 50 a day
--      per admin; a send that failed counts for neither.
--   2. `invite_to_send` and `end_invite_send`: what the worker needs to write one, and how it ended. Being sent is
--      now recorded by whoever sent it, not by the browser (`invite_sent` goes in a later migration).
--   3. An invite that couldn't be sent says so, to the crew's admins.
--   4. `postpone_event`: an event that can't be done until later waits without using up a try.
--
-- Previews share this database and have no service role key. Everything here needs it, so a preview can't queue an
-- email that Production's worker would then send.

-- ── What was asked for ─────────────────────────────────────────────────────
-- One row per email asked for, kept two days after it ended: the limits are counted here. It holds a hash of the
-- address, not the address: someone taken out of a crew takes their email with them. `crew_id` and `person_id` have
-- no key on purpose, so that deleting the crew or the person doesn't give the count back.
CREATE TABLE IF NOT EXISTS private.invite_sends (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id   uuid NOT NULL,
  person_id uuid NOT NULL,
  address   bytea NOT NULL,
  token     uuid NOT NULL,             -- the link in the email
  asked_by  uuid REFERENCES public.accounts (id) ON DELETE SET NULL,
  note      text,
  state     text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'sent', 'failed', 'dropped')),
  asked_at  timestamptz NOT NULL DEFAULT now(),
  ended_at  timestamptz
);
CREATE INDEX IF NOT EXISTS invite_sends_by_address ON private.invite_sends (crew_id, address);
CREATE INDEX IF NOT EXISTS invite_sends_by_admin ON private.invite_sends (asked_by);
CREATE INDEX IF NOT EXISTS invite_sends_by_person ON private.invite_sends (person_id);
ALTER TABLE private.invite_sends ENABLE ROW LEVEL SECURITY;      -- and no policy, and no grant to any role
REVOKE ALL ON TABLE private.invite_sends FROM PUBLIC, anon, authenticated, service_role;

-- Beside the address, so only the crew's admins read it. Null: nothing is on its way and nothing went wrong.
ALTER TABLE public.person_contacts ADD COLUMN IF NOT EXISTS send_state text;
ALTER TABLE public.person_contacts DROP CONSTRAINT IF EXISTS person_contacts_send_state_check;
ALTER TABLE public.person_contacts ADD CONSTRAINT person_contacts_send_state_check CHECK (send_state IN ('sending', 'failed'));

CREATE OR REPLACE FUNCTION private.address_hash(p_email text) RETURNS bytea
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT sha256(convert_to(p_email, 'UTF8')); $$;

-- ── The link ───────────────────────────────────────────────────────────────
-- The person's live link, or a new one: what person_invite did, for both of its callers. They check who asks, and
-- hold the person's row.
CREATE OR REPLACE FUNCTION private.invite_link(p_person_id uuid, p_crew_id uuid, p_by uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_token uuid;
BEGIN
  SELECT i.token INTO v_token FROM public.invites i
   WHERE i.person_id = p_person_id AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())
     AND (i.max_uses IS NULL OR i.uses < i.max_uses)
   ORDER BY i.created_at DESC LIMIT 1;
  IF v_token IS NULL THEN
    INSERT INTO public.invites (kind, crew_id, person_id, created_by) VALUES ('person', p_crew_id, p_person_id, p_by)
    RETURNING token INTO v_token;
  END IF;
  RETURN v_token;
END; $$;

CREATE OR REPLACE FUNCTION public.person_invite(p_person_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.people;
BEGIN
  SELECT * INTO p FROM public.people WHERE id = p_person_id FOR UPDATE;      -- two taps make one link
  IF NOT FOUND OR NOT private.is_crew_admin(p.crew_id) OR p.crew_id NOT IN (SELECT private.my_active_crew_ids()) THEN
    RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501';
  END IF;
  IF p.state <> 'pending' THEN
    RAISE EXCEPTION 'only someone who has not joined is invited' USING ERRCODE = '55000', HINT = 'person_not_invited';
  END IF;
  RETURN private.invite_link(p.id, p.crew_id, (SELECT m.person_id FROM private.me_in(p.crew_id) m));
END; $$;

-- ── Asking for them to be sent ─────────────────────────────────────────────
-- The inviter's note is plain text with no web link, because an invite reaches people who never asked for it. A mail
-- app makes a link of a bare "name.word" too, so that counts, and DETAIL says which bit of the note it was.
CREATE OR REPLACE FUNCTION private.check_invite_note(p_note text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE v_note text := NULLIF(btrim(p_note, E' \t\r\n'), ''); v_link text;
BEGIN
  IF length(v_note) > 500 THEN
    RAISE EXCEPTION 'the note is too long' USING ERRCODE = '55000', HINT = 'invite_note_long';
  END IF;
  v_link := substring(normalize(v_note, NFKC) FROM '[^[:space:]]*(?:://|[^[:space:].。][.。][^[:space:][:digit:][:punct:]]{2})[^[:space:]]*');
  IF v_link IS NOT NULL THEN
    RAISE EXCEPTION 'the note has a web link' USING ERRCODE = '55000', HINT = 'invite_note_link', DETAIL = left(v_link, 60);
  END IF;
  RETURN v_note;
END; $$;

-- One answer per person asked about: 'queued'; 'not_invited' (they joined, or aren't an invited person of this crew);
-- 'sent_today' (that address has had this crew's invite in the last day, or it is on its way); 'daily_limit' (the
-- admin's 50). One that can't go doesn't hold up the rest. The day is the last 24 hours.
CREATE OR REPLACE FUNCTION public.queue_invites(p_asker uuid, p_crew_id uuid, p_person_ids uuid[], p_note text DEFAULT NULL)
RETURNS TABLE (person_id uuid, result text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  c_per_admin CONSTANT integer := 50;
  v_by uuid; v_note text; v_left integer; v_person uuid; v_address bytea; v_send uuid;
BEGIN
  SELECT p.id INTO v_by FROM public.people p JOIN public.crews c ON c.id = p.crew_id
   WHERE p.crew_id = p_crew_id AND p.account_id = p_asker AND p.state = 'member' AND p.role = 'admin'
     AND c.deleted_at IS NULL AND c.archived_at IS NULL;
  IF v_by IS NULL THEN RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501'; END IF;
  v_note := private.check_invite_note(p_note);

  -- Two at once, by one admin or for one crew, are counted one after the other. Always in this order.
  PERFORM pg_advisory_xact_lock(hashtextextended('invites by ' || p_asker, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('invites to ' || p_crew_id, 0));
  SELECT c_per_admin - count(*) INTO v_left FROM private.invite_sends s
   WHERE s.asked_by = p_asker AND (s.state = 'queued' OR (s.state = 'sent' AND s.ended_at > now() - interval '24 hours'));

  FOR v_person IN SELECT a.id FROM unnest(p_person_ids) WITH ORDINALITY a (id, n) GROUP BY a.id ORDER BY min(a.n) LOOP
    person_id := v_person;
    PERFORM 1 FROM public.people p WHERE p.id = v_person AND p.crew_id = p_crew_id AND p.state = 'pending' FOR UPDATE;
    IF NOT FOUND THEN result := 'not_invited'; RETURN NEXT; CONTINUE; END IF;
    SELECT private.address_hash(k.email) INTO v_address FROM public.person_contacts k WHERE k.person_id = v_person;
    IF EXISTS (SELECT 1 FROM private.invite_sends s WHERE s.crew_id = p_crew_id AND s.address = v_address
                AND (s.state = 'queued' OR (s.state = 'sent' AND s.ended_at > now() - interval '24 hours'))) THEN
      result := 'sent_today'; RETURN NEXT; CONTINUE;
    END IF;
    IF v_left <= 0 THEN result := 'daily_limit'; RETURN NEXT; CONTINUE; END IF;
    INSERT INTO private.invite_sends (crew_id, person_id, address, token, asked_by, note)
    VALUES (p_crew_id, v_person, v_address, private.invite_link(v_person, p_crew_id, v_by), p_asker, v_note)
    RETURNING id INTO v_send;
    UPDATE public.person_contacts k SET send_state = 'sending' WHERE k.person_id = v_person;
    PERFORM private.enqueue('email_send', jsonb_build_object('inviteSendId', v_send), v_send::text);
    v_left := v_left - 1;
    result := 'queued'; RETURN NEXT;
  END LOOP;
END; $$;

-- ── Sending one ────────────────────────────────────────────────────────────
-- The one place a send ends. Someone who joined, left or had their email corrected meanwhile keeps the state they have.
CREATE OR REPLACE FUNCTION private.end_send(p_send_id uuid, p_outcome text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s private.invite_sends;
BEGIN
  UPDATE private.invite_sends SET state = p_outcome, ended_at = now() WHERE id = p_send_id AND state = 'queued' RETURNING * INTO s;
  IF NOT FOUND THEN RETURN; END IF;
  -- The link ended: their email was corrected, and what went out no longer works.
  IF NOT EXISTS (SELECT 1 FROM public.invites i WHERE i.token = s.token AND i.revoked_at IS NULL) THEN RETURN; END IF;
  UPDATE public.person_contacts SET send_state = CASE WHEN p_outcome = 'failed' THEN 'failed' END WHERE person_id = s.person_id;
  IF p_outcome = 'sent' THEN
    UPDATE public.people SET invited_at = now(), invite_count = invite_count + 1 WHERE id = s.person_id AND state = 'pending';
  ELSE
    BEGIN      -- a sent one is told by the change to `people`
      PERFORM realtime.send(jsonb_build_object('crewId', s.crew_id, 'kind', 'people'), 'changed', 'crew:' || s.crew_id, true);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
END; $$;

-- The send that a claimed event is for. Null once the claim is another worker's.
CREATE OR REPLACE FUNCTION private.claimed_send(p_event_id bigint, p_attempt integer) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT (e.payload ->> 'inviteSendId')::uuid FROM public.events e
   WHERE e.id = p_event_id AND e.kind = 'email_send' AND e.status = 'claimed' AND e.attempts = p_attempt FOR UPDATE;
$$;

-- What goes in the email, read as it is sent. Null when it shouldn't go any more (they joined or were removed, their
-- email was corrected, the crew was archived or deleted, the inviter isn't its admin now), and then it is dropped here.
CREATE OR REPLACE FUNCTION public.invite_to_send(p_event_id bigint, p_attempt integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_send uuid := private.claimed_send(p_event_id, p_attempt); v_mail jsonb;
BEGIN
  SELECT jsonb_build_object(
           'to', k.email, 'token', s.token, 'note', s.note, 'personName', p.name, 'inviterName', me.name,
           'crewName', c.name, 'crewColor', c.color, 'crewMark', c.mark,
           'members', (SELECT count(*) FROM public.people x WHERE x.crew_id = c.id AND x.state = 'member'),
           -- The inviter is named already; then whoever has been in it longest.
           'memberNames', ARRAY(SELECT x.name FROM public.people x WHERE x.crew_id = c.id AND x.state = 'member'
                                 ORDER BY x.id <> me.id, x.created_at, x.id LIMIT 5),
           'games', (SELECT count(*) FROM public.games g WHERE g.crew_id = c.id AND g.status = 'complete'),
           'personGames', (SELECT count(DISTINCT g.id) FROM public.game_players gp JOIN public.games g ON g.id = gp.game_id
                            WHERE gp.person_id = p.id AND g.status = 'complete'))
    INTO v_mail
    FROM private.invite_sends s
    JOIN public.people p ON p.id = s.person_id AND p.state = 'pending'
    JOIN public.person_contacts k ON k.person_id = p.id AND private.address_hash(k.email) = s.address
    JOIN public.invites i ON i.token = s.token AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())
    JOIN public.crews c ON c.id = s.crew_id AND c.deleted_at IS NULL AND c.archived_at IS NULL
    JOIN public.people me ON me.crew_id = c.id AND me.account_id = s.asked_by AND me.state = 'member' AND me.role = 'admin'
   WHERE s.id = v_send AND s.state = 'queued';
  IF v_mail IS NULL AND v_send IS NOT NULL THEN PERFORM private.end_send(v_send, 'dropped'); END IF;
  RETURN v_mail;
END; $$;

-- How it went: 'sent' (the mail service took it), 'failed' (it refused the address for good) or 'dropped' (not to be
-- sent from here). One that may work later is neither: the event fails or is postponed. False: the claim is lost.
CREATE OR REPLACE FUNCTION public.end_invite_send(p_event_id bigint, p_attempt integer, p_outcome text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_send uuid := private.claimed_send(p_event_id, p_attempt);
BEGIN
  IF v_send IS NULL THEN RETURN false; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('sent', 'failed', 'dropped') THEN
    RAISE EXCEPTION 'no such outcome' USING ERRCODE = '22023';
  END IF;
  PERFORM private.end_send(v_send, p_outcome);
  RETURN true;
END; $$;

-- Given up on after five tries, by finish_event or by claim_events.
CREATE OR REPLACE FUNCTION private.invite_send_dead() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.end_send((NEW.payload ->> 'inviteSendId')::uuid, 'failed');
  RETURN NULL;
END; $$;
DROP TRIGGER IF EXISTS invite_send_dead ON public.events;
CREATE TRIGGER invite_send_dead AFTER UPDATE OF status ON public.events
  FOR EACH ROW WHEN (NEW.status = 'dead' AND OLD.status <> 'dead' AND NEW.kind = 'email_send') EXECUTE FUNCTION private.invite_send_dead();

-- As in 002, and whatever was said about the old address goes with it.
CREATE OR REPLACE FUNCTION private.contact_corrected() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.invites SET revoked_at = now() WHERE person_id = NEW.person_id AND revoked_at IS NULL;
  UPDATE public.people SET invited_at = NULL, invite_count = 0 WHERE id = NEW.person_id;
  UPDATE public.person_contacts SET send_state = NULL WHERE person_id = NEW.person_id AND send_state IS NOT NULL;
  RETURN NULL;
END; $$;

-- ── Waiting ────────────────────────────────────────────────────────────────
-- For a claimed event that can't be done yet through no fault of its own (the mail service's daily limit): it waits
-- until then, and this try doesn't count. A day at most, so a wrong date can't lose it. False: the claim is lost.
CREATE OR REPLACE FUNCTION public.postpone_event(p_event_id bigint, p_attempt integer, p_until timestamptz, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.events e
     SET status = 'queued', attempts = e.attempts - 1, last_error = p_reason,
         run_after = LEAST(GREATEST(p_until, now() + interval '30 seconds'), now() + interval '25 hours')
   WHERE e.id = p_event_id AND e.status = 'claimed' AND e.attempts = p_attempt;
  RETURN FOUND;
EXCEPTION WHEN unique_violation THEN      -- a newer one with its key is waiting, and does the work
  UPDATE public.events e SET status = 'done', last_error = p_reason WHERE e.id = p_event_id;
  RETURN true;
END; $$;

-- As in 006, and sends that ended two days ago: past any limit they count for.
CREATE OR REPLACE FUNCTION private.prune_events() RETURNS void
LANGUAGE sql SET search_path = '' AS $$
  DELETE FROM public.events WHERE status = 'done' AND claimed_at < now() - interval '7 days';
  DELETE FROM private.invite_sends WHERE state <> 'queued' AND ended_at < now() - interval '2 days';
$$;

-- ── Who may execute the new ones ───────────────────────────────────────────
-- A replaced function keeps the grants it had. The new ones are for our server and the worker alone.
REVOKE ALL ON FUNCTION
  private.address_hash(text), private.invite_link(uuid, uuid, uuid), private.check_invite_note(text),
  private.end_send(uuid, text), private.claimed_send(bigint, integer), private.invite_send_dead(),
  public.queue_invites(uuid, uuid, uuid[], text), public.invite_to_send(bigint, integer),
  public.end_invite_send(bigint, integer, text), public.postpone_event(bigint, integer, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.queue_invites(uuid, uuid, uuid[], text), public.invite_to_send(bigint, integer),
  public.end_invite_send(bigint, integer, text), public.postpone_event(bigint, integer, timestamptz, text)
  TO service_role;

-- The invite rules (P3-07; CREW_PAGES.md, part 4).
--
--   1. The hash of an address, and the key behind it. Our server makes the hash (HMAC-SHA256 with EMAIL_HASH_KEY), so
--      the database holds neither the key nor, for someone who said stop, their address.
--   2. The stop list. "Take me out and don't email me again" covers every crew they were invited or suggested to, and
--      is checked when an admin saves an email and again just before each send.
--   3. Three invites a day to one address, across every crew. The record of sends holds the keyed hash, not a plain one.
--   4. A refused address is told apart from one we gave up on. Only the first starts the 30 days (`failed_at`).
--   5. An invite can be answered in the app: what is waiting for me, join, decline. By the confirmed sign-in email.
--   6. The invite says who sent it, and the email names nobody else.
--
-- The code on `main` works before and after: `queue_invites` still takes its four arguments, and the old form of
-- `invite_to_send` stays until 020, with no other member's name in its answer. Nothing sends that didn't before.
-- It removes one column, the plain hash in the two-day record of sends, which only functions replaced here read.

-- ── 1. The hash and its key ────────────────────────────────────────────────
-- 64 hex characters, so an address can't end up in one by mistake.
ALTER TABLE public.person_contacts
  ADD COLUMN IF NOT EXISTS address_hash text CONSTRAINT person_contacts_address_hash_check CHECK (address_hash ~ '^[0-9a-f]{64}$'),
  ADD COLUMN IF NOT EXISTS failed_at    timestamptz,        -- the address was refused, or it bounced; the 30 days count from here
  ADD COLUMN IF NOT EXISTS declined_at  timestamptz;        -- they dismissed the card
CREATE INDEX IF NOT EXISTS person_contacts_by_email ON public.person_contacts (email);
CREATE INDEX IF NOT EXISTS person_contacts_by_hash  ON public.person_contacts (address_hash) WHERE address_hash IS NOT NULL;
-- An admin reads every column but the hash. A column added later is hidden until it is named here.
REVOKE SELECT ON TABLE public.person_contacts FROM authenticated;
GRANT SELECT (person_id, crew_id, email, is_suggestion, created_at, send_state, failed_at, declined_at)
  ON TABLE public.person_contacts TO authenticated;

-- What the key makes from a fixed word: it can't be turned back into the key. With another key nobody on the stop list
-- would be found, so it is refused like a missing one. The first key used is the one that counts.
CREATE TABLE IF NOT EXISTS private.email_key (
  one   boolean PRIMARY KEY DEFAULT true CHECK (one),
  print text NOT NULL CHECK (print ~ '^[0-9a-f]{64}$')
);
ALTER TABLE private.email_key ENABLE ROW LEVEL SECURITY;      -- and no policy, and no grant to any role
REVOKE ALL ON TABLE private.email_key FROM PUBLIC, anon, authenticated, service_role;

-- No HINT: this is our mistake, not something to tell a person.
CREATE OR REPLACE FUNCTION private.check_email_key(p_key_print text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_key_print IS NULL OR p_key_print !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'EMAIL_HASH_KEY is missing' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.email_key (print) VALUES (p_key_print) ON CONFLICT DO NOTHING;
  IF p_key_print IS DISTINCT FROM (SELECT k.print FROM private.email_key k) THEN
    RAISE EXCEPTION 'EMAIL_HASH_KEY is not the key this database has seen' USING ERRCODE = '22023';
  END IF;
END; $$;

-- Whatever counts or stops emails to one address takes turns, and needs its hash. An address sent here by mistake is
-- refused before a CHECK can write it in the log.
CREATE OR REPLACE FUNCTION private.hold_address(p_hash text) RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'no hash of the address' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('emails to ' || p_hash, 0));
END; $$;

-- ── 2. The stop list ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS private.stopped_addresses (
  address_hash text PRIMARY KEY CHECK (address_hash ~ '^[0-9a-f]{64}$'),
  stopped_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.stopped_addresses ENABLE ROW LEVEL SECURITY;      -- and no policy, and no grant to any role
REVOKE ALL ON TABLE private.stopped_addresses FROM PUBLIC, anon, authenticated, service_role;

-- Making an account with the address, and confirming it, lifts the stop. Nothing is written for that: a stop from
-- before then doesn't count, and one from after it does.
CREATE OR REPLACE FUNCTION private.is_stopped(p_hash text, p_email text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM private.stopped_addresses s WHERE s.address_hash = p_hash
                  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.email = lower(btrim(p_email)) AND u.is_sso_user = false
                                   AND u.email_confirmed_at > s.stopped_at));
$$;

-- 015's count of email checks, for any number at once. Sixty an hour for each person, whatever they ask about.
CREATE OR REPLACE FUNCTION private.count_lookups(p_asker uuid, p_many integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c_per_hour CONSTANT integer := 60; v_count integer;
BEGIN
  IF p_many <= c_per_hour THEN
    INSERT INTO private.account_lookups AS l (account_id, count) VALUES (p_asker, p_many)
    ON CONFLICT (account_id) DO UPDATE
       SET count      = CASE WHEN l.hour_began <= now() - interval '1 hour' THEN p_many ELSE l.count + p_many END,
           hour_began = CASE WHEN l.hour_began <= now() - interval '1 hour' THEN now() ELSE l.hour_began END
     WHERE l.count + p_many <= c_per_hour OR l.hour_began <= now() - interval '1 hour'
    RETURNING l.count INTO v_count;
  END IF;
  IF v_count IS NULL THEN
    RAISE EXCEPTION 'too many email checks this hour' USING ERRCODE = '55000', HINT = 'lookup_limit';
  END IF;
END; $$;
CREATE OR REPLACE FUNCTION private.look_up_account(p_asker uuid, p_email text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.count_lookups(p_asker, 1);
  RETURN EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(btrim(p_email)));
END; $$;

-- Which of these addresses can't be invited, before an admin saves them. p_hashes: {email: hash}. Only our server asks,
-- for someone signed in. Past the limit it answers nothing, the save goes through, and the check before the send holds.
CREATE OR REPLACE FUNCTION public.stopped_emails(p_asker uuid, p_hashes jsonb, p_key_print text) RETURNS SETOF text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.check_email_key(p_key_print);
  PERFORM private.count_lookups(p_asker, (SELECT count(*) FROM jsonb_object_keys(p_hashes))::integer);
  RETURN QUERY SELECT h.key FROM jsonb_each_text(p_hashes) h WHERE private.is_stopped(h.value, h.key);
END; $$;

-- The button on the stop page. Our server has checked the link's signature, so the hash is one we made. Every crew they
-- were invited or suggested to: with results they become a past member, without they go, as remove_person does. A crew
-- they joined holds no email of theirs, and isn't touched. A row that was never emailed has no hash yet: it is found by
-- its address, through one that has.
CREATE OR REPLACE FUNCTION public.stop_invites(p_address_hash text, p_key_print text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_person uuid;
BEGIN
  PERFORM private.check_email_key(p_key_print);
  PERFORM private.hold_address(p_address_hash);
  INSERT INTO private.stopped_addresses (address_hash) VALUES (p_address_hash)
  ON CONFLICT (address_hash) DO UPDATE SET stopped_at = now();
  FOR v_person IN
    SELECT k.person_id FROM public.person_contacts k
     WHERE k.address_hash = p_address_hash
        OR k.email IN (SELECT x.email FROM public.person_contacts x WHERE x.address_hash = p_address_hash)
     ORDER BY k.person_id
  LOOP
    PERFORM private.person_leaves(v_person);
  END LOOP;
END; $$;

-- Allow invites again. It puts them back in no crew.
CREATE OR REPLACE FUNCTION public.allow_invites(p_address_hash text, p_key_print text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.check_email_key(p_key_print);
  PERFORM private.hold_address(p_address_hash);
  DELETE FROM private.stopped_addresses WHERE address_hash = p_address_hash;
END; $$;

-- Which of its two buttons the stop page shows. It says nothing about crews, results or accounts.
CREATE OR REPLACE FUNCTION public.invites_stopped(p_address_hash text, p_key_print text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.check_email_key(p_key_print);
  RETURN EXISTS (SELECT 1 FROM private.stopped_addresses s WHERE s.address_hash = p_address_hash);
END; $$;

-- ── 3. The record of sends ─────────────────────────────────────────────────
-- The plain hash goes: anyone with a list of addresses could have matched it. The rows from before have none, for the
-- two days they are kept.
ALTER TABLE private.invite_sends
  ADD COLUMN IF NOT EXISTS address_hash text CONSTRAINT invite_sends_address_hash_check CHECK (address_hash ~ '^[0-9a-f]{64}$'),
  ADD COLUMN IF NOT EXISTS failed_before timestamptz;       -- `failed_at` as it was: put back if this one never goes
ALTER TABLE private.invite_sends DROP COLUMN IF EXISTS address;       -- and its index
CREATE INDEX IF NOT EXISTS invite_sends_by_hash ON private.invite_sends (address_hash) WHERE address_hash IS NOT NULL;

-- Why this address can't have another now, or null. One a day from each crew, three a day from all of them. One on its
-- way counts, and a failed one doesn't. `p_token` finds the crew's own when there was no key to make a hash with.
CREATE OR REPLACE FUNCTION private.address_limit(p_crew_id uuid, p_hash text, p_token uuid, p_except uuid DEFAULT NULL) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN count(*) FILTER (WHERE s.crew_id = p_crew_id) > 0 THEN 'sent_today'
              WHEN count(*) FILTER (WHERE s.address_hash = p_hash) >= 3 THEN 'address_limit' END
    FROM private.invite_sends s
   WHERE (s.address_hash = p_hash OR (s.crew_id = p_crew_id AND s.token = p_token)) AND s.id IS DISTINCT FROM p_except
     AND (s.state = 'queued' OR (s.state = 'sent' AND s.ended_at > now() - interval '24 hours'));
$$;

-- As in 007, and the link is the last one who asked's: the page names whoever the newest email names.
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
  ELSE
    UPDATE public.invites SET created_by = p_by WHERE token = v_token AND created_by IS DISTINCT FROM p_by;
  END IF;
  RETURN v_token;
END; $$;

-- As in 007, and not for someone who dismissed the card.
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
  IF EXISTS (SELECT 1 FROM public.person_contacts k WHERE k.person_id = p.id AND k.declined_at IS NOT NULL) THEN
    RAISE EXCEPTION 'they turned this invite down' USING ERRCODE = '55000', HINT = 'invite_declined';
  END IF;
  RETURN private.invite_link(p.id, p.crew_id, (SELECT m.person_id FROM private.me_in(p.crew_id) m));
END; $$;

-- An admin's login can add an invite row itself, and could have named anyone as its maker. The page shows that name now.
CREATE OR REPLACE FUNCTION private.invite_maker() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.created_by := (SELECT m.person_id FROM private.me_in(NEW.crew_id) m);
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS maker ON public.invites;
CREATE TRIGGER maker BEFORE INSERT ON public.invites
  FOR EACH ROW WHEN (CURRENT_USER = 'authenticated') EXECUTE FUNCTION private.invite_maker();

-- Replaces 007's. p_hashes: {email: hash}, for the addresses our server read. One it has no hash for (the key is
-- missing, or the email was corrected a moment ago) is queued all the same: it can't be sent without one, and everything
-- here is looked at again then. New answers: 'declined', 'stopped' (and they are taken out, as if they had pressed the
-- button after they were added), 'address_limit'.
DROP FUNCTION IF EXISTS public.queue_invites(uuid, uuid, uuid[], text);
CREATE OR REPLACE FUNCTION public.queue_invites(p_asker uuid, p_crew_id uuid, p_person_ids uuid[], p_note text DEFAULT NULL,
                                                p_hashes jsonb DEFAULT NULL, p_key_print text DEFAULT NULL)
RETURNS TABLE (person_id uuid, result text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_column
DECLARE
  c_per_admin CONSTANT integer := 50;
  v_by uuid; v_note text; v_left integer; v_person uuid; v_hash text; v_send uuid; v_token uuid; k public.person_contacts;
BEGIN
  SELECT p.id INTO v_by FROM public.people p JOIN public.crews c ON c.id = p.crew_id
   WHERE p.crew_id = p_crew_id AND p.account_id = p_asker AND p.state = 'member' AND p.role = 'admin'
     AND c.deleted_at IS NULL AND c.archived_at IS NULL;
  IF v_by IS NULL THEN RAISE EXCEPTION 'not an admin of this crew' USING ERRCODE = '42501'; END IF;
  v_note := private.check_invite_note(p_note);
  IF p_hashes IS NOT NULL THEN PERFORM private.check_email_key(p_key_print); END IF;

  -- Two at once, by one admin, for one crew or to one address, are counted one after the other. Always in this order.
  PERFORM pg_advisory_xact_lock(hashtextextended('invites by ' || p_asker, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('invites to ' || p_crew_id, 0));
  FOR v_hash IN SELECT DISTINCT h.value FROM jsonb_each_text(p_hashes) h ORDER BY 1 LOOP PERFORM private.hold_address(v_hash); END LOOP;
  SELECT c_per_admin - count(*) INTO v_left FROM private.invite_sends s
   WHERE s.asked_by = p_asker AND (s.state = 'queued' OR (s.state = 'sent' AND s.ended_at > now() - interval '24 hours'));

  FOR v_person IN SELECT a.id FROM unnest(p_person_ids) WITH ORDINALITY a (id, n) GROUP BY a.id ORDER BY min(a.n) LOOP
    person_id := v_person;
    PERFORM 1 FROM public.people p WHERE p.id = v_person AND p.crew_id = p_crew_id AND p.state = 'pending' FOR UPDATE;
    IF NOT FOUND THEN result := 'not_invited'; RETURN NEXT; CONTINUE; END IF;
    SELECT * INTO k FROM public.person_contacts x WHERE x.person_id = v_person;
    IF k.declined_at IS NOT NULL THEN result := 'declined'; RETURN NEXT; CONTINUE; END IF;
    v_hash := p_hashes ->> k.email;
    IF private.is_stopped(v_hash, k.email) THEN
      PERFORM private.person_leaves(v_person);
      result := 'stopped'; RETURN NEXT; CONTINUE;
    END IF;
    v_token := (SELECT i.token FROM public.invites i WHERE i.person_id = v_person AND i.revoked_at IS NULL ORDER BY i.created_at DESC LIMIT 1);
    result := private.address_limit(p_crew_id, v_hash, v_token);
    IF result IS NOT NULL THEN RETURN NEXT; CONTINUE; END IF;
    IF v_left <= 0 THEN result := 'daily_limit'; RETURN NEXT; CONTINUE; END IF;
    INSERT INTO private.invite_sends (crew_id, person_id, address_hash, token, asked_by, note, failed_before)
    VALUES (p_crew_id, v_person, v_hash, private.invite_link(v_person, p_crew_id, v_by), p_asker, v_note, k.failed_at)
    RETURNING id INTO v_send;
    -- Really on its way, so the 30 days stop here and not before.
    UPDATE public.person_contacts x SET send_state = 'sending', failed_at = NULL, address_hash = COALESCE(v_hash, x.address_hash)
     WHERE x.person_id = v_person;
    PERFORM private.enqueue('email_send', jsonb_build_object('inviteSendId', v_send), v_send::text);
    v_left := v_left - 1;
    result := 'queued'; RETURN NEXT;
  END LOOP;
END; $$;

-- ── 4. How a send ends ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.tell_people_changed(p_crew_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM realtime.send(jsonb_build_object('crewId', p_crew_id, 'kind', 'people'), 'changed', 'crew:' || p_crew_id, true);
EXCEPTION WHEN OTHERS THEN NULL;      -- a failed send never undoes the write
END; $$;

-- As in 007, and two ways to fail: 'refused' is about the address and starts the 30 days; 'failed' is about us or the
-- mail service, and doesn't. One dropped before it was tried leaves the count as it was before it was asked for.
CREATE OR REPLACE FUNCTION private.end_send(p_send_id uuid, p_outcome text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE s private.invite_sends;
BEGIN
  UPDATE private.invite_sends SET state = CASE p_outcome WHEN 'refused' THEN 'failed' ELSE p_outcome END, ended_at = now()
   WHERE id = p_send_id AND state = 'queued' RETURNING * INTO s;
  IF NOT FOUND THEN RETURN; END IF;
  -- The link ended: their email was corrected, and what went out no longer works.
  IF NOT EXISTS (SELECT 1 FROM public.invites i WHERE i.token = s.token AND i.revoked_at IS NULL) THEN RETURN; END IF;
  UPDATE public.person_contacts
     SET failed_at  = CASE p_outcome WHEN 'refused' THEN now() WHEN 'dropped' THEN s.failed_before END,
         send_state = CASE WHEN p_outcome IN ('failed', 'refused') OR (p_outcome = 'dropped' AND s.failed_before IS NOT NULL) THEN 'failed' END
   WHERE person_id = s.person_id;
  IF p_outcome = 'sent' THEN
    UPDATE public.people SET invited_at = now(), invite_count = invite_count + 1 WHERE id = s.person_id AND state = 'pending';
  ELSE
    PERFORM private.tell_people_changed(s.crew_id);      -- a sent one is told by the change to `people`
  END IF;
END; $$;

-- As in 007, and 'refused': the mail service won't take this address. 'failed' stays for any other end, and for the
-- code that is out now, which can't tell the two apart.
CREATE OR REPLACE FUNCTION public.end_invite_send(p_event_id bigint, p_attempt integer, p_outcome text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_send uuid := private.claimed_send(p_event_id, p_attempt);
BEGIN
  IF v_send IS NULL THEN RETURN false; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('sent', 'refused', 'failed', 'dropped') THEN
    RAISE EXCEPTION 'no such outcome' USING ERRCODE = '22023';
  END IF;
  PERFORM private.end_send(v_send, p_outcome);
  RETURN true;
END; $$;

-- As in 007, and whatever was known about the old address goes with it.
CREATE OR REPLACE FUNCTION private.contact_corrected() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.invites SET revoked_at = now() WHERE person_id = NEW.person_id AND revoked_at IS NULL;
  UPDATE public.people SET invited_at = NULL, invite_count = 0 WHERE id = NEW.person_id;
  UPDATE public.person_contacts SET send_state = NULL, failed_at = NULL, declined_at = NULL, address_hash = NULL
   WHERE person_id = NEW.person_id;
  RETURN NULL;
END; $$;

-- ── What goes in the email ─────────────────────────────────────────────────
-- 007's, without the other members' names or how many games there are: a typo would send them to a stranger. `played`:
-- they are in a finished game of the crew. Null when it shouldn't go any more (see 007).
CREATE OR REPLACE FUNCTION private.invite_mail(p_send_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
           'to', k.email, 'token', s.token, 'note', s.note, 'personName', p.name, 'inviterName', me.name,
           'crewName', c.name, 'crewColor', c.color, 'crewMark', c.mark,
           'played', EXISTS (SELECT 1 FROM public.game_players gp JOIN public.games g ON g.id = gp.game_id
                              WHERE gp.person_id = p.id AND g.status = 'complete'))
    FROM private.invite_sends s
    JOIN public.people p ON p.id = s.person_id AND p.state = 'pending'
    JOIN public.person_contacts k ON k.person_id = p.id AND k.declined_at IS NULL
    JOIN public.invites i ON i.token = s.token AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())
    JOIN public.crews c ON c.id = s.crew_id AND c.deleted_at IS NULL AND c.archived_at IS NULL
    JOIN public.people me ON me.crew_id = c.id AND me.account_id = s.asked_by AND me.state = 'member' AND me.role = 'admin'
   WHERE s.id = p_send_id AND s.state = 'queued';
$$;

-- The first of two steps: where it would go, so our server can make the hash. Null: dropped, or not this worker's.
CREATE OR REPLACE FUNCTION public.invite_send_address(p_event_id bigint, p_attempt integer) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_send uuid := private.claimed_send(p_event_id, p_attempt); v_mail jsonb := private.invite_mail(v_send);
BEGIN
  IF v_mail IS NULL AND v_send IS NOT NULL THEN PERFORM private.end_send(v_send, 'dropped'); END IF;
  RETURN v_mail ->> 'to';
END; $$;

-- The second: the hash in, the words out. No hash, no words, so nothing is sent without this check. A stopped address
-- was saved by a login that called add_person itself, or while the check couldn't be made: they are taken out as if they
-- had pressed the button after that. One over a limit is dropped.
CREATE OR REPLACE FUNCTION public.invite_to_send(p_event_id bigint, p_attempt integer, p_address_hash text, p_key_print text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_send uuid := private.claimed_send(p_event_id, p_attempt); v_mail jsonb; s private.invite_sends;
BEGIN
  PERFORM private.check_email_key(p_key_print);
  PERFORM private.hold_address(p_address_hash);
  v_mail := private.invite_mail(v_send);
  IF v_mail IS NULL THEN
    IF v_send IS NOT NULL THEN PERFORM private.end_send(v_send, 'dropped'); END IF;
    RETURN NULL;
  END IF;
  UPDATE private.invite_sends SET address_hash = p_address_hash WHERE id = v_send RETURNING * INTO s;
  UPDATE public.person_contacts SET address_hash = p_address_hash WHERE person_id = s.person_id;
  IF private.is_stopped(p_address_hash, v_mail ->> 'to') THEN
    PERFORM private.end_send(v_send, 'dropped');
    PERFORM private.person_leaves(s.person_id);
    RETURN NULL;
  END IF;
  IF private.address_limit(s.crew_id, p_address_hash, s.token, v_send) IS NOT NULL THEN
    PERFORM private.end_send(v_send, 'dropped');
    RETURN NULL;
  END IF;
  RETURN v_mail;
END; $$;

-- 007's form, for the code that is out now; 020 drops it. It names nobody and counts nothing. It can't check the stop
-- list, so once anyone is on that, it sends nothing.
CREATE OR REPLACE FUNCTION public.invite_to_send(p_event_id bigint, p_attempt integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_send uuid := private.claimed_send(p_event_id, p_attempt); v_mail jsonb := private.invite_mail(v_send);
BEGIN
  IF EXISTS (SELECT 1 FROM private.stopped_addresses) THEN
    RAISE EXCEPTION 'this version can''t check who stopped invites' USING ERRCODE = '22023';
  END IF;
  IF v_mail IS NULL AND v_send IS NOT NULL THEN PERFORM private.end_send(v_send, 'dropped'); END IF;
  RETURN v_mail || '{"memberNames": [], "games": 0, "personGames": 0}';
END; $$;
DROP FUNCTION IF EXISTS private.address_hash(text);      -- the plain one: nothing calls it now

-- ── 5. Answering an invite ─────────────────────────────────────────────────
-- The address the caller signs in with, once they have shown it is theirs. Null for anyone else.
CREATE OR REPLACE FUNCTION private.my_confirmed_email() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT lower(u.email) FROM auth.users u JOIN public.accounts a ON a.id = u.id
   WHERE u.id = (SELECT auth.uid()) AND u.email_confirmed_at IS NOT NULL;
$$;

-- As in 002, and an invited admin is one only with the invited email confirmed.
CREATE OR REPLACE FUNCTION private.join_person(p_person_id uuid, p_account_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_invited_as boolean; v_request uuid;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.person_contacts c JOIN auth.users u ON lower(u.email) = c.email
                  WHERE c.person_id = p_person_id AND u.id = p_account_id AND u.email_confirmed_at IS NOT NULL) INTO v_invited_as;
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

-- The Invited cards: crews that asked for me. Asked means an admin sent an invite or copied its link, so someone who is
-- only listed (added and not sent, or from v1) isn't shown one.
CREATE OR REPLACE FUNCTION public.my_waiting_invites()
RETURNS TABLE (person_id uuid, crew_id uuid, crew_name text, crew_color text, crew_mark text, person_name text, inviter_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, c.id, c.name, c.color, c.mark, p.name, asked.inviter
    FROM public.person_contacts k
    JOIN public.people p ON p.id = k.person_id AND p.state = 'pending'
    JOIN public.crews c ON c.id = k.crew_id AND c.deleted_at IS NULL AND c.archived_at IS NULL
    CROSS JOIN LATERAL (
      SELECT i.created_at, (SELECT m.name FROM public.people m WHERE m.id = i.created_by AND m.crew_id = c.id AND m.state = 'member') AS inviter
        FROM public.invites i
       WHERE i.person_id = p.id AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())
         AND (i.max_uses IS NULL OR i.uses < i.max_uses)
       ORDER BY i.created_at DESC LIMIT 1) asked
   WHERE k.email = (SELECT private.my_confirmed_email()) AND NOT k.is_suggestion AND k.declined_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.people x WHERE x.crew_id = c.id AND x.account_id = (SELECT auth.uid()) AND x.state <> 'suggested')
   ORDER BY asked.created_at DESC, c.id;
$$;

-- Join on a card. One that isn't mine and one that isn't there are refused alike.
CREATE OR REPLACE FUNCTION public.join_waiting_invite(p_person_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid;
BEGIN
  -- The link first and then the person, as accept_invite does, so that the two at once take turns.
  IF p_person_id IN (SELECT w.person_id FROM public.my_waiting_invites() w) THEN
    PERFORM 1 FROM public.invites i WHERE i.person_id = p_person_id ORDER BY i.id FOR UPDATE;
    PERFORM 1 FROM public.people p WHERE p.id = p_person_id FOR UPDATE;
    SELECT w.crew_id INTO v_crew FROM public.my_waiting_invites() w WHERE w.person_id = p_person_id;
  END IF;
  IF v_crew IS NULL THEN RAISE EXCEPTION 'not your invite' USING ERRCODE = '42501'; END IF;
  PERFORM private.join_person(p_person_id, (SELECT auth.uid()));
  UPDATE public.invites SET uses = uses + 1 WHERE person_id = p_person_id AND revoked_at IS NULL;
  RETURN v_crew;
END; $$;

-- Dismiss: this crew only. It ends the link, and the crew's admins see it. Said twice, the first stays.
CREATE OR REPLACE FUNCTION public.decline_waiting_invite(p_person_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_crew uuid; v_declined timestamptz;
BEGIN
  PERFORM 1 FROM public.invites i WHERE i.person_id = p_person_id ORDER BY i.id FOR UPDATE;
  SELECT p.crew_id, k.declined_at INTO v_crew, v_declined
    FROM public.people p JOIN public.person_contacts k ON k.person_id = p.id
   WHERE p.id = p_person_id AND p.state = 'pending' AND k.email = private.my_confirmed_email() FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'not your invite' USING ERRCODE = '42501'; END IF;
  IF v_declined IS NOT NULL THEN RETURN; END IF;
  UPDATE public.person_contacts SET declined_at = now(), send_state = NULL, failed_at = NULL WHERE person_id = p_person_id;
  UPDATE public.invites SET revoked_at = now() WHERE person_id = p_person_id AND revoked_at IS NULL;
  PERFORM private.tell_people_changed(v_crew);
END; $$;

-- ── 6. What an invite says ─────────────────────────────────────────────────
-- As in 018, and who sent it, while they are still in the crew. A declined one is over, whatever its link says. Another
-- column means dropping it first; its readers take columns by name.
DROP FUNCTION IF EXISTS public.invite_preview(uuid);
CREATE FUNCTION public.invite_preview(p_token uuid)
RETURNS TABLE (status text, kind text, crew_name text, crew_color text, crew_mark text, person_name text, inviter_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN i.revoked_at IS NOT NULL OR c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL OR k.declined_at IS NOT NULL THEN 'not_valid'
              WHEN i.expires_at IS NOT NULL AND i.expires_at < now() THEN 'not_valid'
              WHEN i.max_uses IS NOT NULL AND i.uses >= i.max_uses THEN 'used'
              WHEN i.kind = 'person' AND p.account_id IS NOT NULL THEN 'used'
              WHEN i.kind = 'person' AND p.left_at IS NOT NULL THEN 'removed'
              ELSE 'ok' END,
         i.kind, c.name, c.color, c.mark, p.name,
         CASE WHEN i.kind = 'person' THEN
           (SELECT m.name FROM public.people m WHERE m.id = i.created_by AND m.crew_id = c.id AND m.state = 'member') END
    FROM public.invites i
    JOIN public.crews c ON c.id = i.crew_id
    LEFT JOIN public.people p ON p.id = i.person_id
    LEFT JOIN public.person_contacts k ON k.person_id = i.person_id
   WHERE i.token = p_token;
$$;

-- "Is this you?": for someone signed in who holds the link. The invited address, while the invite works; whether it is
-- the one they confirmed; and whether they are in the crew, or waiting for an admin, already.
CREATE OR REPLACE FUNCTION public.invite_and_me(p_token uuid)
RETURNS TABLE (invited_email text, is_mine boolean, in_crew boolean, asked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me) THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT k.email, COALESCE(k.email = private.my_confirmed_email(), false),
         EXISTS (SELECT 1 FROM public.people x WHERE x.crew_id = i.crew_id AND x.account_id = v_me AND x.state = 'member'),
         EXISTS (SELECT 1 FROM public.people x WHERE x.crew_id = i.crew_id AND x.account_id = v_me AND x.state = 'suggested')
    FROM public.invites i
    LEFT JOIN public.person_contacts k ON k.person_id = i.person_id
          AND (SELECT v.status FROM public.invite_preview(p_token) v) = 'ok'
   WHERE i.token = p_token;
END; $$;

-- As in 018, and a declined one isn't valid even if an admin's login brings its link back.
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
  IF EXISTS (SELECT 1 FROM public.person_contacts k WHERE k.person_id = p.id AND k.declined_at IS NOT NULL) THEN
    RAISE EXCEPTION 'this invite is not valid' USING ERRCODE = '55000', HINT = 'invite_not_valid';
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

-- ── Who may call what ──────────────────────────────────────────────────────
-- What is replaced keeps the grants it has. Two were dropped and made again, so theirs are here with the new ones.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'private.check_email_key(text)', 'private.hold_address(text)', 'private.is_stopped(text, text)', 'private.count_lookups(uuid, integer)',
    'private.address_limit(uuid, text, uuid, uuid)', 'private.invite_maker()', 'private.tell_people_changed(uuid)',
    'private.invite_mail(uuid)', 'private.my_confirmed_email()',
    'public.stopped_emails(uuid, jsonb, text)', 'public.stop_invites(text, text)', 'public.allow_invites(text, text)',
    'public.invites_stopped(text, text)', 'public.queue_invites(uuid, uuid, uuid[], text, jsonb, text)',
    'public.invite_send_address(bigint, integer)', 'public.invite_to_send(bigint, integer, text, text)',
    'public.my_waiting_invites()', 'public.join_waiting_invite(uuid)', 'public.decline_waiting_invite(uuid)',
    'public.invite_and_me(uuid)', 'public.invite_preview(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.stopped_emails(uuid, jsonb, text), public.stop_invites(text, text), public.allow_invites(text, text),
  public.invites_stopped(text, text), public.queue_invites(uuid, uuid, uuid[], text, jsonb, text),
  public.invite_send_address(bigint, integer), public.invite_to_send(bigint, integer, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.my_waiting_invites(), public.join_waiting_invite(uuid), public.decline_waiting_invite(uuid),
  public.invite_and_me(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_preview(uuid) TO anon, authenticated, service_role;

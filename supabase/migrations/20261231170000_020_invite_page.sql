-- 020: what the invite page and the stop page are told (P3-07, Part 5; CREW_PAGES.md sections 5d and 5e).
--   1. The invited address, never in full, and the way to the crew for someone already in it.
--   2. The invited person's name, for someone signed in only.
--   3. The stop page knows a stop that an account has lifted.
-- Nothing out there calls `invite_and_me` yet, and `invite_preview` keeps its columns. No row is changed.

-- ── 1. "Is this you?" ──────────────────────────────────────────────────────
-- "d•••r@gmail.com": enough to know which of your own addresses it was, and not enough to write to. Of one shorter than
-- four letters only the first shows. Always three dots, so they don't count the letters.
CREATE OR REPLACE FUNCTION private.masked_email(p_email text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT left(m[1], 1) || '•••' || CASE WHEN length(m[1]) >= 4 THEN right(m[1], 1) ELSE '' END || '@' || m[2]
    FROM regexp_match(p_email, '^(.+)@([^@]+)$') m;
$$;

-- As in 019, but the address is masked, and someone in the crew gets the crew to open and the name they have there. A
-- deleted crew has no page to open. Other columns mean dropping it first.
DROP FUNCTION IF EXISTS public.invite_and_me(uuid);
CREATE FUNCTION public.invite_and_me(p_token uuid)
RETURNS TABLE (invited_as text, is_mine boolean, in_crew boolean, asked boolean, crew_id uuid, my_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_me uuid := (SELECT auth.uid());
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me) THEN RAISE EXCEPTION 'sign in first' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT private.masked_email(k.email), COALESCE(k.email = private.my_confirmed_email(), false),
         me.id IS NOT NULL,
         EXISTS (SELECT 1 FROM public.people x WHERE x.crew_id = i.crew_id AND x.account_id = v_me AND x.state = 'suggested'),
         CASE WHEN me.id IS NOT NULL AND c.deleted_at IS NULL THEN c.id END, me.name
    FROM public.invites i
    JOIN public.crews c ON c.id = i.crew_id
    LEFT JOIN public.people me ON me.crew_id = i.crew_id AND me.account_id = v_me AND me.state = 'member'
    LEFT JOIN public.person_contacts k ON k.person_id = i.person_id
          AND (SELECT v.status FROM public.invite_preview(p_token) v) = 'ok'
   WHERE i.token = p_token;
END; $$;

-- ── 2. What an invite says ─────────────────────────────────────────────────
-- As in 019, but a link can be forwarded, so the invited person's name waits until its reader has signed in.
CREATE OR REPLACE FUNCTION public.invite_preview(p_token uuid)
RETURNS TABLE (status text, kind text, crew_name text, crew_color text, crew_mark text, person_name text, inviter_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN i.revoked_at IS NOT NULL OR c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL OR k.declined_at IS NOT NULL THEN 'not_valid'
              WHEN i.expires_at IS NOT NULL AND i.expires_at < now() THEN 'not_valid'
              WHEN i.max_uses IS NOT NULL AND i.uses >= i.max_uses THEN 'used'
              WHEN i.kind = 'person' AND p.account_id IS NOT NULL THEN 'used'
              WHEN i.kind = 'person' AND p.left_at IS NOT NULL THEN 'removed'
              ELSE 'ok' END,
         i.kind, c.name, c.color, c.mark,
         CASE WHEN (SELECT auth.uid()) IS NOT NULL THEN p.name END,
         CASE WHEN i.kind = 'person' THEN
           (SELECT m.name FROM public.people m WHERE m.id = i.created_by AND m.crew_id = c.id AND m.state = 'member') END
    FROM public.invites i
    JOIN public.crews c ON c.id = i.crew_id
    LEFT JOIN public.people p ON p.id = i.person_id
    LEFT JOIN public.person_contacts k ON k.person_id = i.person_id
   WHERE i.token = p_token;
$$;

-- ── 3. The stop page ───────────────────────────────────────────────────────
-- As in 019, but an account made since lifts the stop (`is_stopped`), and "You're out" would be false for someone who has
-- been invited again. The hash can't be turned into an address, so that shows once an invite has been emailed since.
CREATE OR REPLACE FUNCTION public.invites_stopped(p_address_hash text, p_key_print text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.check_email_key(p_key_print);
  RETURN EXISTS (SELECT 1 FROM private.stopped_addresses s WHERE s.address_hash = p_address_hash)
     AND NOT EXISTS (SELECT 1 FROM public.person_contacts k
                      WHERE k.address_hash = p_address_hash AND NOT private.is_stopped(p_address_hash, k.email));
END; $$;

-- ── 4. Grants ──────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION private.masked_email(text), public.invite_and_me(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.invite_and_me(uuid) TO authenticated;

# Domain & Email Configuration

> **22 Dec 2026:** this describes v1 (bbmi.app). The rebuild runs at `pmdf-omega.vercel.app`, with Supabase auth URLs set
> for that address (P1-04).
>
> **30 Dec 2026 (P3-15):** PMDF's emails, the app's and Supabase's, are sent from `putmedownfor.com`, verified in Resend.
>
> **26 Dec 2026 (P1-37):** the table of email settings in section 2 is the rebuild's. v1's are on its own branch.

How BuddyTrip's public domain, auth redirects, and email sending are wired —
and **exactly what to change to move to a new domain.**

The guiding principle: **everything is env-driven.** The codebase has no
hardcoded domain. A domain migration is dashboard + DNS config plus a couple of
doc edits — **no application code changes required.**

Current canonical domain: **`bbmi.app`** · Email provider: **Resend** · DNS host:
**Squarespace** · Auth/DB: **Supabase**.

---

## 1. The one env var that drives everything: `NEXT_PUBLIC_SITE_URL`

Set to the canonical origin (no trailing slash). Consumed by:

| File | Use |
|------|-----|
| `src/lib/email.ts` | `BASE_URL` for invite/trip links in emails |
| `src/lib/providers.tsx` | tRPC server base URL (SSR) |
| `src/app/layout.tsx` | `metadataBase` for OG/social tags |

All three call `siteUrl()` (`src/lib/siteUrl.ts`): `NEXT_PUBLIC_SITE_URL`, then `https://` + `VERCEL_URL`
(a preview is itself), then `http://localhost:3000`.

Values:
- **Production / Preview (Vercel):** `https://bbmi.app`
- **Local (`.env.local`):** `http://localhost:3000`

> The auth callback (`src/app/auth/callback/route.ts`) and signup
> (`src/components/signed-out/LoginScreen.tsx`) use `window.location.origin` / the request
> origin, so they follow whatever domain is serving the request automatically —
> no env needed.

---

## 2. Email (Resend)

Two **separate** email paths share one Resend account + one verified domain:

| Path | Sent by | Emails | Sender controlled by |
|------|---------|--------|----------------------|
| **A. Auth** | **Supabase** (not app code) | sign-in codes, password reset | **Supabase → Auth → SMTP → Sender email** |
| **B. App** | `src/lib/email.ts` (Resend API) | crew invites (through the worker, `WORKER.md`), beta feedback | `RESEND_FROM` env var |

### Env vars (app path B)
All six are for **Production only**. Outside Production the app never calls Resend, whatever is set.

| Var | Value | Notes |
|-----|-------|-------|
| `RESEND_API_KEY` | (secret) | Resend key `pmdf`. "Sending access" is sufficient. |
| `RESEND_FROM` | `Put Me Down For <invites@putmedownfor.com>` | On our own domain, so Resend delivers to any address, and `EMAIL_ONLY_TO` alone decides who is emailed. Missing: the send fails and is retried. |
| `EMAIL_ONLY_TO` | Zach's test address | Who may be emailed: addresses with commas between them, or `everyone` at launch, which counts only once `EMAIL_POSTAL_ADDRESS` is set. **Missing: nobody.** It covers every email the app sends. |
| `FEEDBACK_TO_EMAIL` | founder inbox | Destination for in-app beta feedback. It has to be in `EMAIL_ONLY_TO` too. |
| `EMAIL_HASH_KEY` | (secret) 64 characters, made once | Turns an address into the hash that "don't email me again" is kept by (P3-07). **Never change it, and keep a copy in a password manager:** with another key, or none, every invite email fails and is retried. |
| `EMAIL_POSTAL_ADDRESS` | not set yet | At the foot of every invite, in one line: "PO Box 12, Town, ST 00000". A PO box or a rented mailbox, never a home. Without it an invite has no such line, and `everyone` reaches nobody. |

**Making `EMAIL_HASH_KEY`,** once, after migration 019 is on PMDF. In PowerShell:

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') })
```

Save the line it prints in the password manager. Then in Vercel, project `pmdf`, Settings, Environment Variables: add
`EMAIL_HASH_KEY` with that value, for Production only, marked Sensitive.

**At launch,** once the new invite page works (P3-07) and #1782 is done: set `EMAIL_POSTAL_ADDRESS`, set `EMAIL_ONLY_TO` to
`everyone`, and redeploy. Then, with Vercel's sign-in off, send yourself an invite and press the mail app's own Unsubscribe
button. Before that, Vercel's sign-in turns the mail app away, so nothing is stopped. Afterwards open the link at the foot
of the email: it should say "You're unsubscribed".

**Also at launch: 100 emails a day is Resend's free limit, and invites share it with sign-in codes.** A few big crews inviting
on one day could leave people unable to sign in. Decide then whether to move to Resend Pro, $20 a month (Zach, 1 Jan).

**Unsubscribe headers** (P3-07). To check one email, in Gmail on a computer: open it, the three dots, **Show original**.
1. At the top, DKIM says `PASS` with `putmedownfor.com`.
2. Below, there is one `List-Unsubscribe:` with one `https://` address in angle brackets, and
   `List-Unsubscribe-Post: List-Unsubscribe=One-Click`.
3. Find the `DKIM-Signature:` that has `d=putmedownfor.com`. Its `h=` list, which can run over several lines, has to name both
   `List-Unsubscribe` and `List-Unsubscribe-Post`. Capitals don't matter. If either is missing, mail apps may ignore the
   button: ask Resend, since they sign it.

Gmail decides for itself when to show its button, so an email without one isn't proof of a fault.

**Names in an email.** Mail apps make a link of anything shaped like an address, so every name goes through `nameInEmail`
(`src/lib/nameInEmail.ts`), which takes the shape apart ("evil. com") and shortens it to 40 characters. The inviter's note
can't have a link at all: `queue_invites` refuses it.

### Signing in on PMDF (auth path A)
An email gets a 6-digit code and never a link, because a link can open another browser, where the free sheet isn't
(`GAME_LOOP.md` section 5b). All of it is in the Supabase dashboard, and `supabase/config.toml` sets the same for the
local stack.

| Where | Setting |
|---|---|
| Email Templates, **Confirm sign up** and **Magic link or OTP** | Both: subject `{{ .Token }} is your Put Me Down For code`, body `supabase/templates/code.html`. A new address gets the first one, a known address the second |
| Email Templates, **Reset password** | Stays a link. It opens `/auth/reset-password` |
| Sign In / Providers, **Email** | Confirm email on, OTP length 6, OTP expiration 900 seconds (`pendingCode.ts` counts on it) |
| URL Configuration, **Redirect URLs** | `/auth/callback` and `/auth/reset-password`, on Production's address and on previews. Google and the reset link need them. Previews are `https://*-zgrether-1030s-projects.vercel.app/**`, until launch |
| Sign In / Providers, **Google** | Off for now, so its button fails. Zach sets it up before the real sign-up test |
| Hooks, **Before User Created** | `public.may_sign_up`, on before sign-ups are. It lets in only `private.sign_up_allowlist`. Addresses go in from the dashboard only, never in the repo. Off at launch |

Since 30 Dec, Supabase sends PMDF's emails through Resend, from our own domain, so a code reaches any address that has an
account. The limit is Supabase's default for that: 30 an hour for the whole project. When they run out, the code page says
so and offers Google or a password.

**The real sign-up test,** on Production, in this order:
1. Set up Google.
2. Add the test addresses to `private.sign_up_allowlist`, in the SQL Editor.
3. Turn on the Before User Created hook, and only then sign-ups.
4. Sign up with a listed address. Then try one that isn't listed: it has to be refused.
5. Turn sign-ups off again, and leave the hook on.

**At launch,** for signing in:
1. Remove the `https://*-zgrether-1030s-projects.vercel.app/**` redirect URL. Anyone could name a Vercel project to match
   it, and be sent someone's sign-in.
2. In the Email settings, set the minimum password length to 8, and `PASSWORD_LENGTH` in `src/lib/vocabulary.ts` to 8 in the
   same release. "At least 6 characters" and the fields follow it.
3. In the same settings, turn on "Prevent use of leaked passwords". A leaked one has its own message already.
4. Raise the limit of 30 emails an hour (Auth, Rate Limits), set up CAPTCHA, then turn off the hook and turn on sign-ups.

### Supabase custom SMTP (auth path A)
These values are v1's. PMDF's are the same but for its key and its sender, which is on `putmedownfor.com`.
Supabase → Project Settings → Authentication → SMTP Settings:
- Host `smtp.resend.com` · Port `465` (SSL) or `587`
- Username `resend` · Password = a Resend API key (currently key `buddytrip-smtp`)
- **Sender email** `noreply@bbmi.app` · **Sender name** `BuddyTrip`
- Also bump **Auth → Rate Limits** email cap (the built-in default is ~3–4/hr).

### Resend domain verification
`bbmi.app` is **Verified** in Resend (region us-east-1). Verification = DNS
records at the DNS host (Squarespace): an MX + SPF `TXT` on the `send` subdomain,
a DKIM `TXT` on `resend._domainkey`, and an optional DMARC `TXT` on `_dmarc`.
**Until a domain is Verified, Resend only delivers to the account owner** — that's
the classic "email only reaches me" symptom.

> Squarespace gotcha: the Host field auto-appends the domain, so enter `send`
> (not `send.bbmi.app`) and `resend._domainkey` (not the full host).

---

## 3. Supabase Auth URL configuration

Supabase → Project Settings → Authentication → URL Configuration:
- **Site URL:** `https://bbmi.app`
- **Redirect URLs (allowlist):**
  - `https://bbmi.app/auth/callback`
  - `http://localhost:3000/auth/callback`

If the callback URL isn't on the allowlist, Supabase silently falls back to the
Site URL after email confirmation and the user lands signed-out on First
open (the bug fixed in the auth-callback work).

---

## 4. Migrating to a NEW domain (e.g. `newdomain.com`)

Do these in order. Steps 1–5 are dashboards/DNS; step 6 is docs only.

1. **Resend → Domains → Add Domain** `newdomain.com`. Copy the DNS records it shows.
2. **DNS host** (Squarespace or wherever `newdomain.com`'s nameservers live): add
   those records (MX + SPF on `send`, DKIM on `resend._domainkey`, optional DMARC
   on `_dmarc`). Back in Resend, click **Verify** and wait for green.
3. **Vercel:**
   - Add `newdomain.com` to the project's Domains.
   - Set `NEXT_PUBLIC_SITE_URL=https://newdomain.com` for **Production + Preview**.
   - Set `RESEND_FROM=Put Me Down For <invites@newdomain.com>`.
   - **Redeploy** (env changes only apply to new deployments).
4. **Supabase → Auth → URL Configuration:**
   - Site URL → `https://newdomain.com`
   - Add `https://newdomain.com/auth/callback` to Redirect URLs (keep localhost; keep
     the old domain's entry until cutover is done).
5. **Supabase → Auth → SMTP:** Sender email → `noreply@newdomain.com`
   (the API key/host stay the same).
6. **Docs (code, this repo):** update the deployment-URL references:
   `CLAUDE.md`, `TRACKER.md`, `design/README.md`, and the example values in
   `.env.example` (`NEXT_PUBLIC_SITE_URL`, `RESEND_FROM`). **No application code
   changes** — the domain is never hardcoded.
7. **Test** (use a non-owner address to prove real delivery):
   - Sign up fresh → confirmation arrives **to that address** from
     `noreply@newdomain.com` → link lands on Home, signed in.
   - Send an invite → link points at `newdomain.com`.
   - Check inbox-not-spam (SPF/DKIM passing).
8. **Optional:** keep the old domain pointed at the app (Vercel redirect) so old
   links/emails still resolve during the transition.

---

## 5. Quick "where is X" index

| Thing | Lives in |
|-------|----------|
| Canonical origin | `NEXT_PUBLIC_SITE_URL` (Vercel env + `.env.local`) |
| App-email sender | `RESEND_FROM` (Vercel env) |
| Auth-email sender | Supabase → Auth → SMTP → Sender email |
| Auth redirect allowlist + Site URL | Supabase → Auth → URL Configuration |
| Domain verification + DNS records | Resend → Domains, applied at the DNS host |
| Who may be emailed | `EMAIL_ONLY_TO` (Vercel env, Production only) |
| Code that reads the origin | `email.ts`, `providers.tsx`, `trpc.ts`, `layout.tsx`; callback + login use the request origin |

# The worker

It does what the database queues in `events`. Today that is:

- **Sending invite emails** (P1-37).
- **Deleting a crew for good**, 30 days after it was deleted, or right after someone taps Delete now.
- **Finishing a game by itself**: three days after someone asked for it to be finished and nobody answered, and a round of
  golf seven days after its last score, once every score is in.
- **Closing a correction nobody came back to**, a day after it was opened or last changed. The changes are saved, as Save
  scoring changes would.

Two more kinds have a place in the queue. A change to a competition's scores already queues its standings, but nothing is
worked out until P5-04. Pushes come with P4-08. The code is `src/server/lib/worker.ts`; the design is section 8 of
`docs/specs/CREWS_FOUNDATION.md`.

Once a minute `pg_cron` looks in the database for something due. Only when there is does `pg_net` call
`POST /api/worker`, so an idle app gets no calls. It runs on Production only: previews have no service role key.

**Golf course search has the same limit.** Each search is counted in the database first, and only the service role key
can count one, so on a preview every search is refused and the picker says it couldn't search. That's on purpose:
previews don't get the key. `GOLFCOURSE_API_KEY` is set on Preview too, and does nothing there until the service role
key is. On a preview, test with a course added by hand.

## Setting it up (once)

1. **Make a secret.** Any long random string. On Windows, in PowerShell:
   `[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')`
2. **Vercel, project `pmdf`, Settings, Environment Variables:** add `WORKER_SECRET` with that value, for Production
   only. `SUPABASE_SERVICE_ROLE_KEY` has to be there too, with PMDF's secret key (`sb_secret_…`).
3. **Vercel, project `pmdf`, Settings, Deployment Protection, Protection Bypass for Automation:** add a secret and copy
   it. It lets the database's call past Vercel's sign-in, and is needed only until launch.
4. **Redeploy Production.** A new variable reaches only new deployments. Merging a PR does it.
5. **Run Prod migrations** (006 turns the schedule on; it does nothing until step 6).
6. **Supabase, project PMDF, SQL Editor:** put in the two secrets and run it. They are stored encrypted, in the Vault.

   ```sql
   select vault.create_secret('https://pmdf-omega.vercel.app/api/worker', 'worker_url');
   select vault.create_secret('THE SECRET FROM STEP 1', 'worker_secret');
   select vault.create_secret('THE BYPASS SECRET FROM STEP 3', 'worker_bypass');
   ```

   Don't save the query with the secrets in it.

## Checking it

This queues a purge of a crew that doesn't exist, which is harmless and due at once:

```sql
insert into events (kind, payload) values ('crew_purge', '{"crewId": "00000000-0000-0000-0000-000000000000"}');
```

About a minute later:

```sql
select status, attempts, last_error from events order by id desc limit 1;               -- done
select status_code, error_msg, created from net._http_response order by created desc limit 5;   -- 200
```

- **No row in `net._http_response`:** `worker_url` or `worker_secret` is missing from the Vault.
- **401 with an empty body:** `WORKER_SECRET` on Vercel and `worker_secret` in the Vault differ, or Production hasn't been
  redeployed since it was added.
- **401 or a redirect with a page in it:** Vercel's sign-in stopped the call. Check `worker_bypass`.
- **500:** look in Vercel's logs for `[worker]`.
  "You can't do that here" there means `SUPABASE_SERVICE_ROLE_KEY` on Vercel is the publishable key. It has to be the
  one under Secret keys in Supabase (`sb_secret_…`), and Production redeployed after the change.

An event that failed five times is `dead` and stays in the table until someone looks: `select * from events where
status = 'dead'`. A dead `crew_purge` queues another for a day later while its crew is still there, so a crew is never left
half deleted with nothing coming (018).

## Invite emails

`crewInvites.send` asks for them (`queue_invites`), and the worker sends each one. What it does when one doesn't go:

| What happened | What the worker does |
|---|---|
| The mail service is down, or refuses our key, our sender or anything else of ours | Tries again, five tries over about 8 minutes, then the person reads as failed |
| `EMAIL_HASH_KEY` is missing, or isn't the key the database first saw | The same. `last_error` says which |
| Its daily or monthly limit is used up | Waits until just after midnight UTC, without using up a try |
| It is busy | Waits a minute, without using up a try |
| It refuses the address | Failed at once, and `failed_at` is set: the 30 days start (`CREW_PAGES.md` section 5b) |
| The worker stopped after sending | Sends again with the same key, and the mail service sends nothing twice within 24 hours |
| The person joined, was removed or had their email corrected, or the crew was archived or deleted | Sends nothing |
| They said "don't email me again", or the address has had three invites today | Sends nothing. Someone who said stop is taken out of the crew |
| The address isn't in `EMAIL_ONLY_TO` | Sends nothing |

A send is two steps. `invite_send_address` says where it goes. Our server makes the hash of that address, which the database
can't, and `invite_to_send` gives the words for it, or nothing. So nothing goes without the check on who said stop.

A failed one can be asked for again at once. To see what is waiting and why:
`select id, status, attempts, run_after, last_error from events where kind = 'email_send' and status <> 'done';`

### Trying one on Production

1. **Supabase, project PMDF, Authentication, Users, Add user, Create new user:** `tester@example.com`, any password, and
   tick Auto Confirm User. No email is sent to it.
2. **SQL Editor:** put an address that is in `EMAIL_ONLY_TO` in this and run it.

   ```sql
   do $$
   declare
     v_login uuid := (select id from auth.users where email = 'tester@example.com');
     v_crew uuid; v_dad uuid; v_told text;
   begin
     insert into crews (name) values ('Free prize at evil.com') returning id into v_crew;
     insert into people (crew_id, name, state, role, account_id) values (v_crew, 'Test Admin', 'member', 'admin', v_login);
     insert into people (crew_id, name, state) values (v_crew, 'Dad', 'pending') returning id into v_dad;
     insert into person_contacts (person_id, crew_id, email) values (v_dad, v_crew, 'YOUR ADDRESS');
     select result into v_told from queue_invites(v_login, v_crew, array[v_dad], 'Come play!');
     raise notice '%', v_told;
   end $$;
   ```

3. About a minute later the email arrives, and this says `done`. Join can't open until the joining page is in (P3-07).

   ```sql
   select status, attempts, last_error from events where kind = 'email_send' order by id desc limit 1;
   ```

   `done` with no email, and nobody reading as invited, means the address isn't in `EMAIL_ONLY_TO`.
4. **The stop link** at its foot opens the stop page. Until launch, Vercel asks you to sign in first. **Unsubscribe** there takes
   the address out of every crew that has invited it, your own test crews too, so press **Allow invites again** afterwards and
   add yourself back. How to check the Unsubscribe headers is in `DOMAIN_AND_EMAIL.md`, section 2.
5. **Clean up:** `delete from crews where name = 'Free prize at evil.com';`, then delete the user under Authentication.

The settings are in `DOMAIN_AND_EMAIL.md`, section 2. **To stop every email,** remove `EMAIL_ONLY_TO` on Vercel and redeploy.

## Changing it

- **At a new address:** `select vault.update_secret((select id from vault.secrets where name = 'worker_url'), 'https://…/api/worker');`
- **At launch,** when Vercel's sign-in comes off: `delete from vault.secrets where name = 'worker_bypass';` and remove the
  bypass on Vercel.
- **To stop it:** `select cron.unschedule('worker');`

# The worker

It does what the database queues in `events`: today, deleting a crew for good 30 days after it was deleted.
Standings (P5-04), pushes (P4-08) and invite emails (P1-37) are queued to it when they are built. The code is
`src/server/lib/worker.ts`; the design is section 8 of `docs/specs/CREWS_FOUNDATION.md`.

Once a minute `pg_cron` looks in the database for something due. Only when there is does `pg_net` call
`POST /api/worker`, so an idle app gets no calls. It runs on Production only: previews have no service role key.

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
status = 'dead'`.

## Changing it

- **At a new address:** `select vault.update_secret((select id from vault.secrets where name = 'worker_url'), 'https://…/api/worker');`
- **At launch,** when Vercel's sign-in comes off: `delete from vault.secrets where name = 'worker_bypass';` and remove the
  bypass on Vercel.
- **To stop it:** `select cron.unschedule('worker');`

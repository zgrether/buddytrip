# The move from v1 (runbook)

Part 1 (P1-26) moves v1's crews and people: logins, accounts, the two crews, their people, and the emails of
invited people. Part 2 (P7-05) moves trips, competitions, games and scores. The rules are spec section 12
(`docs/specs/CREWS_FOUNDATION.md`) and D19, D23 and D46; the code is `scripts/move/`.

**Nothing here prints or stores a name, an email or a password.** The script prints counts and ids. Paste its
output anywhere; paste nothing else from v1.

## What it does

| Command | Reads | Writes |
|---|---|---|
| `plan` (the default) | v1, and the new database's list of icons | nothing, except `.move/skipped.json` on your machine |
| `apply` | the same | step 1: logins, one at a time. Step 2: everything else, in one transaction. Then the checks |
| `verify` | the same | nothing |

- **v1 is read inside one read-only transaction.** The script sends it SELECT and nothing else.
- **Logins go first, outside the transaction,** because they go through Supabase's admin API. A login that is
  already there is skipped. If the run stops after that step, the new database holds logins and nothing else,
  and running `apply` again finishes the job.
- **A login keeps its v1 id, its password and v1's confirmed state.** The move never confirms an email. Someone
  who only ever signed in with Google signs in with Google again and lands on the same login.
- **Every id is worked out from v1's.** Crew ids are fixed in `plan.mjs`; a person's id comes from the crew and
  their v1 id (`personId`). So a second `apply` writes nothing, and part 2 works the same ids out again.
- **A rerun never undoes someone's edit:** an account's name, icon and photo are set only while nobody has
  touched the account since its login was made.

## Who moves

- Someone on one of a crew's carried trips who has an email: a **member** if they have an account, **invited**
  if not. Invited people arrive as "pending invite"; no invite is sent.
- The owners of a crew's trips are its **admins**. `plan` stops unless BBMI has exactly 2 and Clemson exactly 1
  (D23).
- Left behind: people with no email, deleted accounts, the test accounts in `.move/exclude.json`, and every
  account that is on no carried trip (Zach, 25 Dec). `plan` counts each.
- Leaf, Sprout and Rock are not in the new app; whoever had one arrives with no icon. Any other icon the new
  app does not have stops `plan`.

## Setting up (once)

Everything local lives in `.move/`, which git ignores.

1. `.move/exclude.json`: the test accounts to leave behind, by v1 id.
   ```json
   { "accounts": ["<v1 user id>", "<v1 user id>"] }
   ```
2. `.move/env`: four lines. v1's connection string is Supabase's, under Connect, for the BuddyTrip project.
   ```
   MOVE_V1_DB_URL=postgresql://...
   MOVE_TARGET_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
   MOVE_TARGET_API_URL=http://127.0.0.1:54321
   MOVE_TARGET_SERVICE_KEY=<SERVICE_ROLE_KEY from `npx supabase status -o env`>
   ```

The script refuses a target that is not the local stack unless the command says `--target=pmdf`, refuses any
target that is v1, and refuses to run with v1 and the target as one database.

## A rehearsal (local stack only)

Until the cutover, previews and test agents read PMDF, so real emails never go there (spec, question 5).

```bash
scripts/start-local-supabase.sh reset                       # an empty new database
node --env-file=.move/env scripts/move/move.mjs plan        # counts only; fix every STOP before going on
node --env-file=.move/env scripts/move/move.mjs apply       # ends with "all checks passed"
node --env-file=.move/env scripts/move/move.mjs apply       # again: 0 created, every count 0
scripts/start-local-supabase.sh reset                       # ALWAYS: the local database now holds real emails
```

**A rehearsal is not over until that last reset has run.**

## The checks (`verify`, and the end of `apply`)

1. Each crew holds exactly the people `plan` listed: no one missing, no one extra.
2. Every member is on their own login; every invited person has exactly one email on file.
3. Each crew's admins are exactly the owners of its trips.
4. Every login has v1's email, v1's password and v1's confirmed state; nobody holds a dropped icon.
5. Nobody who was to be left behind is in the new database, as a person or as a login.
6. A second run would write nothing.

## The cutover (P7-07, P7-11)

Zach runs it, after PMDF has been reset to the baseline. The same commands with PMDF's connection string, API
URL and service role key in the environment, and `--target=pmdf` on each. Take the key out of `.move/env`
afterwards.

## What part 1 leaves for part 2

- Trips, and who organizes each (v1's Organizers arrive as plain members here).
- Game seats held by people with no email: `plan` prints the count. They become names (D46 (4), (5)).
- Photos that live in v1's storage: `plan` prints the count. They stop loading when v1 is turned off (P7-08).

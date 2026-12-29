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
- **Past members: BBMI's guests with no email, 2023 to 2025. Not built yet.** They are real people who played
  (D46 (8), corrected by Zach, 29 Dec), and they come over as `former`: by name, with no email, holding their
  games and results. Rows confirmed as one person become one (D23). **`scripts/move` still leaves them out** and
  counts them under "left behind ... with no email". Part 2 (P7-05) changes it.
- Left behind: deleted accounts, the test accounts in `.move/exclude.json`, and every account that is on no
  carried trip (Zach, 25 Dec). `plan` counts each.
- Leaf, Sprout and Rock are not in the new app; whoever had one arrives with no icon. Any other icon the new
  app does not have stops `plan`.

## Setting up (once)

The commands here are for Windows PowerShell, from the repo's folder, with Docker Desktop running. Everything
local lives in `.move\`, which git ignores.

1. **The test accounts to leave behind**, by v1 id, in `.move\exclude.json`:
   ```json
   { "accounts": ["<v1 user id>", "<v1 user id>"] }
   ```
   Zach confirms this list by name before the real run (29 Dec). The names stay on his machine.
2. **Supabase's CA certificate.** One file covers every project and the pooler. Download it from the dashboard
   (Database, Settings, SSL Configuration, Download certificate), or:
   ```powershell
   Invoke-WebRequest https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt -OutFile .move\prod-ca-2021.crt
   ```
3. **v1's connection string: the Session pooler one.** In the BuddyTrip project, Connect, then Session pooler
   (its host ends in `.pooler.supabase.com`, its port is 5432 and its user is `postgres.nezhuwyfirrbmyojpiyx`). The Direct
   connection string needs IPv6, which most home networks don't have. If the database password has characters
   such as `@`, `:`, `/` or `#`, they go in percent-encoded (`@` is `%40`).
4. **`.move\env`**, five lines:
   ```
   MOVE_V1_DB_URL=<the Session pooler string, with the password filled in>
   MOVE_SUPABASE_CA=.move/prod-ca-2021.crt
   MOVE_TARGET_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
   MOVE_TARGET_API_URL=http://127.0.0.1:54321
   MOVE_TARGET_SERVICE_KEY=<SERVICE_ROLE_KEY from `npx supabase status -o env`>
   ```

**Every connection that leaves your machine is encrypted and checked.** For any host that is not local the
script always uses TLS and verifies the server against that certificate and the host's name, whatever the
connection string says. Without `MOVE_SUPABASE_CA` it refuses to run. (Supabase's string as copied asks for no
TLS, and Supabase accepts a plain connection, so this is not left to the string.) The local stack is plain.

The script also refuses a target that is not the local stack unless the command says `--target=pmdf`, refuses
any target that is v1, and refuses to run with v1 and the target as one database.

## A rehearsal (local stack only)

Until the cutover, previews and test agents read PMDF, so real emails never go there (spec, question 5).

**Every command needs the local stack running, `plan` included:** `plan` reads the list of icons the new app
accepts from the new database, so it can stop on one that would be refused.

```powershell
npx supabase start                                          # the local stack
npx supabase db reset                                       # an empty new database
node --env-file=.move/env scripts/move/move.mjs plan        # counts only; fix every STOP before going on
node --env-file=.move/env scripts/move/move.mjs apply       # ends with "all checks passed"
node --env-file=.move/env scripts/move/move.mjs apply       # again: 0 created, every count 0
npx supabase db reset                                       # ALWAYS: the local database now holds real emails
```

`plan` alone changes nothing in either database, so it needs no reset after it. **A rehearsal that ran `apply`
is not over until that last reset has run.** (On a Mac, Linux or a cloud thread,
`scripts/start-local-supabase.sh reset` does the start and the reset.)

## The checks (`verify`, and the end of `apply`)

1. Each crew holds exactly the people `plan` listed: no one missing, no one extra.
2. Every member is on their own login; every invited person has exactly one email on file.
3. Each crew's admins are exactly the owners of its trips.
4. Every login has v1's email, v1's password and v1's confirmed state; nobody holds a dropped icon.
5. Nobody who was to be left behind is in the new database, as a person or as a login. (Until P7-05 that
   includes the past members.)
6. A second run would write nothing.

## The cutover (P7-07, P7-11)

Zach runs it, after PMDF has been reset to the baseline, P7-05 brings the past members over, and he has confirmed
the test accounts in `.move/exclude.json` by name. The same commands with PMDF's Session pooler string,
API URL (https) and service role key in the environment, and `--target=pmdf` on each. PMDF is reached over
verified TLS too. Take the key out of `.move/env`
afterwards.

## What part 1 leaves for part 2

- Trips, and who organizes each (v1's Organizers arrive as plain members here).
- **The past members** (D46 (8), above): make each one a `former` person, with the rows confirmed as one person
  made one, and give them their game seats and results. `plan` prints the count of those seats. They do not become
  typed names. The checks change with it: `verify` has to expect these people.
- Photos that live in v1's storage: `plan` prints the count. They stop loading when v1 is turned off (P7-08).
- Lodging photos (`logistics_items.image_urls`) are not counted or copied yet (#1792).
- Ids inside JSON (P1-27). Each has to be re-mapped, and no foreign key will say if one is missed.
  `scripts/move/buried-ids.sql` lists them (read-only; run it in the SQL editor of **v1's** project; paths and counts,
  no values). Run it again before the cutover. What it found on 26 Dec 2026:

  | v1 field | Holds | Rows | Where it goes |
  |---|---|---|---|
  | `game_matches.side_a`, `side_b` | people (58), placeholders (36), play groups (72) | | `side_a_player_id` or `side_a_group_id` (and `b`). A person or placeholder becomes their seat in that game |
  | `games.credited_roster` | keys: people and placeholders; values: teams | 52 games, 771 entries | `game_credited_roster` rows. A placeholder with no email is a past member (D46 (8)) |
  | `game_recredits.before`, `after` | team ids | 1 | re-map the teams |
  | `news_posts.blocks` | one mention of a placeholder | 1 | no table until Phase 6 |

  `games.config`, `modifiers`, `bracket_config`, `points_distribution` and `scorecard_schema` held none, so
  migration 009 refuses nothing v1 has today. Every team, person and play group id matched a row.

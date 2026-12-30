# Load test (P1-28)

Section 13 of `docs/specs/CREWS_FOUNDATION.md`, the worker in a busy round, and #673. Run 26 Dec 2026. Only the
"Hosted" column and the section "On a throwaway copy" come from Supabase's own machines. **Everything else ran on a local
machine**: the local Supabase stack and a production build of the app side by side on 4 processors, with migration 010
in place. There is no network in these numbers and the processor isn't PMDF's, so read them for what grows and what
breaks, not for how fast PMDF will be. With the database held to PMDF's 2 processors and 1 GB, the times stayed about
the same. The worker's busy round ran with that limit still on; everything else is without it unless it says so.

The volume: 20,105 games, 1.56 million scores, 503 MB. One crew has 5,000 games, one has 408, one competition has 200
people.

## The database

Milliseconds, the middle of 25 runs. "No rules" is the same statement with the access rules skipped. "Hosted" is the
throwaway copy of PMDF on the same plan (Micro), the same volume and the same script, run by Zach in its SQL editor.

| What | Local, as a member | Local, no rules | Hosted, as a member | Hosted, slowest | Hosted, no rules |
|---|---|---|---|---|---|
| Who I am: the membership lookup | | | 0.09 | 0.13 | 0.08 |
| Every game I can see: 5,000-game crew | 1.7 | | 1.49 | 1.73 | 1.46 |
| Every game I can see: 408-game crew | 0.3 | | 0.47 | 0.55 | 0.47 |
| One game's 288 scores: 5,000 | 1.8 | 0.1 | 2.76 | 2.96 | 0.24 |
| One game's 288 scores: 408 | 0.5 | 0.1 | 0.82 | 0.97 | 0.24 |
| 11 games' 3,168 scores: 408 | 1.6 | 0.9 | 3.10 | 3.70 | 1.92 |
| One page of 30 games: 5,000 | 1.8 | 0.1 | 2.60 | 2.67 | 0.17 |
| One page of 30 games: 408 | 0.5 | 0.1 | 0.71 | 0.81 | 0.17 |
| One score in a live cup game | 1.2 | 0.5 | 1.63 | 3.49 | 0.70 |
| An organizer deletes 288 scores | 45 | 1.6 | 87.72 | 89.56 | 2.68 |
| A player changes their own 18 | 13 | 2.1 | 21.71 | 23.08 | 3.82 |
| An organizer changes 16 players | 10 | 2.6 | 15.99 | 19.13 | 3.26 |
| A 200-person competition ends | 11 | 10 | 19.98 | 30.68 | 26.77 |
| The same, with Home not told | | | 1.23 | 1.35 | 0.26 |

- **The hosted database takes up to twice as long**, and nothing changes shape: no full scans, one message per save, 200
  when the 200-person competition ends.
- **The hosted numbers are from a second run.** The first showed 0 messages and 52 ms for the competition's end, instead
  of 200 and 20 ms. `realtime.messages` is split into a table per day, Realtime makes those tables only when a device
  connects, and none ever had. Every send failed, and `realtime.send` turns a failure into a warning, so the save still
  worked. Joining one channel in the Realtime Inspector made the tables. **A database nobody has connected to measures
  the failure, not the sending**: connect once before timing anything that sends.

- **No statement reads all of `games`**, and Home reads its own rows through their index.
- **The 2x bar passes for a large read (1.8x) and not for a small one.** Every read pays once for "which games can I see",
  up to 1.7 ms in the largest crew, and beside a 0.1 ms read that is many times over. It is under 3 ms in all, hosted too, and it
  grows with a crew's history: about 0.3 ms per 1,000 games.
- **Telling 200 people's Home adds 10 ms** (19 hosted) to the save that ends their competition, and sends 200 messages.
- **The bulk writes cost about 0.15 ms a row for the rules.** The delete is about 30 times the bare one: 45 ms, 88 hosted.

## Pages, whole request

| Page | Middle | 95th percentile |
|---|---|---|
| Home, someone with 5,000 finished games | 24 ms | 39 ms |
| Home, someone in one competition | 16 ms | 28 ms |
| A crew's games, 5,000 / 408 | 22 / 18 ms | 33 / 22 ms |
| One game with 288 scores | 31 ms | 38 ms |

## A live round

Each save goes through `play.setScore`. Each watcher keeps its copy from the live messages, and at the end the copy has
to equal a fresh read.

| Round | Saves | Save, middle / 95th | First tries that failed | Tap to another phone, 95th | Wrong copies |
|---|---|---|---|---|---|
| 4 scoring, 20 watching | 71 | 25 / 48 ms | 0 | 46 ms | 0 |
| 30 scoring, 40 watching | 525 | 21 / 38 ms | 0 | 35 ms | 0 |
| The same, gateway reusing connections (#673) | 525 | 19 / 34 ms | 0 | 32 ms | 0 |
| 30 scoring at 29 saves a second, reusing | 1,459 | 18 / 35 ms | 0 | 32 ms | 0 |
| The same 30, database at 2 processors and 1 GB | 525 | 21 / 38 ms | 0 | 36 ms | 0 |
| The database's API restarted mid-round | 525 | 20 / 38 ms | 1, saved on its second try | 35 ms | 0 |
| The API off for 22 seconds | 179 | | 167, and 108 gave up after 7.5 s | | 0 |

- One message per score, on the game's topic and no other. All were delivered.
- The last row is there to show that the test can fail. The app keeps a score that gave up and sends it again later; the
  script doesn't.
- The local stack stops at 100 messages a second, PMDF at 2,500, so a crowd watching one game wasn't tried.

## #673: the failed first try

- **Sending the same score twice is safe**: one row, the same value.
- **It did not come back under load here**: 0 failures in 1,984 saves with the gateway setting that caused it. It is a
  race inside the local gateway, so that is not proof that it can't.
- **Nor on Supabase's own gateway**, which is another program: 480 saves at 12 a second and 1,450 at 29 a second, sent to
  the copy, and the database's API answered every one. They were anonymous, so each was refused at the table: this tests
  the way in, where #673 failed, and not the save.
- **A late older score could replace a newer one.** Migration 010 stops that.

## The worker

20 competitions at once, 12 scores a second between them. P5-04 will bring the real standings calculation, so a stand-in
takes its time.

| How it starts | Calculation | A job waits, middle / 95th / most | One run, 95th |
|---|---|---|---|
| Once a minute, as now | 250 ms | 0.1 / 25 / 60 s | 35 s |
| After each score | 50 ms | 0 / 0 / 0 s | 0.1 s |
| After each score | 250 ms | 0 / 0.2 / 0.2 s | 0.5 s |
| After each score | 1,000 ms | 0 / 0.9 / 1 s | 4 s |
| 200 jobs due at once | 1,000 ms | | 20 s |

- **On the schedule, a busy round keeps it working for 35 seconds of every minute, and then nobody works for 25.** A
  competition is due again as soon as someone scores, so the same boards are worked out over and over: 468 calculations
  for 20 boards in two minutes.
- **After each score, nearly every score is a calculation**: 294 for 294. P5-04 should choose both how it starts and a
  short wait between two calculations of one board.

**A run can pass Vercel's 60 seconds, when the database is very slow.** It stops taking jobs at 35 seconds, but the last
ten can still take four database calls each, and the worker waits up to 20 seconds for a call. Vercel then stops the run,
and its jobs wait five minutes.

| Every database call takes | Standings run | Email run (10 s to send) | With the fix |
|---|---|---|---|
| 1 s | 36 s | 42 s | 36 / 42 s |
| 5 s | 40 s | **60 s** | 40 / 53 s |
| 8 s | **64 s** | 42 s | 56 / 42 s |
| 15 s | 60 s | **70 s** | stops at 10 s |
| 19 s | **76 s** | **86 s** | stops at 10 s |

**The proposed fix**, tried on a copy of the code and not built (it goes with P5-04, where the standings' start is chosen): a job still going 48 seconds into the run is put back in the queue,
and taking or ending a job waits 10 seconds at most. No run can pass 58 seconds, a job that ran out of time goes again
after 30 seconds instead of five minutes, and nothing changes while the database answers in a second.

## Deleting a crew for good

30 Dec 2026 (P3-06), local, `scripts/load/delete-crew.sql`. Supabase stops any call at 8 seconds, the worker's too.

| | 408 games | 5,000 games |
|---|---|---|
| All in one go, as it was | 1.9 s | 22 s |
| The same, with a million games in the table | 10.1 s | not run |
| The same, with a million games and migration 018's indexes | 1.5 s | 23 s |
| **200 games a call (018):** the admin's tap | 3 ms | 1 ms |
| The worker's slowest call | 0.9 s | 1.1 s |
| All its calls | 1.9 s, 3 calls | 20 s, 25 calls |
| Live messages, before 018 sent none during a purge | not kept | 25,118 |
| **Live messages (018)** | 117 | 117 |

- **In one go the large crew could never be deleted**: `purge_crew`, called as the worker calls it, was cancelled at 8.0
  seconds with nothing gone.
- **The time is the crew's own games**, about 5 ms each in one go, much of it the live messages about its deleted scores. With
  no triggers at all the 5,000 still took 5.8 seconds.
- **The indexes stop it growing with everyone else's games.**
- **A purge sends nothing.** The 117 are the crew's members hearing it was deleted, and its admins that it's gone for good,
  so the count goes by people, not games. It used to send about 5 a game, about games nobody could see.

## On a throwaway copy

`lib.mjs` names the copy's exact address while there is one (`COPY`), and refuses PMDF's and v1's whatever it says.
`node scripts/load/copy-sql.mjs <folder>` writes the two files to paste into the copy's SQL editor: the data, and the
database timings. Both refuse a database with real logins, and PMDF. Against the copy `load.mjs` measures saves and reads
only: a cloud thread can't hold a live connection.

**Signed-in saves and reads weren't measured there.** The cloud thread's proxy adds the copy's key to each request and
drops the person's sign-in token, so the copy sees everyone as anonymous. Processor load and connections during a round
are missing for the same reason.

## Live updates after a quiet spell

Realtime stops listening to the database after about 10 minutes with nobody connected, and its tables run out after about
three days. Checked locally with the app's own `listen`, for P2-10:

| The first person to open a screen after | What happens |
|---|---|
| A few quiet days: no table for today | The join is refused after 5 s, and that attempt makes the tables. Joined at 6 s, refetched at 8 s, live from then on. Nothing is lost, but nothing arrives before 8 s |
| 10 quiet minutes: the tables are there | Joined at once, listening 10 to 30 ms later (215 ms on the copy, from its log), refetched at 2 s. Nothing is lost |
| The same, and Realtime is slow to start | Joined at once, refetched at 2 s, live at 5.3 s: the changes in between are missed until the next one to the same cell, the 5-minute backstop, or reopening the screen (#1801) |

A message sent while there is no table for the day is lost for good, but nobody was connected to hear it.

**Every page load joins 7 seconds late** (#1800): the first join goes out before the sign-in token and is refused. Waiting
for the token, it took 15 ms in the same browser test.

## Running it

With Docker running, from the repo's root:

```sh
scripts/start-local-supabase.sh
docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/seed-bulk.sql    # 25 seconds
docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/db.sql           # 5 seconds
docker exec -i supabase_db_buddytrip psql -U postgres -d postgres < scripts/load/delete-crew.sql  # 50 seconds
set -a; . ./.env.test; set +a; npx next build; npx next start -p 3210 &
node --env-file=.env.test scripts/load/load.mjs --reads
node --env-file=.env.test scripts/load/load.mjs --scorers 30 --watchers 40 --duration 45 --hole-every 10
node --env-file=.env.test scripts/load/worker.mjs busy
node --env-file=.env.test scripts/load/worker.mjs slow
scripts/start-local-supabase.sh reset          # empties the database again
```

# CREWS_FOUNDATION.md: Phase 1, the foundation

_Draft 1, 20 Dec 2026 (P1-05). Written by Opus 5.5 from the decisions log (`docs/design/REDESIGN_PLAN.md`,
D1 to D44), `SCALE_AUDIT.md`, `DATA_MOVE_AUDIT.md`, the Rebuild Board's Phase 1 items and the live v1 schema
(read-only, 20 Dec: 51 tables). **Not yet designed:** the schema and access rules in sections 3 to 9 are
requirements with a proposed shape, which Fable designs (P1-06), a fresh Fable reviews, and Zach approves
(P1-07). Nothing here is built until then._

**Model for the build:** Sonnet 5.5 carries out the tasks in section 14; Opus 5.5 does the report-and-STOP that
opens it. A STOP that turns up a design question comes back to Opus (or Fable, for the schema) before work goes on.

---

## 0. What Phase 1 delivers, and what it doesn't

**Delivers:** a new Supabase project with one designed baseline schema; the model for crews, people, trips,
competitions and games; the access rules; the scale groundwork (stored "started", stored standings, one broadcast
per game per statement, a per-person Home index, an event queue, paged lists, private live channels); the scoring
engine and game screens carried over with their tests; data access for people and crews; part 1 of the move
script; and a load test that passes before Phase 2 starts.

**Does not deliver:** any new screen (Phase 2 onward), the move of games and scores (Phase 7), open crews (D14,
guardrails only), brackets (Later-26; the schema leaves room).

**Done when:** every task in section 14 is done with its tests; the load test in section 13 passes; the move
script's part 1 passes its checks on a copy of v1; Fable's review has no open finding.

---

## 1. Decisions this spec carries

| Area | Decisions |
|---|---|
| The freeze and the new project | D19, D20 |
| Crews, roles, organizers | D12 (as revised), D16, D21, D41 |
| People and placeholders | D20 (corrected), D22, D23, D37, D38, D40 |
| Containers | D3, D4, D11, D25, D29 (1), D31, D34, D36, D41 |
| Who sees what | D13, D36, D44 |
| Stored choices | D42 |
| Live updates | D26; CLAUDE.md rules #15, #19, #20 (relaxed), #22 |
| Notifications | D18, D35 |
| Scale | SCALE_AUDIT fix list 1 to 8; the scaling note of 20 Dec (`claude/SCALING_AND_CDN.md`, part 1) |
| Testing | D43 (no screens in Phase 1, so no agent test; the load test is the check) |

Where this spec and a decision disagree, the decision wins and the spec is wrong: flag it, don't follow it.

---

## 2. The freeze (D19; P1-01 to P1-04, P1-34)

- `v1` is cut (P1-01, done 20 Dec at `849b73a9`, protected by `v1-ruleset`). bbmi.app follows `v1` and builds
  nothing else (P1-02). A new Supabase project and a new Vercel project serve `main` (P1-03, P1-04), each with an
  Ignored Build Step so neither project builds the other's branch.
- **Nothing built on `main` can reach v1's data.** No `main` environment variable names the v1 project; the
  prod-migrations workflow stays pinned to v1's project ref.
- CI runs on `v1` as well as `main` (P1-34), so a BBMI fix gets CI.
- The new Supabase project receives nothing until the baseline in section 10 exists. No `supabase link` or
  `db push` against it before then.

---

## 3. Accounts and people

**The rule:** a person is someone in a crew. Every game, team, score, expense and role points at a person,
never at a login. A login is optional and attached to a person (D20 as corrected, D22, DATA_MOVE_AUDIT §2).

Proposed shape:

| Table | Holds | Key points |
|---|---|---|
| `accounts` | One row per login: display defaults, avatar, notification preferences, the app-admin flag | `id` = `auth.users.id` (uuid). Email lives only on `auth.users` and is never readable by another member (D16) |
| `people` | One row per person per crew: `crew_id` (NOT NULL), `account_id` (nullable), `name` in this crew, `email` while pending (private to admins), state | An account in three crews is three people rows. A placeholder is a person with no account and no email; pending has an email and no account |

- **States** (a stored name, D42): `member` (in the crew, with an account), `pending` (an email, no account yet;
  "pending invite" until sent, then "invited Dec 17"), `placeholder` (a name only), `suggested` (a trip
  organizer who is not an admin suggested them, D21; drops off if declined). A placeholder added on a
  competition or trip with Add names is a person of the crew, shown with placeholders on the Members page;
  converting placeholders into members is Later (D40).
- **A name typed at game time is not a person** (D37). It lives on the game only, as a player row with a name
  and no `person_id`, has no access, and never carries over.
- **Deleting a login** removes the account and the link; the person stays, by name, with their scores (D20
  corrected; today's mig 132 behaviour, re-expressed).
- **Merging** (D22, P1-11): an admin can merge a placeholder into a person already in the crew, and two
  placeholders into one. One database function moves every person reference; a guard test diffs it against the
  schema, so a new person-referencing column can't be missed (the v1 lesson in CLAUDE.md's merge section).
- **Joining by invite** (D38): the Join tap attaches the account to the pending person. Nothing moves to an
  account without its owner's tap.
- **App-admin flag** (X9, P1-23): a column on `accounts`, set for one account, read by the admin page only.

**For Fable:** whether `email` on a pending person sits on `people` with a column grant, or in a separate
admins-only table; and the exact merge function.

---

## 4. Containers

### Crews (`crews`, `crew_members` is folded into `people`)

- The table is `crews` (the database speaks the code's word; this overrides D1's "code keeps circles").
- Columns of note: `name`, `color` (a crew color name, D42), `mark` (a crew mark name), `archived_at`,
  `deleted_at` (soft delete, 30-day restore by the admin tool, D16, D27), `join_policy` (stored, not shown; D14).
- Membership is the `people` rows with state `member` and a role.

### Trips (`trips`, `trip_people`)

- `crew_id` NOT NULL (D4). A trip's people are rows in `trip_people` pointing at `people`; everyone on a trip is
  a person of its crew (one write path adds both).
- **Only the trip's people see the trip** (D44), its games and its competition included.
- Trip mode is derived from the trip having a competition and its dates (D31, D15's window); nothing stored.

### Competitions (`competitions`, `competition_stages`, `competition_people`, `teams`, `team_members`)

- `crew_id` NOT NULL (D29 (1): there is no crewless competition). `trip_id` nullable, unique where not null (at
  most one per trip). Nulling `trip_id` detaches it with no other change (D41).
- **Ordered stages from day one** (D25, P1-32): a competition has one or more stages in order. Launch offers one
  stage at a time; the schema must not.
- **Kinds** (stored names, D42): `cup_head_to_head`, `cup_standings`, `series`, and `bracket` (in the set, not
  offered, Later-26).
- **Who's in** (D36): `competition_people`. A trip's competition takes its player pool from the trip's people; a
  crew competition from the crew (D41).
- **In planning until an organizer opens it** (D36): `opened_at`. Before that, only its people with a job in it
  (an organizer, a game organizer, a captain) can open it.
- Teams belong to one competition (D23: new every year). `team_members` points at people; captains are a flag.
- A competition with one game is legal; nothing checks for two or more (D41).

### Games (`games`, `game_players`, the score tables)

- A game's home is exactly one of: a trip, a crew, a competition, or nothing (D3, D41). A competition game also
  carries its competition's crew. **Just for fun** is a trip or crew game with no `competition_id`: derived,
  never a flag.
- A new trip game counts toward the trip's competition by default; the choice is made by Add a game, never by
  where it was started (D41, rule #29 as amended).
- `game_players`: a `person_id`, or a game-only `name` (D37); exactly one of the two.
- Score storage keeps today's two shapes (CLAUDE.md #27): per-hole entries and match hole outcomes, plus the
  skins and pick'em tables the engine reads. Section 8 adds `started_at`.
- Game organizers replace v1's `game_delegates` (D21).

---

## 5. Roles and authority

- **Crew roles:** `admin`, `member` (D21). Several admins; the last admin can't leave (D16).
- **Organizer** is a job on one thing, not a crew role (D21, D41): a trip's organizers (whoever started it plus
  co-organizers), a competition's organizers, a game's organizers. Admins can do anything in their crew.
- **Captains** are per team.
- **Every grant checks current membership** (CLAUDE.md #30): a relationship row (organizer, captain, player)
  grants nothing once the person has left the crew or trip.
- **Helpers answer about the caller** (CLAUDE.md #28): every permission helper's answer depends on who is
  asking; a container-fact helper is gated inside its body or kept out of the exposed schema.
- **Crew-aware helpers** (P1-20, SCALE_AUDIT 6): `is_crew_member`, `crew_role`, `is_organizer_of(thing)`,
  answered from indexed membership rows. No helper reaches membership through `games.trip_id`.

---

## 6. Who sees what (D13, D36, D44; P1-14, P1-15)

**One rule:** you see a thing if you are one of the people of the container it belongs to.

| Thing | Seen by |
|---|---|
| A crew game (no trip, no competition) | the crew (D13) |
| A competition, and its games | its people (D36) |
| A trip, its games and its competition | the trip's people (D44) |
| A game with no crew | its players with an account |

**How it is answered** (SCALE_AUDIT fix 1, the lead item):
- **Once per game, never once per score row.** A read of scores, results, outcomes or players asks one question,
  "which of these games may I see?", and gets a set of game ids, found from the caller's own membership rows by
  index. Score rows are then filtered by `game_id` through the existing indexes. No plan may scan `games`.
- **One answer for every game-scoped table**, so trips, competitions and crews don't each grow their own arm.
- **Read rules and write rules are separate** (P1-15). No `FOR ALL` policy; "may I score this?" is asked on a
  write, where it is one row.
- The SELECT-is-also-an-UPDATE-check coupling (CLAUDE.md #26) is designed for, not relied on: every UPDATE policy
  states its own `WITH CHECK`.

**Done when** (from SCALE_AUDIT fix 1): `EXPLAIN ANALYZE` of the hot reads as a member shows no sub-plan looping
per score row and no sequential scan of `games`; a member's read is within 2x of the same read without RLS plus
one membership lookup.

---

## 7. Stored choices are names (D42; CLAUDE.md rebuild rule 9)

Every enumerated value is stored as a name, checked by a CHECK over its set, and listed once in a code library as
a `const` array (the type, the CHECK and every `Record` keyed by it come from that one list). The sets Phase 1
needs:

| Set | Names | Library |
|---|---|---|
| Crew role | admin, member | roles module |
| Person state | member, pending, placeholder, suggested | people module |
| Crew color | red, orange, ochre, lime, green, blue, purple, pink, default | `BRAND_TOKENS.md` section 4 |
| Team color | red, orange, yellow, lime, green, blue, purple, pink | `BRAND_TOKENS.md` section 3 |
| Crew mark | the `ds.CREW_MARKS` names | marks module |
| Game type | the ten `gtt_*` ids (`gameTypes.ts`) | `gameTypes.ts` |
| Competition kind | cup_head_to_head, cup_standings, series, bracket | competitions module |
| Game status, stage | today's sets, renamed where the word changed (D10: canceled) | games module |
| Join policy | the D14 set | crews module |

A CHECK whose set must change gets a migration; a CHECK and its library disagreeing fails a guard test.

---

## 8. Scale, designed in (SCALE_AUDIT fix list; the scaling note)

The rules every design here is judged by (scaling note, part 1): **idle costs about nothing; cost per open
surface is constant however much someone has; anything that grows with history is paged; know the fan-out term
(writes x viewers).**

| Item | Requirement | Board |
|---|---|---|
| Started | `games.started_at`, set by the first score of either shape, cleared by a reset. Read one column; never infer it from score rows | P1-16 |
| One broadcast per game per statement | A statement touching 288 score rows of one game sends one message per topic. Statement-level triggers with a transition table, or a per-game debounce in the database | P1-17 |
| Standings on write | Stored standings per competition, written when a result changes; the live projection computed once per event, not per viewer | P1-18 |
| Home index | `home_items` keyed by account: one row per thing a person can see that belongs on Home, written when its state changes; read with one indexed query. Measure the write cost per change at a 200-person crew in the spec's Phase 0 | P1-19 |
| Event queue | Pushes, email and follow-up work are recorded in the request and sent by a background worker in bounded batches. The request never waits on a send | P1-21 |
| Paged lists | Every list that grows with history (a crew's games, Your games, past trips, members) is paged and filtered by state in the query | P1-22 |
| Work after a commit | Best-effort by construction (CLAUDE.md); a failed follow-up never reports a committed save as failed | all |
| Failed reads | Read through the `rowOrThrow` family before any write (CLAUDE.md) | all |

**For Fable:** the event queue's mechanism (Supabase Queues / pgmq with a scheduled worker, or a table and a
cron); the standings row's shape; the Home index's columns and who writes it.

---

## 9. Live updates (D26; P1-33)

- **Private, members-only, listen-only channels carry the change itself**, once, and every phone applies it with
  no follow-up request. Authorization through Supabase Realtime's RLS on `realtime.messages`, using the same
  visibility answer as section 6.
- **Topics:** one per live game, one per competition, one per crew, one per person (for Home). A screen joins one
  shared, ref-counted channel per scope (CLAUDE.md #22); Home never joins a topic per crew.
- **A payload carries only what every listener may already read.**
- **The person entering scores still wins** over an incoming update (CLAUDE.md #15).
- **Catching up** is one fetch of the current state on wake or reconnect. A slow backstop poll runs only while the
  screen is open, measured in minutes (CLAUDE.md #19, #20); it goes only if a test shows a dead connection is
  always detected.
- Public topics, if any remain, keep rule #20 (signal only).

---

## 10. The baseline migration (P1-08)

- One migration builds the whole schema on an empty database. UUID keys everywhere (D20); every table states its
  grants (CLAUDE.md, "ADD a table → state its grants"); every table enables RLS in the same migration that
  creates it; every view `security_invoker`.
- The production project was created with automatic Data API grants OFF (so it matches the fresh local database CI
  replays) and automatic RLS on new `public` tables ON. The automatic RLS is a backstop that fails closed; the
  migrations never rely on it, because CI's database doesn't have it. A guard test fails any `public` table without
  RLS enabled, so the backstop never has to fire.
- The 228 v1 migrations move to an archive folder and are not replayed. CI replays the baseline from zero on every
  run, as today (#636).
- Carry the guards that still apply: `migrationGrants.guard.test.ts`, `publicViews.catalogue.test.ts`, the local
  test database guard (`assertLocalTestDatabase.ts`), the split env loader.
- A seed for local work and the four shared test users, rebuilt for the new model. Folded issues: #1377, #1540,
  #1552, #549 (test isolation and retries).
- Every FK stated; the v1 dangling references don't recur (#595, #956).
- **One Node version everywhere.** `.nvmrc` and CI say 20, v1's Vercel project runs 24, and the new project
  started on 26. Node 20 is past end of life; the rebuild moves `.nvmrc`, `engines` and CI to 24, the version
  v1 has run in production, and the new Vercel project is set to match.

---

## 11. Carry over the engine and the game screens (P1-24, P1-25)

- **Carried with their tests, unchanged in behaviour:** the pure scoring and competition modules in `src/lib`
  (`strokePlay`, `matchPlay`, `rackNStack`, `skins`, `stableford`, `gloriousHoles`, the pick'em and bracket
  modules, `competitionPlacement`, `cupCompletion`, `pointsClinch`, `standingsRows`, `scoreReconcile`,
  `configHash`) and the persistence-agnostic game screens in `src/components/games` (CLAUDE.md #7). A bug that
  lives in carried code comes with it and is fixed in the phase that carries it.
- **Rewritten:** the data access under them, for people and crews on the new schema.
- Folded issues: #913, #952, #1207, #1287, #1310, #1317, #1688 (P1-24), #1524 (P1-25).
- **Settings fields** (`config`, `modifiers`, `bracket_config`, News blocks) are checked for buried person, team
  or group ids before the move (P1-27).
- **One origin helper.** v1 reads `NEXT_PUBLIC_SITE_URL` in four places with two different fallbacks: the tRPC
  helpers fall back to `VERCEL_URL`, while `email.ts` and `layout.tsx` fall back to localhost. The rebuild has one
  function (`NEXT_PUBLIC_SITE_URL`, then `https://` + `VERCEL_URL`, then localhost) and every reader calls it.
  The new Vercel project sets `NEXT_PUBLIC_SITE_URL` for Production only, so a preview's links and API calls
  point at the preview itself, never at production.

---

## 12. Move script, part 1 (D23; P1-26)

- **Carried:** BBMI 2023 to 2026 becomes one crew (Zach and Brad admins); the Clemson Fall Golf Trip becomes its
  own crew (JD admin). Everything else is test data and stays in v1 only, Test Apparatus included.
- **People:** each account on a carried trip becomes a person of that crew; each placeholder becomes a placeholder
  person. The three BBMI "Frank" placeholders become one. No placeholder is linked to an account. The 65 guests on
  no trip and the one never-confirmed signup are dropped.
- **Logins** move between the two Supabase projects; everyone signs in again (D19).
- **The possible-matches list** (names that may be the same person) is written locally and never committed (no
  personal data in reports).
- **Checks the script must pass:** counts per crew against v1; every person reference resolves; a rerun is a
  no-op. Part 2 (games, scores, results, checked by recomputing every result against v1) is Phase 7.

---

## 13. The load test (P1-28; folds #673)

On the seeded volume (`scripts/load/seed-bulk.sql`, rebuilt for the new schema) and `scripts/load/load.mjs`:

- the reads in section 6 as a member, within 2x of the same reads without RLS plus one membership lookup;
- the 408-game crew's board loads;
- 4 scorers and 20 watchers pass, with one message per game per statement on every topic;
- Home is one indexed read per open.

Any bottleneck found is a discussion with Zach, not a reflex (plan principles): the report gives the design change
and what more capacity would buy.

---

## 14. Tasks for Claude Code

In order; each its own commit and PR-sized where it can be. Phase 0 first: Claude Code reads this spec against
the code and the decisions, reports what it got wrong, and STOPs.

1. **Phase 0 report-and-STOP** (Opus 5.5).
2. **CI on `v1`** (P1-34).
3. **Baseline migration and its guards** (P1-08), from Fable's approved schema.
4. **Crews, people, roles, organizers** (P1-09, P1-10, P1-20, P1-23).
5. **Merge and account deletion** (P1-11, P1-12).
6. **Visibility and separate read and write rules** (P1-14, P1-15).
7. **Stored started, one broadcast per statement, stored standings** (P1-16, P1-17, P1-18).
8. **Private live channels** (P1-33).
9. **Home index and its topic** (P1-19).
10. **Event queue** (P1-21).
11. **Paged lists** (P1-22).
12. **Carry over the engine and screens; data access for people and crews** (P1-24, P1-25).
13. **Settings fields check** (P1-27).
14. **Move script, part 1** (P1-26).
15. **Load test** (P1-28). STOP with the numbers.
16. **Housekeeping:** stacked-PR CI (P1-29), skew protection (P1-30), the Windows path in a source guard (P1-31).

**Open-crew guardrails** (P1-13, D14) are checked in every task, not built: nothing may rule out a join policy,
invites that target a crew, competition or trip, paged member lists, or private contact details.

**DO NOT:**
- touch `v1`, bbmi.app, or v1's Supabase project;
- link or push to the new project before the baseline is approved;
- apply a migration through the Supabase MCP (CLAUDE.md);
- store a hex value, a label or a free-text role in a row (D42);
- put a score, a name or a standing in a payload on a public topic (#20);
- write a second rollup, a second finalize, or a second "has this been played" predicate (CLAUDE.md #8, #27).

---

## 15. Open, for Fable and Zach

1. **Pending email** on `people` with a column grant, or a separate admins-only table (section 3).
2. **The event queue's mechanism** (section 8).
3. **Organizer tables:** one per container (trip, competition, game) or one table with a typed target. A typed
   target loses the foreign key, so one per container is the starting point.
4. **Who writes the Home index:** triggers, or the event queue's worker.
5. **Which database previews use.** D43's agent testing runs on a preview with seeded accounts and never on
   production, but the new Vercel project's previews point at the PMDF database, which will hold the crews' real
   data once the move script runs. Options: a second small Supabase project for previews (about $10 a month),
   Supabase branching (billed per branch while it runs), or sharing the PMDF database until the move. Until this
   is decided, `SUPABASE_SERVICE_ROLE_KEY` is set for Production only, as in v1. Settle before Phase 2's testing
   (P2-14).

## Appendix A. v1 tables, and where each goes

| v1 table | New home |
|---|---|
| `users` | `accounts` (logins) and `people` (one per crew); placeholders become `people` |
| `circles`, `circle_members` | `crews`; membership folds into `people` |
| `circle_events`, `circle_courses` | not carried (stubs) |
| `trips`, `trip_members`, `trip_departures` | `trips`, `trip_people` (travel details on the trip person) |
| `competitions`, `teams`, `team_assignments` | `competitions`, `competition_stages`, `competition_people`, `teams`, `team_members` |
| `games`, `game_participants`, `game_delegates`, `play_groups`, `game_matches` | `games`, `game_players`, game organizers, play groups and matches |
| `score_entries`, `match_hole_outcomes`, `skins_hole_outcomes`, `game_results`, `game_recredits` | carried in shape (#27) |
| `pickem_*`, `bracket_*` | carried in shape; brackets dormant (Later-26) |
| `courses`, `golf_courses` | global course data, as today |
| `game_type_templates` | not carried; game types live in code (#440) |
| `expenses`, `expense_splits` | carried, pointing at people (Phase 6 builds on them) |
| `date_polls`, `date_windows`, `date_poll_votes`, `ideas`, `idea_votes`, `idea_lodging_options`, `archived_ideas`, `catalog_ideas` | trip planning, carried in shape for Phase 6 |
| `schedule_items`, `logistics_items`, `quick_info_tiles` | trip itinerary and info, Phase 6 |
| `news_posts`, `news_reads` | carried; News's place is decided in Phase 6 (D36 (3)) |
| `messages`, `chat_reads` | not carried (chat retired, D28 (3), D23) |
| `invites` | re-designed: targets a crew, competition or trip; `max_uses`, `expires_at` (guardrails) |
| `push_subscriptions`, `push_send_log` | carried; the log moves under the event queue |
| `api_usage_daily` | carried |

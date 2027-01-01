# CLAUDE.md

**Put Me Down For** (PMDF): a mobile-first scoreboard for crews who play together (golf, cards, any game), with
trips, competitions and history. This is the rebuild of BuddyTrip. The frozen v1 app lives on the `v1` branch
and still serves bbmi.app; its own rulebook is that branch's `CLAUDE.md`, and the full text of it is kept in
`docs/LESSONS.md` for its stories. New docs go in a `docs/` folder (see `docs/README.md`), never the repo root. **On `main`, this file governs.**

## How to use this file

These are defaults, not commandments. They exist to save time and money, and a rule that costs more than it
saves is wrong. If you know a better way, or a rule here fights the task, say so plainly, with why, and propose
the change: Zach would rather be argued with than obeyed into a worse result.

**Don't legislate from one incident.** Fix the bug, note the lesson in the PR or `docs/LESSONS.md`, and move
on. A rule joins this file only when the same mistake has recurred or the cost of missing it is high (security,
lost data, money), and it goes in as one short paragraph. Investigations ("why did Vercel email me", "why didn't
that merge") get answered and closed, not turned into process.

**Priorities, in order:** correct and secure; cheap to run; fast where people feel it; simple to change. Keep
hosting at the smallest plan that does the job (today one Supabase project on Micro and one Vercel Pro team);
a cost increase is a decision for Zach with the numbers, never a side effect. When something is slow, find the
design fix before reaching for more capacity.

## Where things are

| Need | Look in |
|---|---|
| What Zach decided, and why | `docs/design/REDESIGN_PLAN.md`, by D-number. Cite the number in the PR that builds it. |
| The data model, access rules and build tasks | `docs/specs/CREWS_FOUNDATION.md` and its SQL, `CREWS_FOUNDATION_SCHEMA.md` |
| What's done and what's next | The Rebuild Board (Zach's artifact), item ids like P1-08 |
| Who does what, and how a new Claude picks up the work | `docs/HANDOFF.md` |
| How a screen looks | The Workflow Wireframes canvas; parts in `docs/design/canvas/ds.py` (the brand kit's Style guide renders them) |
| Colors, type, glyphs | `docs/design/BRAND_TOKENS.md` (checked by `docs/design/canvas/check_tokens.py`), `docs/design/TYPOGRAPHY.md`, `docs/design/glyphs` |
| Words on screen | `src/lib/vocabulary.ts`, and the table under Words below |
| Audits the rebuild rests on (scale, reachability, the data move) | `docs/audits/` |
| Domain, auth redirects, email | `docs/ops/DOMAIN_AND_EMAIL.md` |
| The worker (queued events) and its schedule | `docs/ops/WORKER.md` |
| Open tabs across a deploy, and cutting off a bad version | `docs/ops/DEPLOYS.md` |
| How v1 works, for porting | `docs/v1/` (references, not rules; delete each as its code is replaced) |
| Old incidents and v1 mechanics | `docs/LESSONS.md` (grep it; don't read it end to end) |

If two of these disagree, stop and ask; don't pick one silently. Code is ground truth for what exists; the
D-number is the spec for what doesn't exist yet. A PR that has to depart from a D-number stops and asks.

## Stack and environments

Next.js 16 (App Router) · React · TypeScript · Tailwind v4 · tRPC v11 · TanStack Query v5 · Supabase (Postgres,
Auth, Realtime) · Zod · Vitest · Playwright · Vercel. Node 24 everywhere (`.nvmrc`).

| | Rebuild (`main`) | v1 (`v1`, frozen) |
|---|---|---|
| Vercel project | `pmdf`, functions in `iad1`, behind Vercel sign-in until launch | `buddytrip-app`, serves bbmi.app |
| Supabase project | **PMDF**, us-east-1, ref `rvmzwmvrdurzoblqplll` | BuddyTrip, us-west-2, ref `nezhuwyfirrbmyojpiyx`, in a free org |
| Previews | Share the PMDF database until the cutover (spec, question 5) | none |

The PMDF database holds no real use until the cutover. Sign-ups are off there; test accounts come from the
seed. The move from v1 runs at the cutover (D19, P7), from the BBMI database.

## Building a screen from the drawings

1. **Every surface is built from the parts in `ds.py`.** A part becomes one component, named for the part
   (`person_face` → `PersonFace`), and every screen that shows that thing uses it. A screen that draws its own
   version of a part is drift even when it looks identical today (D40).
2. **A part not in `ds.py` is not defined.** Ask before inventing one; a new case is a ruling first, then a
   part, then a screen.
3. **Type uses `TYPOGRAPHY.md`'s roles, never a bare size** (D33). Nothing under 12px; text fields 16px.
4. **Colors come from `BRAND_TOKENS.md`'s `@theme` block.** Never a hex value in a component.
5. **A game's icon is its drawn glyph**, from an exhaustive `Record` keyed by game type id with dice as the
   fallback. Utility icons are the app's lucide set.
6. **The signed-in person's face and name are always their own**, never a "Y" and "You". The word "you" is fine in a
   sentence, and as "(you)" beside the name in a list of people. Score sheets and results show the name alone.
7. **Drawings start from today's app.** A drawn screen names what it ports; read both. Where they differ and
   no D-number says why, ask.
8. **A stored choice is a name from one library** (D42): one `const` array per set gives the type, the
   database CHECK and every `Record` keyed by it. Never a hex value or a label in a row.

## Words

On-screen words come from `src/lib/vocabulary.ts`; read a term from there, never spell it inline.

| Concept | Word | Decision |
|---|---|---|
| People who play together | **Crew** | D1 |
| Crew roles | **Admin**, **Member** | D12, D21 |
| Running one thing | **Organizer**, scoped to a trip, a competition or a game. Not a crew role | D21, D41 |
| One play / many | a **game** is one play; a **competition** is games with an end result (one game is legal) | D29, D34, D41 |
| Kinds of competition | **Cup** (head to head, or standings) and **Game Series**. Bracket is Later | D25, D34, D41 |
| A competition on a trip | the same competition, linked by one nullable id; detaching changes nothing else | D11, D41 |
| A game outside a competition's points | **Just for fun** on screen (side game in code) | D34 |
| A person in a crew | a **member** (signed up), **invited** (an email, not signed up: "invited Dec 17"), **suggested**, **former**. Nobody is in a crew by name alone | D21, D46 |
| A name | lives on one game, or in one competition's Who's in; never on a trip or in a crew | D37, D46 |
| A name typed on one game, beside a crew's people | **Guest** on screen. Only a word: nothing is stored as a guest, and it isn't v1's guests | Zach, 29 Dec; D37, D46 |
| Picking people | **Player pool** (with **Manage**); **Add names** at game time and in a competition's Who's in; **+ Add someone** on the crew | D40, D46 |
| Ending early | **Cancel game**, **Cancel series**; never "abandon" | D10 |
| Points to a team or player | **award**; never pay or payout (those are money words) | carried from v1 |
| Tab bar | Home · Crews · + · Events · You | D5 |

**Copy says what is being confirmed, plus what the reader can act on. Nothing else.** Cut every line that
explains what the system does. A refusal gives the reason and names an action the reader can actually take,
on a surface their role can reach; a message pointing at something that isn't there is worse than none.

## Working rules

- **Read `git status` before anything that overwrites the working tree** (`checkout -- .`, `restore`,
  `reset --hard`, `clean`, `stash` with untracked files). Uncommitted work it overwrites is gone for good. For a
  control run, use a separate `git worktree`, never a checkout over the tree you're in.
- **Stage by path**, and read `git status --short` before committing, so a commit holds only what its message
  says.
- **One task, one commit; one feature, one branch; a PR per phase.** Never merge with failing checks. Check a
  PR's base is `main` unless stacking on purpose.
- **Follow-up work goes on a fresh branch**, never on the branch of a PR that is open for review or already
  merged: a push to a merged PR's branch gets no CI and looks finished.
- **During a GitHub Actions incident, don't re-run workflows**; wait it out. A re-run can wedge.
- **"Unconfirmed" is a valid answer.** If you can't point at the proof, say unconfirmed.
- **No impact numbers without shown work.** A predicted saving gets remembered as a measured one.
- **A finding must come from the check that found it.** Derive the summary from the output; never echo a
  conclusion a command might not have reached. No matches only means no search if the filter couldn't see it.
- **Never write an issue or PR number you haven't read back from GitHub.** Predicted numbers are as wrong as
  remembered ones.
- **Out of scope? File it, don't fix it on the side.** Anything you find that isn't this task becomes a GitHub
  issue in the same session, with one kind label (`bug`, `feature`, `chore`, `polish`, `refactor`,
  `dead-code`) and what you saw. Then carry on with the task.
- **Check findings against open PRs** before reporting, and say when one contradicts in-flight work.

**Look early (Verification Cadence).** The moment a screen is reachable in the running app (half-wired and
ugly counts), stop building on top of it and ask Zach to look: give the URL, the state to be in (which crew,
which role), what isn't built yet, and one or two specific questions. Keep working on anything that doesn't
sit on that screen. Ask again only when what the screen *is* changes, not for styling or copy. On the bracket
build a person looking found about three times what every automated check found combined.

**Done** means: built, tests written and passing, committed, `npx tsc --noEmit` clean, lint clean with the CI
command (`eslint --max-warnings 0`), no console errors, and the first look asked for.

## Issues and the Board

GitHub issues are the inbox; the Rebuild Board is the plan. Logging an issue doesn't get it fixed: putting it
on the Board in a phase does. The PM Claude triages and Zach rules.

- **Triaged** means the issue is on a Board item (the item's note says `Issues: #N`) in a phase, or closed with
  a one-line reason (fixed, wontfix, duplicate, obsolete since the rebuild).
- **What can't wait:** an issue that can tell people something false, lose data or open a security gap goes in
  the current or next phase, never Later.
- **The phase gate.** A phase isn't done until: every open issue is triaged; every issue on this phase's items
  is closed or moved to a later phase with Zach's OK and a reason; and anything this phase made obsolete is
  closed. Then the next phase starts.
- **The guide.** A phase isn't done until both its pages are written or updated: `docs/guide` for players, `docs/dev` for
  developers. A PR that changes behavior updates whichever it affects.
- A PR that fixes an issue says `Closes #N`. The phase lives on the Board, not in a label or milestone, so
  there is one place to look.

## Database and migrations

- **Migrations are files** in `supabase/migrations/` named `YYYYMMDDHHMMSS_NNN_name.sql`; the timestamp orders
  them, the `NNN` is cosmetic (check `main` for the next free one). CI rebuilds the whole history on a fresh
  local database every run, so every migration must replay from empty: additive, idempotent, never keyed on one
  environment's ids.
- **Zach applies production migrations by hand**, separately from merging, and only from a branch whose
  migration is already merged to `main` (`db push` reads the filesystem, not git). **Before a push, check which
  project is linked:** `main` goes to PMDF (`rvmzwmvrdurzoblqplll`); a machine still linked to v1's project would
  push the rebuild's schema into v1. The manual GitHub workflow (`prod-migrations.yml`) checks the target for
  you.
- **Never apply migrations through the Supabase MCP tool** (it records the wrong version); read-only queries
  only.
- **Order across a deploy:** an addition lands and is pushed before the code that reads it; a removal goes the
  other way (stop using it, deploy, then drop it in a follow-up). **From launch** (not before), that follow-up also
  waits 7 days: Skew Protection keeps an open tab on its old server that long (`docs/ops/DEPLOYS.md`).
- **Never edit an applied migration**; write a new one. A migration that reverses an earlier one cites it and
  says why.
- **Every table states its grants and turns on RLS in the migration that creates it**, named per table. The
  PMDF project gives new tables TRUNCATE, REFERENCES, TRIGGER and MAINTAIN by default; the baseline takes that away,
  `roles.sql` gives CI's database the same start, and `catalogue.guard.test.ts` checks nothing is left.
- **Never raise a refusal with SQLSTATE 40001** from a function PostgREST serves: it retries until timeout. Use
  55000 for "stale, review again".
- **Ids are UUIDs** (D20). People link to `auth.users` through `accounts`; see the spec.
- **Mock data lives in `supabase/seed.sql`**, never in a migration. Seed sequentially, not with `Promise.all`.

## Access rules (RLS): the lessons the schema is built on

1. **A SELECT policy is also an UPDATE check.** Postgres checks the new row against SELECT, so a row can't be
   moved out of your sight; widening a SELECT policy silently widens the matching UPDATE. Work out the write
   before widening a read.
2. **A `SECURITY DEFINER` helper must answer about the caller.** Change the caller, keep the argument: if the
   answer doesn't move, the helper leaks a fact about the container to anyone who can name it. Keep such
   helpers out of the exposed schema (the spec puts them in `private`).
3. **A relationship row never grants on its own.** An organizer, captain or invite row grants only while the
   person is still a current member of the container; the check joins to membership in the same expression.
4. **A NULL compared with the caller fails open.** `NOT (x = auth.uid())` is NULL when `x` is NULL; use
   `IS DISTINCT FROM` or `COALESCE`. Every nullable column that meets the caller is a place to look.
5. **A signal from a function to a trigger lives in a table no client can write**, never in a session setting
   a client could set or that may be unset on a fresh connection.
6. **Visibility is answered once per statement**, as a set, never per row; a write's check reads the one row
   it needs (a point check), not the whole visible set.

Each rule in the spec's section 16 has a test with two arms (allowed and refused) and a mutation that must turn
it red. Write the refused arm against a fresh connection where state could leak.

## Testing

- **Every new tRPC router and database function gets tests**, next to what they test. Integration tests run
  against the local Supabase stack; budget 60s for test and hook timeouts.
- **Before believing a green result, prove the check can go red.** Break the code once and watch the test
  fail. Before writing a guard, ask what would have to be true for it to fail; if the answer is "the code
  wouldn't compile", it isn't a guard. Spend this effort where it pays: access rules, money, anything that can
  lose data. A UI test doesn't need a mutation campaign.
- **Assert the mechanism, not a string the page happens to contain.** A substring check is valid only if
  nothing else in the region (including a nested copy of the same component) can produce it; prefer a
  `data-testid` or an exact value.
- **A fixture sends what the real caller sends.** Build payloads with the app's own builder; a missing key
  that defaults to the expensive branch makes a measurement describe a path the app never takes.
- **A test that does a destructive write sets up its own state**, so a failing guard can't poison the next
  case.
- **Run the gate's own command** (CI's lint, test and typecheck commands), not a weaker local version.
- **A red integration test is real until proven otherwise.** Re-run it in isolation to confirm, and compare
  against `main` before blaming the environment.
- **A fix that helps is evidence, not proof.** If failures remain, your explanation has to account for them.

## Code rules

- **A failed read is never data to anything that writes.** supabase-js returns `data: null` on failure, so
  `data ?? []` turns an outage into "no rows". Read through helpers that throw on error, and do every read
  before the first write.
- **Work after a commit is best-effort.** A push, a recompute or a broadcast that fails after the save commits
  must never report the save as failed; build its client inside the `try`.
- **Empty is not unknown.** `[]` and `{}` are truthy; "resolved to nothing" and "not set yet" need different
  checks and often different words on screen.
- **Derived values recompute when any input changes**, not only the obvious one; list the inputs.
- **One home for shared logic.** A pure scoring or lifecycle function lives in one client-safe module that
  the live screen and the stored result both call; a second copy is how the same bug gets found seven times.
- **Realtime:** a shared topic is ref-counted (two components may watch it); a dead subscription says so;
  one invalidation helper per query set; omit an optional key rather than passing `undefined`. On private
  channels the database may send the change itself (D26); the person entering scores always wins over a
  remote update; a slow backstop poll runs only while the screen is open.
- **A declared type is not a runtime guarantee across a library boundary.** When behaviour and type disagree,
  read the library's code, and pin a silent contract with a runtime test.
- **Before removing a guard, list what it was holding up.**
- **When moving code, check every note, banner and empty state still reaches the person who can act on it.**

## Cost and performance

- **Know what a feature costs to run before building it**: queries per screen, realtime messages per score,
  function invocations per page. The spec's section 8 sets the shape (stored standings, one broadcast per
  statement, a per-person Home list, paged lists).
- **Idle costs nothing.** A screen where nothing changes makes no requests: freshness comes from Supabase
  Realtime, and polling is a backstop measured in minutes. Anything that polls says how often and why.
- **The cost of an open screen doesn't grow with history.** One shared channel per scope, not one per game;
  anything that grows with the years (games, results, trips, members) is paged. Each score write refetches
  for every viewer, so cost is writes × viewers: watch it if events get spectators.
- **No new paid service, add-on or plan change without Zach's OK and the monthly number.**
- **A decision that bets on scale or cost adds a row to `docs/ops/WATCHLIST.md` in the same PR:** what to
  measure, where the number comes from, when to investigate, when it hurts, and what we'd move to.
- **Measure before optimizing, and measure the thing itself** (a component by its braces, not a line range).
  A number that decides an architecture question is produced twice, by different means.

## Local environment

- **In a cloud thread, use Node 24.** The cloud environment defaults to Node 22; put `/opt/node24/bin` first on
  `PATH` in the same command as `node` or `npm` (`export PATH=/opt/node24/bin:$PATH && npm ci`). Start the
  local stack with `scripts/start-local-supabase.sh` (plain `npx supabase start` fails there; the script says why).
  `reset` rebuilds the database, `seed` adds the local test data. The environment holds no Supabase or Vercel
  keys, on purpose.
- **You may not have the database you think you have.** Tests run against the local stack, never PMDF or v1
  production; the test setup aborts on a non-local URL (`ALLOW_REMOTE_TEST_DB=1` is the explicit override).
  Slowness is the tell.
- **You don't have the machine to yourself.** Worktrees share ports and one local Supabase stack. Check which
  tree a dev server or Playwright is actually serving before trusting a result; don't restart the shared stack
  under another session.
- **A schema change locally needs PostgREST reloaded** (`NOTIFY pgrst, 'reload schema'`), not a reset.
- **When the dev overlay and `tsc` disagree, trust `tsc`** and clear `.next`.
- **An E2E failure starts with `scripts/reproduce-ci-e2e.sh`** (a fresh database and a production build, as CI
  runs it), not with the dev server.

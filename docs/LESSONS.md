# Lessons: the v1 rulebook, kept whole

This is `CLAUDE.md` as it stood on 22 Dec 2026, when `v1` was frozen and `main` became the rebuild. It is kept
here word for word so the incidents, the reasoning and the v1 mechanics stay searchable. **It is not loaded
into every session and it is not the rulebook for the rebuild:** `CLAUDE.md` is. The same text also lives on
the `v1` branch as that branch's `CLAUDE.md` (from the day `v1` was cut, so without the last few rebuild
edits), where it still governs v1 code.

Read it when a lesson's story would help (grep for the mechanism, the error text or the file name), not as a
checklist. Where it disagrees with `CLAUDE.md` or a D-number, they win.

---

# CLAUDE.md

## Project Overview

- **BuddyTrip** — mobile-first group trip planning and competition scoring app
- Repo: github.com/zgrether/buddytrip
- Deployed: bbmi.app

## Stack

- Next.js 15 (App Router) · React 18 · TypeScript · Tailwind v4 · tRPC v11 · TanStack Query v5 · Supabase (Postgres + Auth + Realtime) · Zod · Vitest · Playwright · Vercel

## Glossary — ratified nomenclature (one word per concept, every layer)

Consistency is load-bearing: the same concept under two names is how auth/spec
seams drift. These are the canonical terms — use them in code identifiers, DB
values, and UI copy alike. (Ratified in `TRACKER.md` §3; this is the home of
record.) Any rename must declare which layer it touches —
**display-string** (cosmetic), **code-identifier** (`tsc`+grep catch misses), or
**DB-value** (an enum/string RLS branches on — `tsc` CANNOT catch a missed RLS
string; highest risk, needs an atomic migration + auth verification).

**For the rebuild, the words below change: see "The rebuild (Put Me Down For)" after this table.**

**The on-screen words themselves live in `src/lib/vocabulary.ts`** (#1619):
competition types, match states, result words, roles, and the names of the
app's own actions (Re-credit, Side game, Withdrew). Read a term from there,
never spell it; `vocabulary.guard.test.ts` fails on an inline spelling (roles
excepted — a role's label is spelled like the stored value RLS reads, so no
text check can tell them apart; the file says why). This table records the
DECISIONS behind the words — the history, the landmines, the layer each
rename touched — and does not restate the word lists. One-off sentences stay
in their components.

**Competition hierarchy (4 levels):** competition leaderboard (cup standings) →
game scoreboard (one game's state) → game score entry (entering scores) → game
scorecard (hole-by-hole). "hub" is retired. "face" stays a *navigation* term only
(`CompetitionFace.tsx` — a competition is a face, not a tab).

| Concept | Canonical | Note / landmine |
|---------|-----------|-----------------|
| Unit of play | **game** + **match** (a pairing inside match-play) | "round" means golf's 18 holes ONLY — never a game/match |
| Scoring-on / visibility | **enableScoring** / **Live** (first score flips it) / reveal = Go-Live | one action, one name (`matches.activate` was the old alias — renamed) |
| Combatants | **team** (roster) / **side** (slot, may be solo) | preserve the split — a side is a slot, a team is the roster |
| Rights | **Owner / Organizer / Member** (trip) · **owner / organizer / member** (comp) · **delegate** (game) | trip role VALUE is `Organizer` (mig 029, not "Planner"); the one game-scope term is `delegate`. The competition role an Organizer resolves to was `co_admin` until 2026-10-01 — one concept under two names, so it was renamed `organizer` (PR 8 permissions pass). **Layers:** code-identifier + display-string only; no DB value, function or policy ever held it (checked live), and the applied migrations that mention it in comments are history. The value crosses the API (`myCompetitionRole`), so client and server changed together. |
| A person | **member** (trip) / **participant** (game) / **guest** (placeholder) | ghost == guest — grep hazard |
| Container | **competition** (code) · on screen **Cup** (head to head) / **Tournament** (points-based, teams or individuals) · **Head-to-Head Cup** where a type is being CHOSEN | not "Events". **Two forms of one word (Zach, 2026-10-12):** where someone is choosing a type — the create flow's shape options, help that explains the kinds — the head-to-head kind is **Head-to-Head Cup** (`COMPETITION_CHOICE_WORD`, `EITHER_CHOICE`). Every **entry point** (the side games start card, the trip settings row) and the create panel's Build your own form say **"Start a Competition"**, from `COMPETITION_UMBRELLA`. The panel itself opens on the **starting-point picker**, "What are you playing?" (Zach, 2026-10-21): it also offers Just keep score, which makes no competition, so the umbrella is not its title. **"Starting point" now names the picker's presets** (Team cup weekend, Golf week, Bar-night bracket; `src/lib/startingPoints.ts`, stored as `competitions.starting_point`); before 2026-10-21 this row used it for the entry points, which are now called entry points so one word names one concept. Everywhere after the choice it is plain **Cup**: settings, refusals, the create panel's own name field and button. **Tournament** is the same word in both. A trip list does not show the type at all: the trip card's trophy shows the competition's own name, so "Turkey Cup" never reads "Turkey Cup · Cup". **Ratified 2026-10-12 (Zach), copy only:** never "Race" or "Tourney", and **no real event's name anywhere on screen** (no "Ryder Cup style", no "Presidents Cup"); **Bracket** stays the game-FORMAT word and is never called a tournament; **League** is reserved for the future season-long competition. Display-string tier — code identifiers, the `competitions` table and `scoring_model` keep their names. **The words have ONE home, `competitionWord(model)` / `competitionNoun(model)` in `src/lib/vocabulary.ts`**; a surface that can't know the kind (before one exists, across trips) says `EITHER_COMPETITION`, "Cup or Tournament". "competition" is never copy, except as plain English for the activity in the app's description and marketing, and as the Build your own form's umbrella title, **"Start a Competition"** (`COMPETITION_UMBRELLA`, Zach): it sits above both kinds before either is picked. `vocabulary.guard.test.ts` fails on a retired word or on "competition" as copy. It can't catch a both-kinds surface saying "cup", because "cup" is right on a head-to-head-only one. |
| Bracket structure | **main** / **lower** / **final** (`bracket_matches.bracket`) | `lower`, never "losers" — the column names a STRUCTURE, not the people in it. The grand final is `final`, NOT `main` round N+1: an entrant can reach it having lost, which no `main` match permits. `consolation` is single-elim only and can never co-occur with `lower`. |
| Survival in a bracket | **lives** = `2 - losses` (double elim) — alive at 2 or 1, eliminated at 0 | Name the QUANTITY, not the state: "one loss from out" is `lives === 1`, and "if I lose this, am I out?" is a per-SIDE question. A `match.isElimination` boolean is WRONG at the grand final, where one side has 2 lives and the other 1 — it is an elimination match for one side only, which is why the if-necessary final exists. Derive from lives per side; never store. UI says **must-win**, never "sudden death" (that means a playoff in golf, and this is a golf app). BRACKET-LOCAL — must not leak into `cupCompletion`/`competitionPlacement`, which correctly know nothing about brackets. |
| Taking a game out of its competition | **Play it as a side game** (UI, the go-live prompt; payload `leaveCompetition`, migration 218) | The ONE exception to ruling 26's single door (`games.create` is otherwise the only writer of `competition_id`), Zach's call on the #1668 look. **Its limits are the point, and all are enforced in `save_game_config`:** OUT only, never in (moving in still goes through `games.create` alone, where the cup-membership rules live); only before the game has any result (`game_started`); only a format a side game allows (`canBeSideGame`, pinned to the RPC's literal list by `sideGameFormats.guard.test.ts`); only an Owner or Organizer. It rides the page's one atomic Save with the go-live it was chosen at. Never "remove from cup" or "detach": the action is named for what the game becomes. Full record: build plan, ruling 26's EXCEPTION. |
| Moving a finished game's credit to another team | **re-credit** (`game_recredits`, `recredits.*`, UI "Re-credit" / "Re-credited by") | NEVER "correction": that already means reopening a finished game to edit scores (`corrections_open`, the In review badge), and both can show on the same board row. Owner-only, game by game, team-independent formats only (ruling 18, PR 8c). Named at every layer at once (DB table, code, copy) in migration 204, so no rename debt. |
| A slate game that awarded nobody | **Canceled** on screen, `cancelled` in the DB | ONE DB value (`pickem_slate_games.result = 'cancelled'`) and ONE display word: **Canceled** on the results-entry segment, that screen's settled status line, the head-to-head swing cell and its result chip. `push` still needs no such treatment: nothing cancelled, the game happened and nobody covered. **THIS IS THE THIRD ANSWER HERE, and the history is the useful part — each step was right on its own terms and each was overtaken from OUTSIDE the argument it was having.** (1) **Cancelled / Void** split by SUBJECT — `Cancelled` where the GAME was the subject, `Void` where the STAKE was. Correct while a runner pressing the button was the only producer of the value, since they were asserting the contest did not happen. (2) **Void / Voided**, when finalizing with contests outstanding became a SECOND producer: those games were probably PLAYED with nobody entering a result, so the game-subject fact stopped being knowable and only the stake-subject one survived — one surviving fact not needing two names. The `Void`/`Voided` pair that replaced it was a WIDTH split, not a meaning one (`Void` where 52px would not hold more). (3) **Cancelled**, everywhere — on a ground neither of the first two weighed: **who is reading it**. Both earlier rounds argued about what the label is ABOUT; this one is about the crew, who are not database users and to whom `Voided` reads as form-processing jargon. The small loss of precision (it hints the game did not happen, which is only sometimes true) costs less than a word half the readers must translate. The width constraint that forced the abbreviation is gone too — the results segment is full-width since the four outcomes stopped sharing a row. Display-string tier every time; no DB value has ever moved. **Deliberately reverses R3 #1132 and R4 #1133** (Zach's call, PR for the pick'em five-surface redesign). The standing lesson is not the word but the shape: a naming rule can be applied correctly and still be answering the wrong question, so record which question a rename was settling — `what is this about` twice, then `who reads it`. (4) **Canceled**, 2026-10-08 — SPELLING only, not a fourth answer to the meaning: Zach prefers US usage, so the display word lost its second l. Display-string tier; the DB value stays `cancelled`, so screen and column no longer match letter for letter, which is deliberate — a stored value is an identifier, not copy (as `co_admin` was while the screen said Organizer), and renaming an enum RLS and four writers read is the highest-risk tier for a cosmetic gain. **The screen word has ONE home, `SLATE_RESULT_WORD` in `src/lib/vocabulary.ts`**, so the one-letter split stays one split; `vocabulary.guard.test.ts` fails if any surface spells the word itself. Grep for both spellings. |
| Points going to a team or a player | **award** (UI "Points", "Not awarded", "This game awards no points."; code `finalizeAward`, `AWARD_WORD`) | NEVER **pay**, **payout** or **unpaid** — those are MONEY words, and this app has real money in it (expenses), so points borrowing them blurs the one place money is meant (Zach, 2026-10-19, the #1668 look). **Layers:** display-string everywhere a game's points were described (the finalize summary, the finish confirm, the refusals in `games.ts`/`teams.ts`/`splitSides.ts`/`headToHeadResult.ts`, the pick'em help); code-identifier for the #1639 finalize code only, which was born as `finalizePayout` and renamed before it merged. **Not renamed, deliberately:** older code that still says payout (about 70 mentions across 28 files on 2026-10-19, mostly comments, plus identifiers such as `pickem-board-payout`) — code-identifier tier, invisible to a reader, left for when those files are next touched rather than churned now; no DB value holds the word (no migration quotes one, checked 2026-10-19; `expenses.paid_by_user_id` is a money column). Expenses keep "Paid by": that IS money. **Skins follow the same rule** (Zach, 2026-10-19): a skin is **won** or **carried over**, and a pot left by a tie on the last hole is "Nobody won the last skins." (`SKINS_DEAD_POT`), never "went unpaid". The words have ONE home, `AWARD_WORD` in `src/lib/vocabulary.ts`, and `vocabulary.guard.test.ts` fails on a pay word in copy outside the money files — including a bare one-word literal (`one ? "pays" : "pay"`), which the copy scanner skips as identifier-shaped and which is how one hid from the first sweep. |

## The rebuild (Put Me Down For): what changes, and how to build from the drawings

**Scope.** This section governs code written for the rebuild: `main` once the frozen
`v1` branch is cut (D19). Until then `main` IS v1, and the rest of this file describes
it. Where a rule elsewhere in this file changes for the rebuild, that rule carries a
pointer here. The decisions are the D-numbers in `docs/design/REDESIGN_PLAN.md`: cite
the number in the PR that builds one. For v1 code, code is ground truth; for rebuild
code that does not exist yet, the D-number is the spec, and a PR that has to depart
from it stops and asks.

### Building a screen from the drawings

1. **Every surface is built from the parts in `docs/design/canvas/ds.py`**, the ones
   the brand kit's Style guide page renders. A part becomes ONE component, named for
   the part (`person_face` → `PersonFace`, `member_list` → `MemberList`), and every
   screen that shows that thing uses it. A screen that draws its own version of a part
   is drift even when it looks identical today. Lived 20 Dec, in the drawings
   themselves: three implementations of a picker face, two dashed add buttons and two
   placements of the pending badge, all passing for the same thing by eye. Each was
   found by measuring, none by looking (D40).
2. **A part not in `ds.py` is not defined.** Stop and ask Zach before inventing one,
   and do not stretch a near-miss part to cover a new case in place: a new case is a
   ruling first, then a part, then a screen.
3. **Type uses `docs/design/TYPOGRAPHY.md`'s roles, never a bare size** (D33). Archivo
   condensed at 800 for logo lettering, section labels, scores, times and day names;
   the system sans at 400 and 700 for everything people read or tap; Caveat Brush only
   in the logo. Nothing under 12px; text fields 16px.
4. **Colors come from `docs/design/BRAND_TOKENS.md`** (P0-23): one `@theme` block of
   tokens, written from `ds.py` and held equal to it by `docs/design/canvas/check_tokens.py`.
   Never hex in a component.
5. **A game's icon is its drawn glyph** (`docs/design/glyphs`, `ds.GAME_GLYPHS`),
   mapped by an exhaustive `Record` keyed by game type id with dice as the fallback.
   Never a stand-in lucide icon for a game; utility icons are the app's own lucide set
   (`ds.icon`).
6. **Words.** On-screen words still come from `src/lib/vocabulary.ts`; the rebuild's
   words are in the table below. People are named, never "You": the signed-in person
   sees their own name and avatar (`ds._me`). Copy follows "a confirmation says what is
   being confirmed": nothing explains what the system does.
7. **Drawings start from today's app.** A drawn screen names what it ports
   (`CrewTab.tsx`, `trips.changeDestination`); read both before building. Where they
   differ on purpose the D-number says so; where they differ and no D-number does, ask.
8. **Verification Cadence stands:** at first render, ask Zach to look, side by side with
   the drawing it was built from.
9. **A stored choice is a name from one library** (D42): a color, a crew mark, a game type,
   a role, a state. The database stores the name with a CHECK over the set; the library is
   one `const` array per set, so the type, the CHECK and every `Record` keyed by it come
   from one list; code looks up what to draw or say. Never a hex value or a label in a row.

### Nomenclature in the rebuild (amends the Glossary above)

| Concept | Rebuild word | Was in v1 | Decision |
|---------|--------------|-----------|----------|
| People who play together | **Crew** on screen | `circles` in code | D1 (the new schema's table names are the foundation spec's call) |
| Crew roles | **Admin**, **Member** | no crew roles; a drawn Helper role, retired | D12, D21 |
| Running one thing | **Organizer** at every level, scoped to a trip (whoever started it plus co-organizers), a competition or a game; no Owner word. Not a crew role: a job on one thing, so a member can plan a trip without being an admin | trip Owner and Organizer; game `delegate` | D21, confirmed 20 Dec (D41); `delegate` becomes organizer in the new schema |
| One play vs. many | **game** is one play; a **competition** is a container of games with an end result. A game on its own is never a competition, but a competition holding ONE game is legal: an edge case that must not break anything, so nothing checks for two or more | competition was code-only | D29 (4), D34 (3), D41 |
| The competition as copy | **"competition"** is a screen word: a collection of games with an end result in mind, series included | "competition" was never copy | D34 (3), reverses the 2026-10-12 ruling |
| Kinds of competition | **Cup** (Head to head, with teams; or Standings, teams optional) and **Game Series**. **Bracket** is a competition too, but off the build list for now (Later-26) | Cup / Tournament as type words | D25, D29 (6), D34 (4), D41 |
| A competition on a trip | the **same competition**, linked to a trip by one nullable id; nulling it detaches the competition and it shows like any other, with no other change. The link decides only the player pool (the trip's people rather than the crew), trip mode (the bar) and the trip's archive. No trip-specific competition code: competitions are reusable blocks, later composed into a season, postseason and championship cup (D25, Later-14). At most one per trip; 1st place wins the cup | a competition had to belong to a trip | D11, D25, D29 (6), D41; **Tournament** is retired |
| A game outside any competition's points | **Just for fun** on screen | "side game" on screen | D34 (2); code and database keep side game |
| A person's state | on the app; **pending** (an email, no account: "pending invite" until the invite is sent, then "invited Dec 17"); **placeholder** (a name only) | guest / ghost | D21, D40 |
| Picking people | **Player pool** (with **Manage**), **Add names** at game time and on a competition or trip, **+ Add someone** on the crew | + Someone else; the Add someone sheet everywhere | D40 |
| Ending a game early | **Cancel game**, **Cancel series**; never "abandon" | | D10 |
| The tab bar | Home · Crews · + · Events · You | Activity | D5 |
| Chat | **retired**; comments stay on ideas and plans | trip chat | D28 (3) |

### Rules elsewhere in this file that change

- **Rule #20 (broadcasts carry a signal, never data)** is relaxed on private channels
  (D26): on a private, members-only, listen-only channel the database may send the
  change itself, once, and every phone applies it with no follow-up request. A payload
  carries only what every listener may already read; the active enterer still wins
  (#15); catching up is one fetch of the current state on wake or reconnect; a slow
  backstop poll runs only while the screen is open. Public topics keep #20 as written.
- **Rule #29 (a game's competition is `game.competition_id`)** generalises (D41): a
  **trip owns its games**. Turning on competition mode gives the trip one competition; a
  trip game is in it when it points at it, and **Just for fun** when it doesn't. With no
  competition there is nothing to check, so "is there a competition" is derived, never a
  stored flag. **A new trip game counts by default:** Add a game's Counts for choice
  starts on the competition and the person can switch it to Just for fun. It never
  depends on where the game was started from (Zach: that makes the logic depend on
  keeping a UI path). Outside a trip a game belongs to its crew or its competition; a
  no-crew game belongs to neither (D3). A game's home is its trip or crew, never "the
  trip's cup". A trip's competition is an ordinary competition with its trip id set, so
  no code branches on the competition being a trip's beyond the player pool, trip mode
  and the archive. The trip-only
  hooks (`useTripId`, `useTripRole`) do not reach a crew page or a game outside a trip;
  the foundation spec names their crew-level counterparts.
- **Rule #22's chat specifics** go with chat (D28 (3)). Its general rules (ref-count a
  shared topic, one invalidator per query set, a dead subscription says so, omit an
  optional key) stand for every realtime surface. Its merge-blocking E2E spec,
  `e2e/chat-action.spec.ts`, was removed on 20 Dec (Zach: v1 has no active users).
- **Code Conventions' `--color-bt-*` and surface-hierarchy rules** are v1's; the
  rebuild's are `BRAND_TOKENS.md` and the bands, sheets and page grays in `ds.py`.
- **Code Conventions' `useTripRole(tripId)` guard** is v1's: the rebuild's roles are
  crew and organizer roles (D21), and the foundation spec names the guard.

## Commit Rules

- **READ `git status` BEFORE ANY COMMAND THAT OVERWRITES THE WORKING TREE.** Not
  after, not "the tree was probably clean" — before, every time. The commands
  that do this and give nothing back: `git checkout <ref> -- .`, `git checkout
  -- <path>`, `git restore`, `git reset --hard`, `git clean -fd`, `git stash`
  without `-u` on a tree holding untracked files.

  There is no undo. A commit can be recovered from the reflog and a stash can be
  re-applied; an uncommitted edit that a checkout wrote over is simply gone, and
  nothing in git knows it existed.

  Lived 2026-09-02: `git checkout origin/main -- .` was run on a branch holding
  seven commits of work, to set up a control run. **Every one of those files was
  overwritten.** The work survived only because it had all been committed
  minutes earlier — which was luck, not care. Had one edit been outstanding it
  would have been unrecoverable, and the command was issued without looking.

  This sits beside "`db push` reads the FILESYSTEM, not git" as a STANDING
  HAZARD rather than a lesson someone learned once. Both are cases where a
  command's blast radius is the working directory rather than the thing you were
  thinking about, and both cost nothing to check and everything to skip. Two
  seconds against a class of loss nothing recovers from.

  The safe form of a control run is a separate branch or a `git worktree`, never
  a checkout over the tree you are standing in.

- Commit after each individual task, not at the end of a phase
- Every commit needs a clear message describing what changed
- Create a PR after each phase is complete
- Never merge a PR with failing tests
- Verify a PR's base is `main` before merging unless intentionally stacking — a
  stacked PR merged into its base branch instead of `main` strands its content
  off `main` (the wrong-base incident that left PR 2's work unshipped)
- **Follow-up work goes on a FRESH branch — never onto the branch of a PR that
  is open for review or just merged.** Push a follow-up commit to a branch whose
  PR has already merged and it is stranded: the PR is closed, so GitHub fires no
  `synchronize` event, **no CI run is ever created**, and nothing about the PR
  page says so. It looks finished.

  **The tell, and it is the only one:** `get_check_runs` (or the PR's checks tab)
  returns green checks whose timestamps PREDATE your push. Green there means "the
  commit that merged passed", not "your commit passed" — so read the timestamp,
  not the colour. `list_workflow_runs` filtered to the branch is the direct check:
  if `total_count` doesn't include a run at your head SHA, CI never saw it.

  Happened three times in one session (2026-08-25), twice with the fix that
  mattered most, and each time it was found by accident rather than by anything
  reporting it. Recovery is: branch fresh from `origin/main`, cherry-pick the
  stranded commit, verify the tree matches (`git diff --stat <stranded> HEAD`
  must be empty), open a new PR.
- **Never re-run a workflow during a declared Actions incident — the re-run is
  what wedges it.** A re-run requested while GitHub Actions is degraded can
  leave the run in a state with no way out from either direction:

      rerun  -> 403 "This workflow is already running"
      cancel -> 409 "Cannot cancel a workflow re-run that has not yet queued"

  Simultaneously too-running to re-run and too-not-queued to cancel. Nothing on
  our side moves it; only a NEW run on the same ref clears it, via this
  workflow's own `concurrency: cancel-in-progress` (group `ci-${{ github.ref }}`),
  which supersedes the stuck one. So a push is the unblock, and re-running is
  the thing that made one necessary. Wait the incident out instead.

  **Distinguishing "CI never ran" from "CI ran and failed"** — they look alike on
  the PR page, and only the second is yours to fix. When Actions is the problem:
  job records may exist but sit `queued` with no logs, `get_check_run` returns
  empty `output`, and the PR's check-runs list shows only THIRD-PARTY checks.
  Vercel going green while no Actions check exists at all is the signature, not a
  contradiction — Vercel is a GitHub App and never touches Actions compute.
  Verify against `main`: the same workflow file green on the base commit means
  the definition is fine and the failure is not the branch's.

  Lived 2026-08-26 (PR #1081): incident opened 15:11, the PR's run was created
  15:21 and never got a runner, a 15:29 re-run wedged it, and it was still
  immovable three hours later with the incident long since mitigated.
- **"Unconfirmed" is a valid, preferred answer.** If you can't point to the code
  proving a claim, write "unconfirmed" and list it as an open question — in
  reports, PR descriptions, and commit messages alike.
- **No impact numbers without shown work.** State expected impact only with a
  measurement or derivation shown, else "unmeasured" — an inert predicted
  reduction is worse than no prediction: it gets recorded as verified.
- **Check findings against in-flight work before reporting.** Before finalizing
  a report or PR, check it against open branches/PRs and say so explicitly if a
  finding contradicts or undermines one.
- **A message that states a finding must be PRODUCED BY the thing that found
  it.** If the text says "none" and the search did not run, the message is a
  literal, not a result — and it is indistinguishable from a real one.

  Worked instance: `grep … src/ | head -5; echo "(none — app never calls
  storage)"` printed its conclusion for a grep that never executed, because the
  `&&` chain had already broken on a failed `git checkout` and the `;` ran the
  echo regardless. The app *does* call storage. Same family as `| head` masking
  a non-zero exit, and as a skipped test reporting green: **the reporting was
  separable from the check.**

  So: derive the summary from the output (`n=$(… | wc -l); echo "$n hits"`),
  never pre-write it. Applies to echo-the-conclusion shell, hardcoded summary
  strings in scripts, and any place a human-readable claim can be emitted
  without the work behind it having happened.

  The companion error, from the other direction: **absence of matches is
  absence of search.** The same grep passed `--include=*.ts` at a `.tsx` file.
  Before reading "no hits" as "does not exist", check that the filter could
  have seen it.

## Issue Tracking (GitHub issues + `TRACKER.md`)

Two layers, kept separate so the issue list stays short enough to actually read.
**GitHub issues = the small, hot, actively-worked set; `TRACKER.md` = slow-moving
strategy + the "someday" nominations** (e.g. the R1 format-architecture refactor,
the full dead-code list, glossary rename sites). Don't promote a tracker
nomination to an issue until it's about to be worked. Labels are two dimensions
only, answering two different questions — **what** it is (`bug`/`dead-code`/
`feature`/`refactor`/`chore`/`polish`) and **when** it ships (`pre-launch`/
`post-launch`, exactly one, rule 2a below). `bbmi-blocking` and its `BBMI 2026`
milestone are retired (Zach, 2026-10-15: the event is over); the label stays on
closed issues as history and is never applied. The standing discipline, followed
every session with no reminder:
**(1) Entry rule — actionable, not merely true:** an issue earns its place only
if there's a real version you'd pick up and do; a vague "could be better
someday" doesn't earn one. **(2) Capture-at-the-source:** when you
scope something out of the current task, file it as a labelled issue *in the same
session* — a report is ephemeral and the finding is lost when the session ends.
**(2a) Every issue gets its launch label when it is filed: exactly one of
`pre-launch` / `post-launch`, never neither and never both.** The test (Zach,
2026-10-15): anything that can **tell people something false, lose data, or open
a security gap** is `pre-launch`; everything else is `post-launch`. A case you
can't place with confidence goes to Zach rather than being guessed, and stays
unlabelled until he answers, so the drift check names it. The check is
`.github/workflows/launch-labels.yml` (daily, and on demand), running
`scripts/check-launch-labels.sh`: a red run lists every open issue without
exactly one launch label.
**(3) Close-on-merge:** every PR that resolves an issue says `Closes #NN`.
**(3a) NEVER WRITE AN ISSUE NUMBER YOU HAVE NOT READ BACK FROM THE TRACKER.**
Not from memory, and — the variant that actually happened — not from prediction.
A stray `Refs #1018` and `Refs #1209` were once written from recall and pointed
at closed issues. Later, a PR body was written naming `#1249` as "filed
separately" for an issue that did not exist yet, on the reasonable guess that it
would be the next number; **the PR itself then took 1249**, so the reference
pointed at the PR you were reading, and the real issue landed at 1250. Recalled
and predicted are the SAME failure — a number that was never read — and the
predicted one is worse, because a plausible number that resolves to a real
object looks correct forever. File first, read the number out of the result, then
write it. If a reference has to be written before the object exists, leave the
digits out and fill them in from the tracker.
**(4) Prune at the merge seam (the shrink valve):** when a feature/phase merges
and you return to `TRACKER.md` to pick the next item, *in that same moment* scan
open issues and close — as `wontfix` with a one-line reason — anything the merge
made obsolete; the backlog going DOWN during this pass is a success. Prune at the
seam, never on a calendar.

## Testing Rules

- Every new tRPC router gets a Vitest unit test before the task is considered done
- Every new database query gets tested against the test DB the suite uses
- **Critical-path E2E must stay green in CI (merge-blocking).** Three Playwright
  specs run merge-blocking — `e2e/critical-path.spec.ts` (auth → stroke game →
  scores → scorecard), `e2e/match-play.spec.ts`, `e2e/side-game.spec.ts` (a game
  with NO competition: create → set up → live → score → finalize → winner shown
  in Completed — PR 6's definition of done, added after side games read as
  stuck because every "tell the board" call was `if (competitionId)`) —
  guarding the assembled spine is reachable, the class of break
  unit tests miss. New screens get E2E coverage **when they touch the critical
  path**; broader per-screen coverage is added as specific regressions warrant
  — not up front. (The old "every screen gets an E2E test" rule was
  aspirational and unmet.) E2E auth is a `storageState` login as `test-owner`
  (`e2e/auth.setup.ts`); tests seed a unique trip and tear it down. The other
  13 `e2e/*.spec.ts` are a deferred, mock-based set no Playwright project runs
  yet (the count is of those deferred files, and the side-game spec is not one).
- Tests live next to what they test (`trips.test.ts` alongside `trips.ts`)
- No task is considered complete until its tests pass
- CI runs Vitest (full) + the three merge-blocking Playwright specs on every
  push via GitHub Actions
- **Local-stack test conventions (learned the hard way, ~6× this refactor).**
  CI and local dev both run the server-router suites against an EPHEMERAL LOCAL
  Supabase (`supabase start`, #636), not a shared remote project — see Migration
  Workflow below. Still worth following:
  - **Seed sequentially, never `Promise.all`.** `createTrip`/`addTripMember`/
    `createCompetition` can still race and flake; do them in order.
  - **Budget 60s, not 30s** for BOTH `testTimeout` AND `hookTimeout`
    (`vitest.config.mts`) — Docker/Postgres overhead on CI runners is real enough
    that vitest's 10s `hookTimeout` default flakes a `beforeAll` under load.
  - **A red integration test is real until proven otherwise.** The old shared-remote
    made load timeouts genuinely ambiguous; the ephemeral local stack removes most
    of that — treat a red CI run as a regression first, re-run in isolation
    (`vitest run <file>`) only to confirm before calling it noise.
  - **After any behaviour change, grep tests for assertions of the OLD behaviour
    before pushing** (e.g. relaxing a zod floor → a test asserting the old
    rejection) — proactively, not as a second red CI run.
- **ASSERT THE MECHANISM, NOT THE OUTCOME.** The outcome is reachable by paths the
  test was not written for, so an outcome assertion passes while the thing it exists
  to check goes unexercised. Three instances in one week (2026-08-18/19), three
  different mechanisms, one shape:
  - A DOM probe polled a board row for `/(—|PTS)/` to detect a point value. The
    em-dash in the row's own sub-title *"Ready — enable scoring"* satisfied it, so it
    reported the reported bug REPRODUCED against a string that structurally could not
    contain a points column. A false CONFIRMATION — worse than a false pass, because a
    bug report corroborates it. Fixed by matching `/d+s*PTS/`, which the prose cannot
    produce.
  - A migration probe checked a literal against a literal list (`IF 'lower' IN
    ('main','lower',...)`), which would have passed with the migration absent
    entirely. Fixed by INSERTING `lower` and `losers` in a rolled-back transaction and
    asserting one is admitted and the other refused — a constraint that rejects nothing
    is not a constraint.
  - A bracket test named COMEBACK dropped seed 1 in "main round 1" — but at every
    entrant count with byes the top seed RECEIVES one and has no round-1 match to lose.
    So at 5 of 8 counts it exercised an UNDEFEATED champion while asserting a comeback,
    and the suite read as covering a path it never took. The worst of the three: not a
    weak check but a MISLABELLED one. Caught only because the assertion was
    `losses.get(1) === 1` and not `champion === 1`, which would have passed.

  **How to apply:** ask *what would leave this green that shouldn't?* If the answer
  includes the bug you are guarding against — or the bug you are trying to CONFIRM —
  the assertion is decorative. Prefer the exact value over a weaker property, a pattern
  the surrounding content cannot produce over a substring, and a real write over a
  simulated one. And check the test's NAME against what it actually exercises: a test
  whose name claims a path it does not take is worse than no test, because it stops
  anyone looking again.

  **THE SUBSTRING COROLLARY, and it is the one that keeps recurring: a substring
  assertion is only valid if NO OTHER ELEMENT IN THE REGION could produce that
  string.** When you cannot guarantee that, anchor to a `data-testid` — a value the
  surrounding content structurally cannot emit.

  Fourth instance, 2026-09-02. A guard that score-entry scorecards keep their
  Out/In/Total asserted `toContain(">16<")` for the total — and PASSED against a
  mutant where the subtotal cell rendered nothing at all, because the fixture's
  units are par 4+3+5+4 and the PAR row prints 16 too. A substring match over a
  region containing a coincidentally identical number. Re-anchored to
  `data-testid="scorecard-total-p1"`, which only the participant's own cell emits;
  that version fails the mutant.

  Same shape as the em-dash above and as `viewBox` matching `"Bo"`. The tell is
  that the string being matched is SHORT and GENERIC — a bare number, two letters,
  a dash — and the region is a whole rendered component rather than one node. Both
  halves have to be true for it to bite, which is why it survives review: the
  assertion looks specific and the haystack looks small.

  **FIFTH INSTANCE, 2026-09-04, AND IT DEFEATS THE TELL ABOVE — the collision was
  with a NESTED COPY OF THE COMPONENT UNDER TEST.** A guard for the name ladder
  had to fail against a build that fixed the match card and left score entry
  alone. It asserted `toContain('data-name-step="2"')` on `MatchEntryView`'s
  markup — and passed against exactly that broken build, because
  **`MatchEntryView` renders a `MatchCard` inside itself**. The card supplied the
  attribute; the rows the test existed to check were untouched.

  Note what is NOT true here: `data-name-step="2"` is neither short nor generic.
  It is a bespoke attribute added for this test, and it still collided. **So the
  tell is not the string — it is the SCOPE.** A substring assertion is scoped to
  the DOCUMENT, not to the thing you are looking at, and any component that
  renders a smaller version of itself (a card inside its own entry view, a row
  inside its own table, a preview inside its own editor) will satisfy an
  assertion meant for the outer one.

  The fix was a row-specific anchor — `<span class="block truncate"
  data-name-step="2" style="font-size:14px` — which only the row emits. And the
  first repair did not work either: `toContain('data-name-step')` had already
  passed against a hardcoded `step: 1`, so this took three rounds.

  **Before writing a substring assertion, ask what ELSE in this document could
  emit it — including another instance of the component you are testing.**

  **All five were caught by a mutation check and none by reading.** That is the
  argument for the discipline in the next rule being non-negotiable rather than a
  nice-to-have: a decorative assertion is invisible in a green run and invisible in
  a diff, and breaking the code is the only thing that has ever surfaced one.

- **A MUTATION THAT DOESN'T FAIL THE TEST YOU EXPECT IS A CLAIM ABOUT THE MUTATION
  FIRST.** The rule above says break the thing and check the test screams. This is its
  inverse, and it is the one that misleads: when the test stays green, the obvious
  reading is "weak test" — and the other reading, that you broke the wrong thing, looks
  identical from where you are standing.

  Worked instance (pick'em Phase 6). To check "a 2× game doubles the swing" was real, the
  multiplier was zeroed in `upsideFor` — and the swing test passed. It read as a
  decorative assertion. It was not: the multiplier has TWO paths, and the swing comes
  through `pickPoints` while `upsideFor` only feeds the unplayed `+a / +b`. Mutating
  `pickPoints` fails it immediately, along with two others.

  Same family as "absence of matches is absence of search", one level up: the instrument
  was pointed somewhere the behaviour does not live, and reported confidently about a
  place it never touched.

  **How to apply:** before concluding a test is weak, prove the mutation reached the code
  under test — the cheapest version is checking that SOMETHING failed. A mutation that
  breaks nothing anywhere is dead code or a missed anchor, never a vindication. And when
  one value has two paths to the screen, mutate each: the test that covers the other one
  is not redundant, which is exactly what the green run appeared to be saying.

  Second worked instance (Phase 7), the same lesson from the other end. A clinch
  predicate was generalised from two teams to N. The mutant that checks only the
  RUNNER-UP — the obvious wrong build — passes every case in the file except the one
  where THIRD place has the bigger upside from further back. One case out of a dozen
  separates the two builds, and it is the case that looks redundant next to the others
  because they all pass either way. Write it anyway; it is the only thing there.

  And the campaign itself is code, so it can be the thing that is wrong: Phase 6's
  reported all three of its mutants green, including one that could not possibly be,
  because its parser matched the failure marker followed by whitespace and vitest puts
  an ANSI colour code there. An invisible character defeating the check that checks the
  checks. A mutation harness now self-checks against a known failure line before it will
  believe a green run.

- **BEFORE BELIEVING A GREEN RESULT, PROVE THE INSTRUMENT CAN PRODUCE A RED ONE.**
  That is the compressed form of the two rules above and of five other incidents in this
  file, and it is worth having as one sentence because the family keeps arriving through
  new doors. **Nine instances now. Eight were found by checking the checker and none by
  reading the check; the ninth was prevented by asking, before writing it, what would
  have to be true for the guard to fail — see the last entry below.**

  The shape is always the same: an assertion or a harness that is INCAPABLE of failing,
  reporting success indistinguishable from a real one. An em-dash regex satisfied by the
  row's own sub-title. A `LIKE` matching a comment. `IF 'lower' IN ('main','lower')` — a
  constraint that rejects nothing. `toContain(">16<")` matched by the PAR row.
  A `viewBox` matching `"Bo"`.

  Two more, both from one afternoon on #1255, and both instructive because the code under
  test was fine and the instrument was not:

  - **`toContain("disabled")` was true for ENABLED buttons.** Every button in
    `SettingsSaveBar` carries the Tailwind class `disabled:opacity-40`, so the substring
    is present whether or not the attribute is. The assertion was TRUE, ABOUT THE WRONG
    THING — the worst version, because nothing about a green run or a diff could show it.
    Anchor to the rendered attribute (`disabled=""`), not the word.
  - **The mutation harness reported five mutants green by grepping for a `Tests` line
    that ANSI colour codes had already broken.** This is the Phase 6 failure above,
    recurring in a fresh harness written by someone who had read the entry about it.
    That recurrence is the argument for the one-sentence version: the specific instance
    did not generalise, and a rule you have to re-derive per instrument is a rule that
    only fires for the instrument it was written about.

  **EIGHTH INSTANCE, AND THE FIRST CAUGHT BEFORE IT MISLED ANYONE.** Investigating the
  roster-add race, a harness swept 18 tap-timing combinations and reported **"dropped=[]"
  for every one** — a clean bill of health for a surface with a live bug on it. It was
  measuring ITSELF: the harness subscribed its observers and began tapping in the same
  tick, and `observer.subscribe()` does not invoke its listener on subscription, so the
  FIRST notification it ever saw arrived at invalidate time carrying stale data. The
  mount-time seed that the real component does during its first render never happened.

  What separates this from the seven above is only that the green was DISBELIEVED. It was
  disbelieved for one reason: a known-bad control had been written alongside it — the same
  harness with the 2026-07-11 trailing-edge guard removed — and the control went red at
  1.4-3.6s while the real build read clean. **Two arms, and only one of them credible, is
  what made the second one suspect.**

  Before it was fixed, the same harness also produced a confident WRONG ROOT CAUSE: a
  `cancelQueries` revert rolling the cache back past optimistic adds, complete with a
  plausible trace. Instrumenting the revert directly showed it never fired once. The
  artifact was upstream of the trace, so the trace was honest about a sequence the app
  never runs — the fixture-fidelity rule's failure mode, reached through a harness rather
  than a payload.

  **The generalisable part: write the control FIRST, and write it as a permanent arm of
  the file rather than a thing you ran once.** `rosterCacheSync.test.ts` carries its red
  proof as a standing characterization test, so the day the positive test stops being able
  to fail, something says so. A green run is evidence only in the presence of a red one.

  **How to apply, and it is cheap:** make the instrument fail ON PURPOSE once, before
  trusting it. Break the code and watch the test go red; feed the harness a run you KNOW
  fails and check it says so. Prefer a signal the tool cannot fake — an EXIT CODE over a
  parsed summary line, an attribute over a substring, an inserted row over a literal.
  A green result from an instrument never observed to go red is not evidence; it is an
  absence of evidence wearing evidence's clothes.

  **Source guards are tests too, and need the same red-proof.** A `not.toMatch` guard in
  `botPaths.test.ts` had lost its regex escapes in transit and was searching for
  `awaits+`, which no source file can contain. It could never fail, and it sat there
  looking like protection until the October middleware work (#1385) found it. That made
  four inert tests in one month. A `not.` assertion is the easiest kind to make inert,
  because matching nothing looks exactly like passing. Break the source once and watch
  the guard go red.

  **AND THE CHEAPER VERSION OF ALL OF THIS — ASK BEFORE YOU WRITE, NOT AFTER.**
  Every instance above was caught by breaking something and watching. That works and
  it is not the first line of defence, because one whole class can be ruled out at
  the moment of writing:

  > **Before writing a guard, ask what would have to be true for it to FAIL. If the
  > answer is "the build is already broken", it is not a guard.**

  **A runtime check that duplicates the type system is inert BY CONSTRUCTION.** It
  cannot fail on a tree that compiles, so it can only ever be green, and it looks
  exactly like protection — in the file, in the diff, and in CI.

  Worked instance (PR 1 of the composable-competitions plan). Three properties were
  added to `GameTypeDefinition`, and the plan called for "a completeness guard —
  every format declares every property". Writing it the obvious way would have
  produced a test asserting each format HAS the fields. But adding the fields had
  already made `tsc` refuse a format that omits one — it printed ten errors naming
  ten formats. **The presence check was decorative before it was written.**

  The guard was rewritten to check what the type system PERMITS and the model does
  not: an empty array (`resultKinds: []` type-checks and means "this format produces
  nothing" — and `[]` is truthy, so a consumer branching on it sails past), a
  duplicate entry (`["ranked","ranked"]` would satisfy a naive "declares both"
  check), and a format absent from the catalog. Three mutants then killed one test
  each.

  **Sixth inert instrument this month, and the second caught before it shipped — but
  the first caught before it was WRITTEN.** That is the distinction worth keeping:
  the other eight were found by checking the checker, which costs a mutation run and
  only works once the thing exists. This one cost a question. Ask it of every guard,
  and of every assertion whose subject the compiler, a schema, or a `NOT NULL`
  already owns: those are the places where a test can be true, about the right
  thing, and still incapable of failing.

- **A FIXTURE THAT DOES NOT SEND WHAT THE REAL CALLER SENDS MEASURES A PATH
  THAT DOES NOT EXIST — and it reports a confident, well-formed number while it
  does it.** This is not a wrong measurement. It is a CORRECT measurement of
  something the app never does, which is why nothing about the output looks
  off — and why the numbers it produces are so persuasive.

  Three instances in one week, one shape:

  - **The dirty flags.** `save_game_config` gates its clean-replace of
    `game_matches` / `play_groups` on `matchesStructureDirty` /
    `groupsStructureDirty`, which `COALESCE` to **true when the key is absent**.
    Hand-rolled probes sent neither, so every one of them took the destructive
    branch. That produced a measured escalation — "three instances, two tables,
    every format churns" — and an APPROVED MIGRATION to `save_game_config` for a
    problem that existed only in the fixture. Match play, rack and stroke send
    their flags and never churned.
  - **The baseline without the stored matches.** `pickemSaveStability`'s first
    version called `configToPickemDraft` without its fourth argument, so the
    baseline held no pairings and the flag read dirty on every save. It FAILED
    AGAINST CORRECT CODE, for the same reason as the bug it was written to pin.
  - **`playerIds` where the RPC reads `userIds`.** Nobody was ever grouped, so
    the column under investigation stayed null and the probe printed `[]` —
    one step from being written up as "unmeasurable" for the instance that
    decided the whole fix.

  **The internal control is the useful part.** In the same session, the probe
  that built its payload with the REAL builder (`pickemDraftToPayload`) reported
  the churn correctly; the two that hand-rolled a payload reported a churn that
  does not happen. Same session, same question, same database — the only
  variable was whether the fixture went through the code the app goes through.

  **How to apply:** build the payload with the app's own builder, and if there
  isn't one, say in the test why the hand-rolled shape is faithful. Treat a
  parameter that DEFAULTS WHEN ABSENT as the highest-risk omission there is —
  absence is silent, and the default is usually the expensive branch. Before
  believing a measurement that escalates the severity of a bug, check that the
  fixture sends every key the real caller sends; that is a cheaper question than
  the one it answers.

  Kin to "absence of matches is absence of search" and to "measure the thing,
  not the region around it", with the failure moved one step earlier: those are
  about looking in the wrong place, this is about the SUBJECT never having been
  put in front of the instrument. And it is the confident direction every time —
  a fixture omitting a key exercises MORE machinery, not less, so the finding
  comes out bigger than the truth.

  **THE OTHER SYMPTOM IS A RED TEST, AND IT COSTS MORE THAN A GREEN ONE.** The
  instances above all report success about a path that does not exist. The same
  unreachability can present as a FAILURE instead, and that is the expensive
  version: a red test naming the wrong cause sends somebody to fix code that is
  not broken, and they arrive confident because a test told them.

  Worked instance (the validation-payload sweep). `errorFormatter` was added to
  `initTRPC` so a zod rejection stops rendering its issue array. The natural test
  is to call the procedure and assert the friendly message — and it would have
  gone RED, because `createCaller` does not run `errorFormatter` at all: that
  hook is the HTTP response boundary, and a direct caller never crosses it.

  The honest reading of that red is "the harness cannot reach this layer". The
  tempting one is "the formatter is broken", which is a wiring bug that does not
  exist, in code that is correct. Measuring the harness FIRST — one throwaway
  probe printing whether the formatter ran — separated the two facts before
  either could be mistaken for the other.

  **How to apply:** before asserting that a layer did something, check that your
  harness runs that layer. "The code is wrong" and "the test cannot see the code"
  produce the same red, and only one of them is yours to fix. When the harness
  genuinely cannot reach it — an HTTP-boundary hook from a node suite — test what
  the decision RESTS on (here: the code and cause tRPC really produces, the
  predicate over them, and the client-side backstop) and say in the file what is
  and is not covered. A test file that states its own limit is worth more than
  one that implies coverage it does not have.

- **A FIX THAT HELPS IS EVIDENCE, NOT PROOF.** The cause is confirmed when the
  explanation accounts for EVERY failure, including the leftover ones. Lived
  2026-10-11 (#1590): waiting for hydration before each click cut the chat E2E
  failures from 9 of 12 to 1 of 12, and read as confirming a hydration race. It
  only helped because the wait happened to outlast the real cause — the trip
  page's shell being REMOUNTED when the trip loaded. Refusing to call the one
  remaining failure a flake is what found it; the remount fix alone took the
  specs to 12 of 12 with no wait at all. **How to apply:** when a fix improves
  the numbers and leaves a residual, the residual is the lead, not noise — ask
  whether your explanation predicts IT, and keep going if it does not.

- **ONLY A RULE ENFORCED IN THE DATABASE KEEPS FIXTURES HONEST.** Fixtures insert rows directly and never touch app code, so app-level guards cannot see them; three sightings of test data built in states the app forbids (#1402's forty impossible cups, #1428's live games with finished rows, twelve files migration 193's trigger refused) were caught only when a rule moved into the database.

- **BEFORE REMOVING A GUARD, ENUMERATE WHAT IT WAS MAKING UNREACHABLE.** Lifting one exposes everything behind it at once, and nothing lists what that is: the roster lock was silently holding up rulings 15–17, because every result writer re-credits through today's roster and only the lock kept a trade from reaching a re-finalize (PR 8a, migration 203).

- **A REFUSAL MUST NAME AN ACTION THE READER CAN TAKE.** The worst message is not a
  vague one — it is a specific instruction for something that is not there. The reader
  believes it, goes looking, finds nothing, and concludes the app is broken rather than
  that the message is misaimed. It costs more than silence would.

  Two instances, one feature, both in a refusal:
  - `set_pickem_result` told a points-cup runner *"set the matches first"*. A points
    competition has no matches and the surface that would create them correctly does
    not render, so the instruction named an action that could not be performed at all
    (migration 164, and `runBlockedReason` was the client half of the same lie).
  - `save_pickem_matches` refused with *"a match already has a result — clear it before
    re-pairing"* when what actually held the freeze was a resolved SLATE GAME. Every
    match the reader checked read 0-0 (migration 162).

  Both were **unfixable from the client**, which is the tell worth generalising: if
  following your own error message cannot clear the condition, the message is wrong even
  when the refusal is right. The refusal in 164 was not right either, but 162's was —
  and it still cost a session, because the message pointed at the wrong object.

  **How to apply:** when writing a refusal, ask *where does this send them, and is it
  there?* Name the object the condition is actually about, not the object the guard used
  to be about — a widened condition with an unchanged message is how these are made. And
  if the fix requires a surface the reader's role or format cannot reach, the refusal
  itself is the bug.

- **A FAILED READ IS NEVER DATA TO ANYTHING THAT WRITES.** With supabase-js a
  failed query returns `data: null` / `count: null` plus a separate `error`, so
  `data ?? []` and `count ?? 0` turn a PostgREST 502 into "no rows" and "zero" —
  and whatever acts on that answer turns a transient failure into a lasting
  state change. Painting a wrong board for one poll heals; releasing a claim,
  deleting a voted window or zeroing a finished game's results does not.
  Two sightings through the same door: #1411, where a failed results read made
  `reconcileClinchClaim` release a held claim (the next finalize announced the
  clinch twice), and the sweep after it (#1468–#1471), where a failed games read
  made the clinch check claim a clinch that never happened, and guards failed
  OPEN (`datePoll.unlock` deleting a window with votes). Failed reads cluster
  under peak load — the 2026-09-11 stall was 474 failed requests in a minute —
  which is exactly when games are finalized and rosters edited.

  **How to apply:** read every result through the `rowOrThrow` family
  (`src/server/lib/rowOrThrow.ts`): `rowOrThrow` (a row that must exist),
  `maybeRowOrThrow` (a row that may be absent), `rowsOrThrow` (a list that may
  be empty), `countOrThrow` (a count that may be zero). A failure throws a
  retryable 500 and never reaches the write. The surface that reported one of
  these is rarely the only one — sweep for what else WRITES on the strength of
  the same read. Test with a fake that fails exactly one read, beside a control
  proving the fake can express the write (the release is an RPC, not an
  `.update()` — a test watching the wrong door stays green against the bug).

  **Every read goes before the FIRST write, not just before the write that
  uses it.** #1470's first draft checked golf match play's roster read and
  still lost data: the function writes its side rows first, with
  `scope: "all"`, which deletes the team rows too, and only then read the
  rosters for the team write. A failed roster read left a finished game with no
  team rows. The fake-client test allowed "one write before the failure" and
  passed; the real database, on a re-finalize, did not. A write that replaces
  more than it names turns every later read into a destructive one, so read
  everything, then write.

- **WORK AFTER A COMMIT IS BEST-EFFORT, AND CAN NEVER TURN A COMMITTED SAVE
  INTO A REPORTED FAILURE.** Here is what happens when it does:
  1. The save commits.
  2. A follow-up step throws: a clinch reconcile, a push, a status flip.
  3. The procedure reports the save as FAILED.
  4. The device keeps a draft built on the version before its own save.
  5. Every later Save then conflicts with ITSELF.

  The result is a device that saved correctly, was told it didn't, and can't
  save again. Seen on #1529's preview (2026-09-30): one 500, then three 409s,
  all from the same device.

  A preview's missing service-role key (#634) is one way in:
  `createAdminClient()` throws `supabaseKey is required`. But ANY post-commit
  step that can throw does the same in production.

  **The #1424 sweep found it in four save paths:**
  - `saveConfig` and every reset, via `reconcileClinchClaim`;
  - `messages.send`, via `notifyChatMessage`: a committed message reported as
    failed invites a duplicate resend;
  - `news.create`, via `notifyNewsPost`;
  - `scores.upsertEntry`'s pending→active flip.

  **Three of the four sat under a comment claiming they were already
  protected:** "Never throws", "a push failure never fails the post", "logs
  rather than throws". Each was true of every line but the one that failed:
  building the client, one line above the `try`. A fourth comment said a
  re-resolve in a `catch` "is swallowed by `recordPushAttempt`". It could
  not be: it was an ARGUMENT, evaluated before that function is entered.

  **How to apply:**
  - Make the HELPER best-effort by construction. Build its client inside
    the `try`, and record the failure only if a client was built. A helper
    that is safe only because today's caller wraps it in `afterResponse` is
    lucky, not best-effort.
  - The recomputes are already in this shape: `onFailure: "log"`, #776 /
    #1470.
  - Test by making `createAdminClient` throw during the call. Assert BOTH
    that the call reports success AND that the committed row is really
    there. `postCommitBestEffort.test.ts` does this, with one mutant per site.
  - Distinguish a step that FOLLOWS the save from a procedure whose whole job
    is that step. `news.resend`'s push is its purpose, so failing there is
    honest.

- **A TEST THAT EXERCISES A DESTRUCTIVE WRITE MUST NOT SHARE STATE WITH THE
  NEXT ONE.** Each case establishes its own starting state — a `beforeEach`
  that restores it, or its own freshly built game — never the state an earlier
  case happened to leave.

  The fault this prevents is invisible exactly when it would matter. On correct
  code the destructive write is refused, nothing leaks, and every case passes
  whatever order it runs in. The leak only happens when a guard FAILS — which
  is the moment a failure most needs to point at its own cause. Lived in #1469:
  the fail-open mutant let the roster-lock case remove a player, which turned a
  later MOVE control into an ADD, so an unrelated control went red beside the
  six real failures. On a real regression that is a misdiagnosis waiting to
  happen, and only a mutant — the one thing that makes a guard fail on purpose
  — could surface it. `guardsFailClosed.test.ts` resets the roster before every
  case; `resultWritersFailClosed.test.ts` builds a fresh game per case.

- **EMPTY IS NOT UNKNOWN, AND JAVASCRIPT WILL NOT HELP YOU.** Five instances in one
  feature, each a different disguise on one mistake — a value that means "resolved to
  nothing" rendering identically to one that means "nothing yet":
  - a **push / cancelled** slate game scores 0 for everyone, so a board reading 0-0 was
    taken as cleared while two results still held a freeze;
  - a sheet belonging to **nobody's team** scored nowhere and rendered as absent, so
    fifteen rows where there were seventeen people read as "there are fifteen people";
  - `entered_by` **NULL-for-self** was rejected for this reason before it could happen —
    a NULL meaning "the owner did it" becomes indistinguishable from "written before this
    column existed", which is what NULL genuinely means for every existing row;
  - an **empty placement schedule** (`effectiveDistribution` returns `[]` for an
    unconfigured game) paid everyone "0 pts", because `[]` is truthy — a decided prize of
    nothing rather than a game nobody has configured;
  - a side with **no sheet at all** has zero upside, so the clinch predicate correctly
    reported the opponent's lead as beyond reach — and the card said **CLINCHED** with
    nine games still to play, which reads as a broken app rather than as an opponent who
    never picked.

  The fourth is the one to watch for, because it arrived through the LANGUAGE rather than
  through a display decision. `if (x)` admits `[]` and `{}`; `if (x.length)` and an
  explicit `!= null` are the difference between "there is a schedule" and "there is a
  schedule with something in it".

  **The fifth is a different half of the same mistake, and the more interesting one: the
  VALUE was right and the WORD was wrong.** Nothing computed incorrectly — the lead
  genuinely was beyond reach — but "clinched" means a contest won, and beating an empty
  sheet is not a contest. The two states differ in what a reader can DO: a clinch is
  decided, while this one is decided only because nobody entered, and a captain can
  undecide it by proxying before the lock. So the label has to carry the distinction that
  the number cannot, and the fix was a new state (`no-sheet`) ranked above clinch and
  below final — not a change to any maths. Watch for it wherever a derived predicate is
  named for the ordinary case and then reused for the degenerate one.

  **This entry said `no-picks` for months and the code has always said `no-sheet`**
  (`matchPill`, `src/components/games/pickem/PickemMatchCard.tsx`, whose label is
  "Nothing submitted"). One concept, two names, in the file whose own Glossary opens by
  saying that is how seams drift — and the code's name is the better one, which is why
  the doc moved rather than the identifier. `no-picks` invites the reading that this
  person's picks are missing from a sheet that exists; what is missing is the SHEET.
  Corrected 2026-09-06, after the drift was found while diagnosing a related bug and
  cost a search for a state that appeared not to exist.

  **How to apply:** whenever a value can be absent, ask what ELSE renders the same way,
  and whether those two states should lead the reader to the same action. If they should
  not, the display has to separate them — and the check has to distinguish empty from
  missing before the display can.

  **TENTH INSTANCE, AND THE FIRST WHERE THE DISTINCTION LIVED IN A STYLE
  PROPERTY RATHER THAN IN A VALUE.** Every case above is a value that resolved
  to nothing rendering as one not yet known. This one is not reachable from the
  data at all.

  The head-to-head's confidence chip had three states — a rank that BANKED, one
  still IN PLAY, one that MISSED. Banked took the accent. The other two were
  identical in every respect but `textDecoration`: missed was struck through, in
  play was not. Asked to drop the strike-through (it fights the digits at 11px),
  the obvious edit merges two states — a rank that lost and a rank still live
  become the same chip, and nothing about the values changed, because the values
  were never the same. `aPoints`, `result` and `hit` all still distinguish them
  perfectly. Only the screen stopped.

  **So the guard has to mutate the STYLE.** This is the part worth carrying,
  because every mechanism this project has built for this family is blind to it:
  the configHash coverage guard watches COLUMNS, the exhaustive `Record<K,V>`
  maps watch KEYS, and mutation testing as practised here changes VALUES and
  predicates. A distinction carried by `textDecoration`, `opacity`, a border or a
  background is invisible to all three — there is no column, no key, and no
  value to break. What caught it was deliberately mutating the style property
  itself (setting `opacity` back to 1) and finding that every other assertion in
  the block still passed.

  The fix, for the record, was a ladder with a different amount of ink at each
  step rather than one distinction doing two jobs: accent for banked, the
  ordinary dim for in play, a further fade with no fill for missed.

  **How to apply:** when two states differ only in how they are PAINTED, write
  the case that renders both and compares them, and mutate the paint to prove it
  fails. "It looks different" is not a property any of the value-level guards can
  hold, so it has to be asserted where it lives.

- **AN EXTRACTION MOVES THE CONTROL AND LEAVES THE MESSAGE BEHIND.** Twice in
  three PRs, and the cause is the same both times: an extraction is scoped by
  *what code sits here*, while a message's correct home is decided by *who needs
  to see it and where they can act* — a different question that the mechanical
  move never asks.

  - **`PickemMismatchNote`.** Moving the match BUILDER onto the shared
    `MatchSetup` left its warning on the read-only post-lock display, where it is
    too late to act on, and removed it from the surface where the runner
    actually pairs. Two surfaces disagreeing about the same person, and the one
    that kept the message was the wrong one to be right on.
  - **`PickemUnassignedNote`.** Extracting the team roll-up out of the board took
    the branch that rendered the note with it, so the shape that still needed it
    silently stopped saying anybody was unassigned. Caught before merge; the fix
    was a third file both shapes import, because the board cannot import a
    component out of the thing it renders.

  **How to apply:** before an extraction, list every NOTE, BANNER, WARNING and
  empty-state the old code rendered, and for each ask who it is for and what
  they can do about it. Then check that reader still gets it afterwards. A
  message whose new home cannot act on it has moved to the wrong place even
  though the code compiles and the component it moved into is correct.

- **A COMPOSITION BUG IS INVISIBLE TO TESTS WHEN BOTH HALVES ARE RIGHT.** The
  roll-up printed `TEAM TOTALS` and the board printed `STANDINGS` directly above
  it: two headings, nothing in the first. Every test passed, because each
  component's header is correct in isolation and no test renders the pair.

  Same shape as the locked page saying three things twice in R2 (two `MATCHES`
  eyebrows, two "7 of 16 in", a pairing grid duplicating the match cards), and
  as the runner reading the deadline twice within 100px. None of those is a
  broken component; each is a screen with one fact on it twice.

  **How to apply:** a per-component test cannot see a duplicate, so this class
  is only ever found by rendering the assembled screen — which is what the
  Verification Cadence rule below is for. When a component gains a header, a
  count or a status line, check what its PARENT already prints in that slot
  before adding one. And when a look finds one, the fix belongs to whichever
  half is the weaker statement, not to whichever was written last.

- **MEASURE THE THING, NOT THE REGION AROUND IT.** A grep counts matches in a
  RANGE; a decision needs the count for a COMPONENT. When the two are conflated
  the number comes out too big, and it comes out too big in whichever direction
  the conclusion was already heading.

  Worked instance (pick'em critique r1 §2). Asked whether golf's match builder
  could serve pick'em, the Phase 0 answer was "`MatchSetup` is 590 lines with 34
  references to four concepts pick'em lacks — handicap ×10, doubles ×8,
  live-add ×4, point overrides ×2", and that number carried the argument for
  keeping a duplicate.

  Every part of it was wrong. `MatchSetup` is **295 lines**: the range `awk`'d
  out ran past its closing brace and swept in `HandicapsSection` and two
  neighbours. So the handicap references — the largest group, and the most
  damning-sounding — were in a component that had ALREADY been extracted, and
  `MatchSetup` contains no handicap UI at all. Of the remaining three, one is an
  optional prop a caller simply omits and one is a field only ever initialised to
  null. The real cost was **one conditional**.

  Same shape as an earlier "five call sites ask this question", which was three.

  **The tell is that the measurement supports the conclusion you were already
  forming.** That is exactly when to re-derive it a different way — and the
  cheap different way here was brace-balance from the declaration, which takes
  one script and cannot include a neighbour.

  **How to apply:** bound a component by its BRACES, not by a line range you
  eyeballed; attribute each hit to the function containing it before counting it
  against that function; and when a number decides an architecture question,
  produce it twice by different means. A count that would change the decision if
  halved deserves more than one grep.

  **THE SAME MISTAKE HAS A SWEEP FORM, and it is the more dangerous one: the
  boundary you sweep at decides what you are able to find, and picking the
  wrong one looks exactly like a complete sweep.**

  Worked instance (the auth stall, three incidents). A production hang was
  traced to an unguarded `getUser()`, and the response was to sweep every call
  site — which found a third, in the invite page, and was written up as
  thorough. It was thorough at FILE granularity. `createTRPCContext` holds TWO
  calls to the same stalling dependency, and only one of them was guarded; the
  other sat eight lines above it, in the function that had just been edited.
  Production hung again the same day.

  **The sweep unit is the smallest thing that can independently fail. A file is
  not it.** Two calls in one function are two failure sites, and a sweep that
  lists files reports "all four call sites guarded" while one of them is not.

  The tell that it was wrong is worth having, because it is cheap: the second
  incident produced 300-second hangs and NOT ONE log line from the new guard.
  An absent signal from an instrument that should have fired is a positive
  result — it says the code never reached the guarded line, which locates the
  problem above it. Do not read a silent instrument as "nothing to report".

  **AND IT HAS AN OPPOSITE ERROR, which the rule above does not describe.** The
  auth stall swept too WIDE a unit — a file, when the unit was a function.
  Migration 166 swept too NARROW a one: relaxing a rule inside
  `_pickem_write_sheet`, I grepped the test file I was editing for assertions of
  the old behaviour and found none to change. CI found one immediately, in a
  second test file that reaches the same shared core through a different RPC.

  **The failure surface is the shared thing; the edit surface is what is in
  front of you.** Both misses are picking the second when the rule needs the
  first, and neither is "sweep more broadly" or "sweep more narrowly" — the unit
  is a property of what can break, not of what you happen to be typing in.

  So before a sweep, name the thing that would actually fail, then find every
  reader of it. For a behaviour change that is the FUNCTION or the RPC, not the
  file; for an unguarded call it is the CALL, not the file. The file is a
  convenient list, and it is the answer to neither.

  **FOUR INSTANCES NOW, and the shapes are worth listing because the cause is
  one thing wearing different clothes:**

  | The unit that could fail | What was swept instead |
  |---|---|
  | a FUNCTION holding two calls | the file |
  | an RPC reached by two test files | the file being edited |
  | a TAB holding two components | the component being edited |
  | a FUNCTION whose own RLS tests live elsewhere | the files being edited |

  The third arrived one turn after this entry was written: pick'em's Other picks
  tab renders one component before the lock and a different one after, r5 §3
  rebuilt the second, and the first went on saying the wording §3 had retired.
  Both halves were correct in isolation, which is why nothing caught it.

  The fourth is the sharpest, because the guard existed and was simply not run:
  migration 167 changed `pickem_sheet_status`, and its RLS tests — the only
  tests of the function being changed — were not in the sweep.

  **A NARROWER RUN SUBSTITUTED FOR A WIDER ONE IS NOT COVERAGE.** Under the
  fourth, a combined run including that file timed out and moved to the
  background; a narrower set was run instead and treated as the check. The
  timeout was not the problem — accepting the substitute was. Same family as the
  instrument note below, one level out: what ran was adjacent to what decides.

  **The same round produced the instrument version of it**, which is worth
  recording beside this because it is the cheapest to avoid: CI runs
  `eslint --max-warnings 0` and I was running `eslint src`, reading "0 errors, 1
  warning" as clean. The local check was strictly weaker than the gate it stood
  in for, and the warning it tolerated was a real dead prop. **Run the gate's
  own command, not your own version of it** — for lint, for tests, for
  typecheck.

  **AND A STAGING VERSION, which costs a reviewer rather than a run.** `git add
  -A` at the end of a long stretch of edits sweeps in whatever else is lying
  around. Twice a file has landed in a commit whose subject never mentions it —
  once a whole unrelated module, once a scratch change — and **the diff is what
  reviewers read**, so a file arriving under a heading that does not name it is
  invisible. It is not caught by any check, because nothing is wrong with the
  code.

  Stage by PATH when the working tree holds more than the change you are
  describing, and read `git status --short` before committing rather than after
  being surprised. If it has already happened and the branch is unpushed, take
  the file back out rather than adding-then-removing it in a later commit: the
  second version is honest history and a confusing diff, and the diff is the
  artefact with a reader.

## Seed Data Rules

- Mock/test data lives only in `supabase/seed.sql` — never in migration files
- Migration files are production-safe — schema, views, functions, triggers, RLS policies only
- `seed.sql` is never run automatically — manual development use only
- Pre-launch reset (done 2026-06-06): truncated all user/trip-scoped data tables.
  `TRUNCATE users CASCADE` alone is NOT enough — `trips` and its child rows have
  no FK to `users`, so they'd orphan; truncate the full data set and keep the
  reference tables (`catalog_ideas`/`golf_courses`/`game_type_templates`). The 6
  real auth-backed `public.users` rows (Zach ×2 + the 4 shared CI test users) are
  recreated after, matching their `auth.users` UUIDs, so the test suite keeps
  working. A pre-reset JSON snapshot lives in `/backups` (gitignored).

## Document Authority

| Question | Defer to |
|----------|---------|
| What's done vs. what's next? | `TRACKER.md` |
| What's deferred and why? | `DEFERRED.md` |
| Who can do what? | `PERMISSIONS.md` |
| How should it look? | `STYLE_GUIDE.md` (v1). For the rebuild, the next row |
| How does the redesign look (colors, buttons, chips, bands, sheets, tiles)? | The brand kit canvas, page **PMDF · Style guide**, rendered from `docs/design/canvas/ds.py`. A part not in `ds.py` is not defined: ask before drawing it |
| What are the redesign's color tokens, tiles and game glyph map? | `docs/design/BRAND_TOKENS.md`, checked against `ds.py` by `docs/design/canvas/check_tokens.py` |
| How is text set in the redesign (faces, roles, sizes, weights, case)? | `docs/design/TYPOGRAPHY.md`: any look D drawing or surface uses its roles, never a bare size |
| What shape is the data? | `supabase/migrations/` (migrations are authoritative) |
| How does Realtime work? | Hooks in `src/hooks/useRealtime*.ts` (code is authoritative) |
| How does pick'em work? | `PICKEM-SPEC.md` — RECONSTRUCTED FROM THE CODE, and it says so at the top. It lived outside the repo for weeks and was wrong about scoring defaults the whole time, which nobody could see because only one of the two was here. Keep it in step in the same PR that changes the code. |
| How are the domain + email configured (and how to migrate domains)? | `DOMAIN_AND_EMAIL.md` |
| What are the composable-competitions rulings, and what does each PR (0–9) build? | `docs/BUILD-PLAN-composable-competitions.md`: the ONE copy, revised in place in the PR that makes a ruling true or false. It lived outside the repo as two drifting copies until 2026-09-27. |
| What did Zach decide for the rebuild, and why? | `docs/design/REDESIGN_PLAN.md`, by D-number; the build rules are "The rebuild" section of this file |
| What patterns must CC follow? | This file (`CLAUDE.md`) |

If documents conflict with each other → stop and flag, do not silently resolve.
`CLAUDE.md` is not exempt from code-is-ground-truth — if this file contradicts
the code, the code wins and the contradiction gets flagged, not silently followed.

## Code Conventions

- All decisions about what to build next come from `TRACKER.md` (forward-strategy SoR)
- Supabase queries use the typed client from `src/lib/supabase.ts`
- Auth guards use the `useTripRole(tripId)` hook
- Error handling: tRPC procedures throw `TRPCError` with appropriate codes
- No hardcoded user IDs, roles, or trip IDs in application code
- Before making any styling change, read `STYLE_GUIDE.md`
- Never use hardcoded hex color values — use tokens from the `--color-bt-*` system (v1; the rebuild's tokens are `BRAND_TOKENS.md`)
- Never set background colors outside the surface hierarchy defined in `STYLE_GUIDE.md` Section 1

## Enforced Patterns

These patterns have been established through prior work. Follow them exactly — do not invent alternatives.

1. **Optimistic updates** — hand-rolled `utils.<query>.getData` → `setData`, with
   `invalidate()`/`refetch()` (re-pull server truth) as the "rollback" on error. NOT
   the `onMutate` + snapshot-restore idiom: `src/components/games/` has **zero**
   `onMutate` (grep confirms). A mutation reads the cached row, writes an optimistic
   patch via `setData`, and on failure re-fetches rather than restoring a snapshot.
   (The whole game-settings surface has since moved to draft-then-save — one atomic
   `save_game_config` per page, no per-row optimism at all — see #18.)
2. **TypeScript cache typing** — explicit generics on `queryClient.setQueryData`
3. **Migration naming** — `NNN_descriptive_name.sql` (sequential, no gaps). The `NNN`
   is COSMETIC: Supabase applies and orders migrations by the full `YYYYMMDDHHMMSS_`
   timestamp prefix, not the `NNN`. So two branches in flight can each grab the same
   `NNN` and both merge — main currently carries two `084`s (`084_games_realtime` +
   `084_save_game_config_structure_field_split`), applied fine because their timestamps
   differ. **Check `main` for the next free `NNN` before picking one** (it recurs the
   moment two branches are open). Do NOT rename an already-applied migration to
   de-dup — CI's `schema_migrations` history check compares filenames and fails on a
   rename. A dup `NNN` is a cosmetic wart, not a bug; leave applied ones alone.
4. **RLS INSERT RETURNING split** — separate INSERT and SELECT to avoid RLS race condition
5. **Middleware auth** — `requireAuth` before any `requireTripMember`/`requireTripRole`
6. **Test isolation** — 4 shared persistent users (`test-owner`, `test-planner`, `test-member`, `test-outsider`), unique trips per test. **The shared users are read-only for anything that belongs to the PERSON rather than a trip** — devices, notification preferences, profile fields on `users`, account linking/merging: files run in parallel, so changing those collides with every other file that reads them (newsNotify's `sent: 0` met another file's phones; #1520's merges into the shared outsider). Give such a test its own `ctx.createAccount(...)` or a fresh placeholder row. Trip-scoped state (roles, membership, nicknames) is isolated by the unique trip and is fine. The sweep of existing offenders is #1540.
7. **Persistence-agnostic game UI** — scorecard components in `src/components/games/`
   (`ScoreEntryView`, `MatchEntryView`, `MatchCard`, `RelHandicapControl`,
   `StrokeKeypad`, `StandardGrid`, `FinalStandings`) take all data via props and
   emit changes via callbacks (`onChange`/`onClear`/`onFinish`/`onCellTap`).
   **No tRPC / DB / auth inside.** The parent owns persistence — a trip wrapper
   backs them with tRPC; Quick Game (Slice A2) backs the *same* components with
   local storage. Unit count / labels / sections come from `scorecard_schema`
   props, never a literal (no hardcoded `18` / "hole"). Slice B layers the strip +
   stroke pips OVER this Slice A view rather than replacing it (shared
   `entryChrome.tsx` = nav/progress/CTA).
8. **Shared result computation** — the pure scoring/ranking lives in a
   **client-safe** module (`src/lib/strokePlay.ts` for stroke play,
   `src/lib/matchPlay.ts` for match play — no server/DB deps) so the live strip
   (client) and the persisted final record use the SAME function and can't
   diverge. The DB-write wrapper (`src/server/lib/{strokePlay,matchPlay}.ts`)
   imports the pure fn. Mirror this split for every new `result_strategy`, and
   branch `games.finish` on the template's `result_strategy` (data-driven, NOT a
   hardcoded format name) so new strategies slot in without touching `finish`.
   **`games.finish` is now the ONLY finalize — this line went from prescription to
   description.** A second finalize, `games.post`, existed for non-golf and was
   merged away: it ran the same select, the same `result_strategy` dispatch and the
   same lock write, its three engine arms were character-for-character duplicates
   of `finish`'s, and no client or test ever reached them. It existed to route
   AROUND the `null` (manual) arm — which was already a first-class member of the
   same closed strategy set, served by `post` and refused by `finish`. So the fork
   was never a design; it was this rule not being followed. `null` is now a served
   arm of the one dispatch (`placements` is its manual-only input), and the tell to
   watch for is a NEW procedure appearing whose reason for existing is "this format
   is different" — that is a hardcoded format name wearing a procedure's clothes.
   Two supporting facts worth keeping: the guards the two ran behind
   (`requireGameEdit` / `requireGameRunAction`) are the same function with a
   different error string, so the split had no permission basis either; and `post`'s
   own doc comment asserted a distinction ("NOT 'finalize': re-runnable") its code
   never made, which is how the two drifted into looking like different things.
   The competition board's LIVE projected-points pill extends this: the read-only
   `src/server/lib/liveProjection.ts` runs the SAME pure projection fns the game
   pages use (`rollupMatchPlay` / `computeRack("projected")`) server-side and
   folds the result into the `competitions.leaderboard` payload (rides its 30s
   poll, no new client fetch), so the board pill and the game-page projection row
   can't diverge. When a surface needs a live projection, reuse the pure fn — do
   NOT write a second rollup.
9. **Derived values recompute on every input — not just the obvious one.** A value
   derived from multiple inputs must re-derive when *any* of them changes;
   enumerate the full trigger set, not just the one that's easy to think of.
   Match-play hole results derive from `score_entries` +
   `game_participants.handicap_strokes` + roster (`side_a`/`side_b`), so
   `matches.setHandicap` and `matches.assignPlayer` retrigger the recompute
   (`computeMatchPlayResults` + client query invalidation) exactly as a score
   entry does. **Freeze boundary:** recompute in-progress matches only — pass
   `computeMatchPlayResults(..., { skipComplete: true })` so a `complete`/frozen
   result is never rewritten by a late edit (`finish` omits the flag → processes
   all). The tell to watch for: "X is derived from {A, B, C}" but the code only
   re-derives on a change to A.
10. **Bootstrap-seeded caches: invalidate `faceBootstrap`, not just the child
    query.** The competition Live face renders its leaderboard + setup guide from
    child caches (`competitions.leaderboard`, `teams.list`,
    `teamAssignments.list`, `games.listByTrip`, …) that `LiveFaceClient` **seeds
    from `competitions.faceBootstrap`** via `setData` on every mount. So any
    mutation that changes faceBootstrap-snapshotted data — team colors/names,
    assignments, game config, **finalize/lock/score-correction results**, go-live
    — MUST invalidate `competitions.faceBootstrap`, **not only** the specific
    child query. Invalidating just the child is silently undone: the face's
    `setData` re-seed writes the bootstrap's (possibly stale, router-cached)
    value back AND marks the query fresh, so no refetch fires and the surface
    reads stale until the 30s poll. Keep the child invalidate too (other
    surfaces read it directly), but `faceBootstrap` is the one that actually
    refreshes the face. The tell: "I invalidated `competitions.leaderboard` but
    the board is still stale until a hard refresh / the poll." (History: the
    team-color audit established this for setup-data mutations; the rack/1v1
    finalize + correction lag was the same class on the result path.)
11. **Glorious Finishing Holes weight is DERIVED, never snapshotted.** The "last N
    holes worth 2×" modifier (`games.modifiers.glorious_holes: { holes: N }`) is
    applied at COMPUTE time by `holeWeight`/`remainingSwing` (`src/lib/gloriousHoles.ts`),
    never stored on a hole result. **"Flip the flag mid-round and the tally just
    recomputes (nothing migrates)" was the claim here, and it was WRONG in the way
    that matters** — the WEIGHT is not snapshotted, but the RESULT is:
    `game_matches.status/result/margin` is stored, and `status = 'complete'` is
    itself derived using this weighting. So a match that closed out without
    glorious stayed `complete / a_win / 4&3` when turning glorious on should have
    reopened it, because `saveConfig` recomputes with `skipComplete: true` and the
    freeze skips exactly the row the change invalidates. Two fixes, both narrow:
    migration 178 refuses any glorious change that would revalue a hole ALREADY
    PLAYED (frozen entirely once holes inside the current window are played — not
    capped, since every direction revalues them), and `saveConfig` alone passes
    `skipComplete: false` for a glorious change. **The general lesson, which is why
    this is written at length: "derived, never snapshotted" was true of the value
    being reasoned about and false of the value that reached the screen.** A
    read-time derivation upstream does not make everything downstream of it
    derived. It weights the match tally (a won glorious
    hole is ±2) and, critically, close-out/dormie compare the lead to the WEIGHTED
    `remainingSwing`, NOT raw holes left (a 4-up lead with 3 glorious holes / swing 6
    is still live). Match SINGLES/DOUBLES only, **guarded on `game_type_id`** (via
    `isMatchPlayFormat`) — NOT the competition `scoring_model` (rack is `match_play`
    by scoring_model but is net-stroke entry, excluded). The ONE weighted `matchState`
    (`src/lib/matchPlay.ts`, `buildDecided` now emits `{hole, result}[]`) feeds the
    live client strip AND the server `computeMatchPlayResults`, so they can't diverge.
    The margin string keeps X = weighted lead, Y = raw holes-to-play (so "4&2" is a
    legal, correct glorious margin — do not "fix" it).
12. **Panel navigation idiom (game surfaces open as client-overlay panels, not
    routes).** Each format view (`MatchGameView`, `RackGameView`, `StrokeGameView`,
    `NonGolfGameView`) is a standalone component that reads its own `tripId` +
    `?game=<id>` from `useSearchParams`. The `/games/.../` route is a THIN WRAPPER
    rendering the same component. The leaderboard (`CompetitionFace`) opens a game
    as a panel over the persistent, warm board via History API `pushState`
    (`?game=`) — no server round-trip, no Next.js parallel routes (the app has
    none). The `opensAsPanel` predicate (`gameRoutes.ts`) is an explicit format
    ALLOWLIST, not `!!id`, so unknown types never silently panel. `CompletedRow`
    routes through the panel too. Warm-cache seed = instant paint; never
    spinner-gate a panel open. **Reuse this idiom for any new game surface — do not
    add a new routing construct and do not reach for parallel routes** (that
    recommendation was made once and was wrong; Phase 0 caught it).
13. **GameChrome context-aware app bar.** Game views publish chrome up to `TopNav`
    via the `GameChrome` context (a two-context store, so the publisher's effect
    can't loop): `{ title, onSettings?, onScorecard?, focusedEntry? }`, published
    via `usePublishGameChrome` gated on `useInGamePanel()`. Board mode =
    flag/wordmark left; chat + news + team-color avatar right. Game mode = back +
    single-line game title left (NO format subtitle — dropped as cruft);
    owner/delegate-only settings gear right; chat/news/avatar persist (chat is
    reachable inside games). The panel sits at `top-14 z-30`, BELOW the 56px bar.
    Header suppression is PROVIDER-AWARE: a game view keeps its own header on a
    standalone route (no `TopNav` there) and suppresses it only when a `GameChrome`
    provider is present. `focusedEntry` is published only on focused entry surfaces
    (stroke entry / match score / rack entry group). It names the CONDITION, not one
    effect — it hides the trip bottom nav at every width AND the top app bar on
    MOBILE (measured: 56px gained; the panel drops from `top-14` to `top-0` in the
    same breath, or hiding the bar would just expose 56px of background). Both
    consumers read the ONE flag; two booleans that must always agree is how they
    drift (#24). **Desktop keeps its bar at every depth** — ~~at `lg+` it carries the
    Trip/Cup tabs and the chat toggle, which `GameActionRow` does not duplicate.~~
    **CORRECTED (#938): the Trip/Cup tabs are NOT in the bar any more.** They moved
    out to `ViewTabsPill`, a floating pill at the bottom of the content area, and
    `TopNav`'s own comment now says the bar "means ONE thing at every width again
    (identity left, tools right)". The bar still stays at every depth, but the
    reason given here was spent — and it was actively misleading: it was cited to
    justify the desktop game header sitting where it did, on the grounds that the
    bar was already full. It wasn't. Check `TopNav.tsx` before reasoning from this
    line again; it is the third time in this file that a rule outlived its facts.
    Nothing is lost by hiding it on mobile: back · title · scorecard · settings live
    in `GameActionRow` INSIDE the panel (49px), not in the bar. **That row sits
    FLUSH under the app bar at EVERY width** (#938) — below `lg` the panel is
    `fixed top-14` and already was; at `lg+` it was 24px lower because the panel is
    a normal-flow child of the shell's `CONTENT_INSET` (`lg:p-6`), which left an
    empty band between the bar and the game title and made the header redraw on a
    viewport change. The row cancels that top inset itself (`lg:-mt-6`) — on the
    FIRST CHILD, not the panel box, whose bottom would otherwise clip against
    `lg:overflow-hidden`. Do NOT "fix" this by lifting the row to shell level: that
    was tried, and coupling a normal-flow row to a fixed panel moved the panel's top
    edge as it mounted and timed the stroke spine out on "element is not stable".
    The ACTIONS are already identical at both widths (verified by measurement, not
    by reading: `game-back game-title game-rules game-settings-gear` at 1440 and at
    390) — `GameChromeActions` has no breakpoint in it, by design (#883). The
    scoreboard keeps
    BOTH bars deliberately — chat matters mid-round precisely because it reaches the
    other groups. A scorecard Sheet covers the app bar when open (a modal owns the
    screen). **Follow this for any game-surface chrome.**
14. **Bottom-control anchoring.** Bottom CTAs (next-hole, Finish, primary in-game
    actions) anchor to the VIEWPORT bottom — the way rack-n-stack's slide-up keypad
    does — NEVER placed at the end of the CONTENT. Content-anchored CTAs fall below
    the fold on tall holes and small viewports (the Pixel 7 Pro failure). **Reuse
    rack's anchored pattern for any new in-game bottom control.**
15. **Score durability — the outbox.** `useScoreSaver` is the single per-hole write
    path (stroke / rack / match). Advance and finish gate on SAVE CONFIRMATION, not
    local completeness — only `saving`/`error` cells block (`unconfirmedOnHole` /
    `unconfirmedCount`). A durable localStorage outbox (keyed
    `bt.scoreOutbox.v1:<gameId>` by `scoreCellKey(participantId, unitLabel)` — the
    same id the server upsert uses) persists each unconfirmed score BEFORE the
    mutation settles, clears it on server confirm, and recovers survivors on mount.
    A failed save keeps the value and flags the cell `error` — NEVER roll back to
    blank. **The active enterer's in-flight cells (saving / error / in-outbox) WIN
    over any remote update — never clobber them** (this is the contract sync depends
    on). Non-golf is the deliberate exception: it posts placement RESULTS via
    `games.finish`'s manual arm (`placements`), not per-hole `score_entries`.
16. **Game-state sync — config-hash cross-device reconcile.** Cross-device
    convergence with zero schema changes and no Realtime. Scores poll ~20s
    (`useConfigSync`, `GAME_SYNC_INTERVAL_MS`, no background refetch). Config
    (groupings / modifiers / rules / settings) is covered by `games.configHash`: an
    FNV-1a hash over sorted-key canonical JSON of the config columns + participants
    + play_groups + matches, computed ON READ (`configHash.ts`, client-safe 8-hex).
    **Score-derived fields are excluded from the hash on purpose** so entering
    scores never churns it. The client reads the hash on the SAME tick as the score
    poll (same TICK, but its OWN request — `games.configHash` is routed through an
    un-batched link in `providers.tsx`, because a batch resolves at the speed of its
    slowest member and a slow hash was holding up UI reads that merely shared its
    tick: measured 0.5s → 21s on a settings paint. Cadence is unchanged — the link
    changes transport, not scheduling); the full config refetches ONLY on
    hash-mismatch. Convergence is SILENT (chat/text are for human comms, not sync).
    Score reconcile (`scoreReconcile.reconcileScores`) overlays server values EXCEPT
    unconfirmed local cells (`protectedKeys`) — active enterer wins, dovetailing
    with the outbox (#15). **Any new config field must be included in the
    `configHash` input, or mid-round changes to it won't propagate to other
    devices.** This is now MECHANICAL, not remembered — TWO guards enforce it:
    (a) the **behavioural** hash-invariant guard (`games.saveConfig.p2.test.ts`,
    table-driven) asserts, per field the RPC writes, that the hash MOVES on a real
    change and does NOT churn on an idempotent re-write — **add a field to
    `save_game_config` → add a row to that table**; (b) the **observational**
    coverage guard (`configHash.coverage.test.ts`) reads each hashed table's live
    columns via `select('*')` and asserts every one is in `HASH_COLS ∪ NOT_HASHED`,
    so a brand-new column can't be silently omitted from the hash. **The invariant,
    plainly:** *everything the RPC writes must be hashed; every LIST read the hash
    folds in needs a total order — a column UNIQUE within the `game_id` filter — or
    two rows can swap and the hash miss it; hash semantic content ONLY, never
    re-minted provenance (`created_at`, `granted_by`) or an `id` re-minted by a
    clean-replace on an unchanged set.* Landmine of record: the hash's own read once
    queried `.from("matches")` — a relation that doesn't exist (match rows live in
    `game_matches`) — and only `gameRes.error` was checked, so the error was
    SWALLOWED and `matches: []` folded into every hash for six weeks, silently
    disabling this cross-device sync AND letting `saveConfig`'s concurrency check pass
    while pairings were clobbered. Four fields went silent this way before the guards
    existed (`.from("matches")`, `game_delegates`, `point_value`/`handicap_strokes`,
    `play_groups.tee_time`) — three caught only because someone thought to ask.
17. **Modifiers commit on Save (draft slice), NOT on row-collapse.** RETIRED the
    old "persist only on Game-Modifiers-row COLLAPSE" rule — persist-on-collapse is
    gone from all four formats (P2). `games.modifiers` is now a slice of the composite
    draft (`modifiersDraft`), committed atomically by `save_game_config` with the rest
    of the page; there is no collapse-timing window to lose an edit in. (The old rule's
    own failure mode — an edit lost because the row was left open — is fixed by this,
    not just documented.) Still true: Glorious Finishing Holes is the one modifier safe
    to flip mid-scoring under the #501 freeze — it's derived-at-read-time, never
    snapshotted, so a late write just changes what the next compute returns (see the
    design note in `DEFERRED.md` under "Glorious Finishing Holes — known limitations").
18. **Game settings = draft-then-save (one atomic RPC per page).** All four formats
    (match / non-golf / rack / stroke) commit their WHOLE settings page through ONE
    `save_game_config` call — nothing self-persists per row. The shape, per view:
    format-specific `*ConfigDraft` variants over a shared `BaseConfigDraft`
    (`src/lib/configDraft.ts`); null-per-slice state assembled OVER a `serverConfigDraft`
    mirror into one `configDraft` memo; a frozen `{ draft, hash }` baseline (the dirty
    reference AND the optimistic-concurrency base — ONE `serverHash` value feeds both the
    outbox `base` and Save's `baseHash`, frozen on the `anyTouched` transition so the
    ~20s poll can't refresh it mid-edit); `dirty = anyTouched && !<variant>DraftsEqual(...)`;
    a composite `useDraftOutbox` for hard-teardown durability; gear-path confirm-on-leave
    (`useGameSettingsOverlay` + shared `DiscardChangesPrompt`). The destroys-tier changes
    are refused SERVER-side (`HAS_SCORES` for match matchups / rack groupings; `COURSE_LOCKED`
    for a course change on a scored game) — the client no longer freezes settings by
    `scoring_enabled` (the "lie sweep" removed that). **THE RULE this produced —
    every server→draft repoint requires a sweep of everything downstream of it.** When a
    surface stops reading server state and starts reading the draft, EVERY other reader of
    that value must move too, or it lies: six lies surfaced on the match page alone (the
    Save bar said "All changes saved" after Cancel; the Setup/Scoring copy said "the game
    is live" on a merely-staged flip; `settingsEditable` read the server while the toggle
    read the draft; `chromeTitle` showed two names for one game at once; `ScoringLockBanner`;
    and rules-of-the-day's banner promised editability the RPC then refused) — **and the
    fifth was created by the fix for the fourth.** Enumerate the full downstream reader set
    before repointing; don't discover them one regression at a time.
19. **`useRealtimeGame` is wired into all four game views (Match/Rack/Stroke/Non-golf).**
    It pushes config changes (the five tables `games.configHash` fingerprints — `games`,
    `game_matches`, `game_participants`, `play_groups`, `game_delegates`, all published in
    migration 084) live via a `game:{gameId}` channel, pure-invalidating the game's read
    queries on any event. The `configHash` poll (#16, `useConfigSync`/`useConfigDraft`,
    ~20s) stays wired in **all four views too, deliberately** — it is the reconnect/
    dead-zone backstop for a socket drop, a backgrounded tab, or a network handoff (not an
    edge case on a golf course). **Do not remove the poll as "redundant" with Realtime —
    the redundancy is the point.** (Source: `DATA_FRESHNESS_AUDIT.md` §8-F5.)
20. **Score/lifecycle changes reach the board by DB BROADCAST — and the payload is a
    SIGNAL, never data.** *(Rebuild: relaxed on private channels, D26; see "The rebuild".)* A trigger (migration 096, `broadcast_score_event`) fires on
    `score_entries` / `match_hole_outcomes` / `game_results` (I/U/D) and on `games`
    UPDATEs **guarded by a `WHEN` clause on the three columns that move the board**
    (`status`, `corrections_open`, `scoring_enabled` — without that guard every settings
    save would broadcast). It sends `{gameId, competitionId}` on topic
    `competition_events:{competitionId}`; `useRealtimeScoreEvents` subscribes and
    invalidates. This replaced the 30s `competitions.leaderboard` poll, which cost
    ~1,900 req/hour at BBMI scale to mostly learn nothing had happened.
    - **Broadcast, NOT `postgres_changes`.** Migration 084's exclusion of the score
      tables from the Realtime publication **still stands** — broadcast needs no
      publication and lets the DB decide what subscribers are told instead of shipping
      whole rows over WAL. Do not add score tables to the publication.
    - **Never put scores, names, or standings in the payload.** The topic is public
      (`private => false`), so the payload is what an *unauthenticated* listener gets;
      the client's tRPC refetch is what re-applies auth/RLS. The tempting optimization
      ("we already have the score in the event, why refetch?") breaks security **and**
      #15 simultaneously — applying a payload value would clobber the active enterer's
      in-flight cell. Invalidate-and-refetch is what preserves both; they fail together.
    - **Invalidate `faceBootstrap` AND `competitions.leaderboard`** (#10 — the child
      alone is silently undone by the face's re-seed), plus `scores.listByGame`, which
      routes the change through the view's existing `reconcileScores(..., protectedKeys)`
      effect. **Alternate trigger, same reconcile — never write a second overlay path.**
    - **Subscribe on VIEW, not on membership**, and share the channel: the registry in
      `useRealtimeScoreEvents` is **ref-counted** because under #12 the board stays
      mounted beneath an open game panel, so two surfaces watch one topic and a naive
      unmount would `removeChannel` out from under the one still on screen.
    - **The 5-minute `LEADERBOARD_QUERY` interval is a dead-socket backstop, not the
      freshness mechanism.** Same reasoning as #19: do not remove it, and do not tune it
      back down to make the board feel live — if the board feels stale the subscription
      is broken, and shortening the poll hides that. The ~20s `configHash` poll is
      untouched by this.
    - **A broadcast failure must never roll back a write.** Two independent layers:
      `realtime.send` already swallows its own errors (`RAISE WARNING`), and the trigger
      body has its own `WHEN OTHERS` handler. A game with no competition — since PR 6b
      a **side game**, the path the Games page exists for (ruling 1) — broadcasts the
      SAME signal on its TRIP's topic, `trip_events:{tripId}` (migration 196, #1498),
      which the board and the side-games board subscribe to with a `null` competition.
      **Corrected 2026-10-11:** this line said side games get "no live broadcast" until
      a trip-scoped topic exists. 196 had already added it; the line outlived its fact.
      **This line used to say "Standalone games (~40% of prod) … the COMMON case", and
      it was false twice when measured — 0 of 40 games, then 0 of 60 (2026-09-27): no
      game could be created without a competition through any screen.** It was the
      claim that seeded the build plan's wrong premise about side games, which is why
      the correction says so rather than silently changing a number.
    - **The topic string is a two-sided contract** between the SQL trigger and
      `scoreEventsTopic()`, and a mismatch fails SILENTLY — scores still save, the board
      still renders, live updates just stop. `broadcastScoreEvents.test.ts` imports the
      constants from the hook and subscribes with a real client to pin it end to end.
      (It caught exactly this during the build.) Note `competition:{tripId}` is a
      DIFFERENT, pre-existing topic owned by `useRealtimeCompetition` (competition ROW,
      keyed by trip) — keep the two prefixes distinct.

21. **Trip identity in a URL is the UUID. There is no second form.**
    `/trips/{uuid}` is the only shape the app produces — no slug, no `slug ?? id`
    fallback, no resolution step. Everything below the URL was already UUID-only
    (tRPC inputs, realtime channel names, React Query cache keys); now the URL
    layer is too, so there is nothing left to collapse. The param is still read in
    exactly ONE place — `TripIdProvider` (mounted by `/trips/[tripId]/layout.tsx`)
    — and every trip-scoped surface reads **`useTripId()`**. **Do NOT call
    `useParams().tripId` in trip-scoped code**: a source guard in
    `TripIdProvider.test.ts` fails the build if you do. A second guard asserts no
    call site builds a trip URL from anything but `.id`.

    **This REVERSES what this entry said before, and the reversal is the point.**
    The previous version described the URL as deliberately slug-OR-uuid and called
    that ambiguity "load-bearing." It was neither deliberate nor load-bearing: trip
    URLs originally used the UUID, slugs were added, then judged a poor
    implementation and removed — but the removal was incomplete, and the app drifted
    back onto the surviving machinery. #741 met that half-state while fixing a real
    bug (the Cup tab rendering "no competition yet" for any trip opened from a list,
    because `LiveFaceClient` handed a slug to a procedure matching
    `trip_members.trip_id` exactly) and wrote the observed behaviour down as
    architecture. **Recording an unfinished removal as an intended design is how it
    becomes permanent** — the next reader follows the doc and preserves it. The bug
    fix was right; the generalisation was not. Slugs are not wanted: the machinery,
    the generator (`src/lib/slug.ts`), and the resolver are gone, and `trips.slug`
    itself went in migration 097 (#743) — applied to production. The removal is
    complete; nothing in the stack writes or reads a second identifier form.

22. **A shared realtime topic is REF-COUNTED, and a shared query set has ONE
    invalidator.** *(Rebuild: chat is retired, the general rules stand; see "The rebuild".)* Both halves generalise #20's score-event rules to every
    subscription, because chat broke on both and neither was enforced by anything
    but a comment.
    - **Ref-count the topic.** More than one mounted component may watch the same
      topic, and *which* components has changed with every shell restructure. Two
      `supabase.channel(sameTopic)` objects means two joins for one stream, and the
      first unmount `removeChannel`s a topic the other still needs — silently. So a
      hook that subscribes owns a module-level `Map<topic, {channel, handlers, refs}>`
      and hands back a release fn that tears down only on the LAST release (and is
      inert if called twice — StrictMode/fast refresh run cleanups twice).
      `useRealtimeScoreEvents` and `useRealtimeChat` both do this; `acquire` is
      exported from each for tests, since the suite is `environment: "node"` and the
      ref-count is the part with real failure modes. **Do NOT instead pick a
      "canonical" subscriber and document that nobody else may subscribe.** That was
      chat's design for three restructures, and the comment asserting it
      ("the open panel deliberately does NOT also subscribe") was FALSE by the end —
      #756 remounted `ChatToolButton` on the trip page and created the second
      subscriber the comment said couldn't exist. A comment cannot enforce an
      invariant across a shell that keeps changing what is always-mounted;
      ref-counting makes duplicate subscribers correct instead of forbidden.
    - **A dead subscription must SAY SO.** Handle `CHANNEL_ERROR` / `TIMED_OUT` /
      `CLOSED`, don't only branch on `SUBSCRIBED`. A subscription that never
      establishes is indistinguishable from a working one with nothing to report,
      which is precisely why chat presented as "barely working" rather than "broken"
      and cost three sessions to find.
    - **One invalidator, not two lists that happen to match.** When a realtime
      handler and a mutation refresh the same data, the delta between their key lists
      IS the bug: chat's `messages.send.onSuccess` invalidated `messages.list` (a
      refetch that incidentally healed what realtime missed) while the realtime
      handler only patched the cache and invalidated the counts — so POSTING worked
      and RECEIVING didn't ("you don't see it until you post something"). Both paths
      now call `invalidateChatQueries` (`src/lib/chatQueryInvalidation.ts`) and
      nothing else. Mirror this for any new realtime surface: a new query gets added
      to the shared helper once, so there is no second list to forget.
    - **Omit an optional key, never pass it as `undefined`.** React Query matches
      query keys by PARTIAL DEEP EQUALITY, so a filter carrying `visibility: undefined`
      does **not** match a cached key whose visibility is `"crew"` — the invalidation
      silently hits nothing. Build the input without the key when you mean "all".

23. **A declared return type is not a runtime guarantee across a library
    boundary.** `tsc` checks that your code agrees with a library's *declaration*.
    It cannot check that the library agrees with itself, so a wrong declaration
    type-checks perfectly and fails only at runtime — and if the consuming code
    silently tolerates the wrong shape, it fails **invisibly**.
    Established by #730: `createServerSideHelpers().dehydrate()` is typed
    `DehydratedState` and actually returns a superjson envelope (`{ json, meta }`),
    so `<HydrationBoundary state={...}>` read `state.queries`, found `undefined`,
    iterated nothing and returned. **No error, no warning, clean `tsc`.** Every
    prefetch in the trip layout was decorative from the layout's creation until
    someone measured it — and it had been WORKED AROUND TWICE (`TripBootSeed`,
    then the #751 role-flash seed) by people who correctly observed the symptom
    and reasonably assumed the framework mechanism was simply unreliable.
    **The tell:** a value crosses a library boundary, the type says it arrived,
    and the consumer's behaviour says it didn't. When those two disagree, believe
    the behaviour and go read the library's compiled source — `node_modules`
    is readable, and in this case the answer was one line
    (`const after = resolvedOpts.serialize(before); return after;`).
    **The guard:** any cross-library data contract that can fail silently gets a
    runtime test, because a type annotation is not one (`hydrationTransport.test.ts`
    pins this one, including the inverse — that "completing" the config with
    `hydrate.deserializeData` would double-deserialize and break it). Related but
    distinct from #16's landmine, where a swallowed `error` hid a missing relation:
    same *invisibility*, different source — that was our code ignoring a signal,
    this was a library declaring something untrue.

24. **Golf's lock state has ONE home — `src/lib/gameLifecycle.ts`
    (`gameLockState` / `gameLifecycle`) + `GameLifecycleActions.tsx` — and a
    format skipping it is how the same bug gets found seven times.** Rack and
    stroke each grew a private `locked`/`correcting` pair; stroke's copy had
    silently lost the correction arm entirely (#769 — a finalized stroke game
    was a dead end with no reopen). Extracting the predicate (not just a shared
    *component* — the divergence was in the conditions, not the markup) and
    having every format call it turned seven separate incidents into one place
    to look:
    - the finalize gate itself (`canFinalize`/`canCorrect`/`canRelock`, #800)
    - `openCorrection` missing from stroke (#769, same PR)
    - closing the panel on finalize — absent in all three golf formats,
      `useExitToBoard` (#806)
    - the post-finalize invalidation set — three near-identical inline copies
    - reset scoring not clearing local state — `useScoreSaver.clearAll` (#807)
    - **tapping a grouping on a locked game opening the editable keypad instead
      of the read-only scorecard** — absent in stroke though rack/match had it;
      `gameLockState` split out specifically so a view can read lock state
      EARLY, before the finalize CTA's completeness input even exists (#809)
    - **match rendering its own copy of the CTA markup** at a different font
      size and spacing than `GameLifecycleActions`, agreeing with it only by
      coincidence of nobody having changed either side yet (found and closed
      in the same sitting #809 predicted it, rather than as an eighth incident)
    - **the correction ENTRY handler itself** — four near-identical
      `handleCorrect`s, of which match had already drifted to `gameQ.refetch()`
      where the other three used `utils.games.getById.invalidate()`. Now
      `useOpenCorrection`, which is also where the optimistic flip lives, so a
      format cannot be slow (or wrong) by having been forgotten. The eighth
      instance, arriving exactly as this entry predicted — from a PERFORMANCE
      investigation rather than a bug report, which is the new part: a shared
      predicate with four private callers costs four times to make faster.

    **The two shapes this takes, both real, both worth checking for:** logic
    can drift while the markup happens to still look the same (rack/stroke's
    finalize gate — same predicate, same visual result, different code); or
    the STATE can already be unified while the PRESENTATION of it is still a
    private copy (match's inline buttons — `canCorrect` was correctly derived
    from the shared `gameLockState` one level up, then re-flattened into a
    format-specific button before it reached the screen). A "the labels still
    match" check only catches the first shape. Before accepting a copy as
    harmless, check whether the INPUTS are shared and diverging, or the
    OUTPUT is shared and being re-rendered privately — they need different
    fixes and a status-quo check that only looks at rendered text will miss
    the second kind entirely.
    **The tell, going forward:** any new per-format behaviour that reads
    `status` / `corrections_open` directly, anywhere outside this module, is
    the eighth instance arriving.

25. **Scoring cannot be open on a game that has neither been announced nor
    started** — `NOT (scoring_enabled AND pairings_published_at IS NULL AND
    status = 'pending')`. Enforced by a CHECK since migration 135, so it binds
    the service-role client too. `status` is a SEPARATE lifecycle axis and moves
    on its own; the three columns are only loosely coupled.

    **This entry previously said something else, and it was wrong.** It read
    "A game's three go-live signals move TOGETHER, always… There is no
    legitimate state where one has moved and the others have not… Never write
    one without the other two", and claimed "today all three writes are correct
    and atomic". Read against the code, two writes have always moved `status`
    alone, both deliberately:

    - `games.finish` sets `status='complete'` + `scoring_enabled=true` and
      leaves `pairings_published_at` as it was — **18 of 23 prod games are in
      exactly that state**, so it is the common case, not an edge one
    - `scores.upsertEntry` flips `status` pending→active alone when the first
      score lands — the behaviour the glossary names ("Live (first score flips
      it)")

    A trigger enforcing the stated rule would have broken finalize and score
    entry. The rule was asserted from reading the two enableScoring paths (which
    genuinely do write all three) and generalised to the whole column set
    without checking the others.

    **The obvious replacement was ALSO wrong, and it took the test suite to say
    so.** `scoring_enabled ⇒ pairings_published_at IS NOT NULL` fits every write
    path and every existing row in prod and local. It was written as a CHECK,
    and it broke **47 tests**. The reason is a GUARD, not a write:
    `games.finish` has no live-ness check at all — it will finalize a game
    sitting in `pending` that was never taken live, setting `scoring_enabled =
    true` on the way past (deliberately, so a later correction edit passes the
    score-entry gate). So `complete + scoring + never published` is reachable,
    the seeds that produce it were reproducing a real shortcut, and prod showing
    zero such rows only meant nobody had taken it yet.

    **So enumerate the GUARDS, not only the writers.** Both attempts at this
    rule were derived from the set of statements that write these columns. What
    falsified the second one was a procedure that writes only one of them and
    guards on none — invisible to that enumeration.

    **The reads are still worth knowing**, and are why a desync is silent rather
    than loud: `matches.listByGame` keys its access gate on
    `status === "pending"` (`matches.ts:739`) while the `published` flag it
    returns keys on `pairings_published_at` (`matches.ts:732`), and
    `scoring_enabled` gates the score WRITE. Nobody gets an error in any
    mismatched combination — which is the reason to constrain what can be
    written rather than to trust callers.

    **What the constraint says, and why that and not more:** `pending` +
    never-published is a game that has not begun, and scoring being open on it
    is the state F11 probed — a participant can write `score_entries` (that
    policy gates on `scoring_enabled`, never on `status`) to a game nobody has
    been told about. Finish's shortcut is untouched because its result is
    `complete`: the game happened and is being recorded, and `scoring_enabled`
    there is bookkeeping for corrections rather than an open door.

    **The lesson worth more than the rule:** this entry was wrong for months
    with no test, and it was wrong in the confident direction — "always",
    "never", "there is no legitimate state". Three of its claims fell to a
    twenty-minute read of the callers. History: lived in `DEFERRED.md`, promoted
    here by the 2026-08-08 rules audit, probed by the 2026-08-20 RLS audit
    (F11), corrected and given a constraint by migration 135.

26. **A SELECT policy is also an UPDATE check, so widening one silently opens
    the matching write.** Postgres evaluates a table's `SELECT` policies against
    the **NEW row** on `UPDATE`: a row may not be moved out of your own
    visibility. Verified in isolation on a synthetic table, because the error it
    produces (`new row violates row-level security policy for table "X"`) reads
    like the UPDATE policy refused the write and sends you to the wrong policy.

    **What this currently holds up.** It is the only thing refusing the
    "pivot a row into another container via UPDATE" move across this schema —
    `trip_members.trip_id`, `games.trip_id`, `teams.competition_id`,
    `team_assignments.team_id`. None of them is stopped by a deliberate guard.

    `trip_members` is the one to know about. `trip_members_update` is
    `USING (user_id = auth.uid() OR is_trip_planner(trip_id))` with no
    `WITH CHECK`, and the role-guard trigger's STEP 1 returns early whenever
    `role` is unchanged — so nothing on the UPDATE path stops a member
    repointing their own row's `trip_id` at any trip in the database. That is
    #985 through a different verb, and it is refused **only** because
    `trip_members_select` is `is_trip_member(trip_id)`.

    Migration 128 left self-UPDATE alone on the reasoning that "members still
    write their own row (travel, status, nickname)". That is an argument about
    COLUMNS, and RLS is ROW-level. The conclusion was right; the reason given
    for it does not hold, and the next person to widen that SELECT policy will
    not find a second line of defence behind it.

    **The rule:** before widening any container-scoped SELECT policy, work out
    what the matching UPDATE policy would then admit. The two are coupled and
    the coupling appears nowhere in the policy text. And it gives NO protection
    at all where SELECT is `USING (true)` — `courses`, `golf_courses`,
    `game_type_templates`, `api_usage_daily` today (`users` was the fifth until
    migration 134).

27. **A score has TWO storage shapes, and a SIDE is not a person. Any predicate
    over `score_entries` + user ids is blind to whole categories of real game.**
    Both halves are properties of the schema, both fail by answering *no*, and
    `findContributionBlockers` had both at once (#1016). (That guard was retired
    in PR 8d-3, when the archive took over deciding what is history; the
    schema facts below did not change, and any new predicate meets them.)

    - **Two tables.** `entry_mode='outcome'` match play stores the score in
      `match_hole_outcomes` — read directly by `computeMatchPlayResults`, no
      gross, no handicap, no stroke index. Such a game has **ZERO
      `score_entries` rows** however many holes are decided. So "has anyone
      played this?" asked over `score_entries` alone answers no for an
      outcome-mode game *the entire time it is being played*. Not an edge case
      and not a 2v2 quirk: it is every outcome game, for its whole life, until
      `games.finish`. Compounding it, `matchOutcomes.upsertOutcome` deliberately
      runs no recompute (mirroring `scores.upsertEntry`), so the usual fallback
      signals are empty too — no `game_results`, no decided `game_matches`.
      Seventeen holes in, every column such a predicate reads is empty.
    - **Two id shapes.** A 1v1 side is a user; a 2v2 side is a minted
      `play_group`. The `game_matches.side_a/side_b` JSONB ref, the
      `game_results` row (`mkResult` keys by the side's own type) and the
      `score_entries` row (`participant_type='play_group'`) are **all keyed to
      the group**. Prod's one completed 2v2 game carries four result rows — two
      `play_group`, two `team`, and not one keyed to a person. Resolve through
      `game_participants.play_group_id` (what `setPairings`' `mkSide` writes),
      which forces the read into two rounds: a side id is not knowable until the
      participant rows come back.

    **The tell, and it is the whole reason this is written down:**
    `competitionLeaderboard` had already met the first half and already runs the
    second query, commented *"an outcome game never has `score_entries` rows, so
    it needs its OWN 'started' source"*. The guard was the same derivation
    WITHOUT that source — so the board could show a game underway while the guard
    held that nobody had played it. **One question, two answers, one of them
    wrong.** When you write a "has this been played / is this person in it"
    predicate, go read the one that already exists before deriving a second.

    **Unrelated but found in the same read, and the same failure direction:**
    that guard answered "which games have scores" by collecting distinct ids out
    of a **fetched row set**. PostgREST caps a response at 1000 rows and one
    scored 16-player round is 288 of them, so a few games into a real trip the
    reply truncates and game ids silently fall out of the answer — a guard that
    grows *more permissive* the more the trip is used. Existence questions take
    `head: true` counts, which return a count and no rows and cannot be capped.

28. **A `SECURITY DEFINER` helper is safe to expose only if its answer depends
    on WHO IS ASKING. "Consistent with the other 35" is not the test.**

    Every RLS helper in this schema is `SECURITY DEFINER`, in the exposed API
    schema, and `EXECUTE`-able by `authenticated` — because a policy expression
    is evaluated as the caller, so the caller must hold the grant. Supabase's
    security advisor flags all of them (35 under
    `authenticated_security_definer_function_executable`). That flag is
    therefore useless as a filter, and the obvious reading — *"mine is the same
    shape as `is_trip_member`, so it's fine"* — is the wrong question.

    **The right question: change the caller, keep the argument. Does the answer
    move?**

    - `is_trip_member(trip)`, `has_trip_role(trip, roles)`,
      `is_game_delegate(game)` answer **about the caller**. Pass someone else's
      container id and you learn a fact about *yourself*. Nothing leaks, however
      widely they are granted.
    - `pickem_picks_open(game)` / `pickem_picks_revealed(game)` (migration 146)
      answered **about a game**. Same answer for everyone, so `authenticated`
      became a read of container state that the container's own SELECT policy
      refused. First pair of that kind here — which makes the existing helpers a
      precedent for the *opposite* conclusion, not for leaving it open.

    Proven rather than argued, which is the part to copy. As a signed-in
    NON-member of the game's trip:

    ```
    pickem_picks_open(game)      -> true
    pickem_picks_revealed(game)  -> false
    SELECT … FROM pickem_games   -> []      ← same account, same row
    ```

    The last line is the finding: **the table policy already refused this
    person and the function in front of it did not** — a definer helper wider
    than the policy it serves, the RLS audit's recurring shape arriving through
    a new door. Migration 147 moved `is_trip_member` inside both bodies. No
    behaviour change through the policies (both call sites already AND with
    membership, so it is redundant there); it only narrows the direct-`rpc`
    path, which is the one that was wide.

    **Severity is not the point and should still be stated honestly.** What
    leaked was a lifecycle boolean about a game whose id the caller already
    held; `pickem_picks_select` was untouched and no sheet was reachable. Low.
    Fixed because a container-fact helper is a category that should not exist
    ungated, not because this instance was dangerous.

    **The tell:** a new definer helper whose parameter is a CONTAINER id
    (`game_id`, `trip_id`, `competition_id`) and whose body does not mention
    `auth.uid()` — directly or through another helper. That function answers for
    anyone who can name the container. Either gate it inside the body, or keep
    it out of the exposed schema.

29. **A game's competition is `game.competition_id`, never the trip's cup. And
    a game's HOME is the Games page, whatever it belongs to.** *(Rebuild: a game's home is its crew when it has one; see "The rebuild".)* Both became rules
    in PR 6b, when side games (`competition_id` NULL) arrived, and both break the
    same way: code written while every game had a cup and a game's cup and its
    trip's cup were one thing.

    - **Skipped because the game has no cup.** `if (competitionId)` in front of
      something about the GAME or the TRIP. The board refresh, the exit after
      finalize and the delete destination (`competitionId ? leaderboard : trip
      home`, which sent a side game to the Trip tab), the correction refresh,
      and match play's push all did this. Correct-to-skip is only what is
      genuinely about a cup: standings, clinch, team points, competition-organizer rights.
    - **Reading the trip's cup as the game's.** `competitions.getByTrip` answered
      "this game's competition" correctly only while every game was in the cup.
      A side match game on a trip that has one rendered the cup's standings
      header. A view may still use the trip lookup to FETCH its game's
      competition row, admitted only when `id === game.competition_id`.

    The mechanics: exits and deletes land on `gamesPageHref(tripId)`, which takes
    no competition; a push links to `gamePanelHref` whenever the format panels;
    every board refresh goes through `invalidateGameBoards`.
    `sideGamePaths.guard.test.ts` pins these for every side-capable view, and
    fails when a format gains `side_game` until its view is listed and checked.

30. **A relationship row is never enough on its own: the caller's CURRENT
    membership is part of every check that grants through one.** A delegation,
    a captaincy, an invite, a participation: each is a row that names a person
    and confers a right, and the row outlives the membership whenever the
    clean-up that should remove it does not run — a best-effort clear that
    failed, a removal path that never knew about the table, a row written
    before the clean-up existed. The right has to end with the membership,
    not with the clean-up.

    Two instances, both latent only because nobody had yet left a trip while
    holding one (Zach counts captaincy as the third of the class, 2026-10-08):
    - **`is_game_delegate`** answered from `game_delegates` alone, and several
      delegate write policies call nothing else, so a removed delegate kept
      write access. Fixed in migration 205.
    - **`is_team_captain`** answered from `team_assignments.is_captain` alone,
      and four captain RPCs admitted a caller on it. Fixed in migration 206.

    This is a different question from #28. #28 asks whether the answer depends
    on WHO is asking; both helpers above did, and still granted too much. Ask
    both: is it keyed to the caller, AND does it require the caller to still be
    on the trip?

    **How to apply:** a new helper or policy that grants through a relationship
    row joins to the container and calls `is_trip_member` in the same
    expression. Test it with two arms — the relationship row plus membership is
    admitted, and the same row with the membership removed by a path that
    leaves the row in place is refused. Removing membership through the
    archive would clear the row too and test nothing. The sweep of every
    existing helper and policy, with its results, is in the build plan's 8d
    section. One arm there holds only through #26's coupling (own votes are
    bounded by their SELECT policy), and `idea_votes` was read but not probed.

### Reuse targets (shared helpers — do not re-decide per site)

- **`teamTextColor`** (`src/lib/teamTextColor.ts`) — computed sRGB relative
  luminance picks dark/light text for any team-color background. ONE shared helper;
  do NOT hardcode a per-color choice and do NOT re-derive per site. Applied in
  `Avatar`, `MatchCard`, rack board.
- **Scorecard icon = lucide `Table2`** everywhere (leaderboard rows, entry pages,
  preview-scorecard buttons). Do not substitute another table/grid glyph.
- **Scorecard = a `Sheet` overlay** (`Sheet` primitive), not a full-page route —
  slides in over its caller (leaderboard / scoreboard / entry), dismisses back to
  the caller, and PRESERVES score state (the caller's `useScoreSaver` feeds both the
  base view and the sheet). Reuse the `Sheet` primitive for overlay surfaces; this
  is also the working reference for the someday unified `<Overlay>` primitive.
- **Game-type icon = `categoryIcon`/`CATEGORY_ICONS`** (`src/lib/gameCategoryIcon.ts`)
  — ONE shared category→icon map (golf/card/yard/bar/other), sourced from each
  game type's `category` field in `gameTypes.ts`. The add-game picker
  (`CompetitionGamesPanel.tsx`) and the leaderboard board (`GameRow.tsx`'s
  `formatIcon`) both resolve through it, so they can't drift. Key icons by
  CATEGORY, never by scoring format — a format-keyed map (swords for match play,
  layers for rack) reads as "combat/stack" on a board that's half non-golf.

## Guest → real-user conversion (auth)

Placeholders/invited crew are `users` rows with `is_guest = true`. When a real
account signs up, the DB does the conversion — there is no app-code path:

- `on_auth_user_created` (trigger on `auth.users`) → `handle_new_user()`.
- If a guest row matches the new email, `handle_new_user` nulls the guest's
  email, inserts the real `users` row, and calls
  `merge_guest_to_real_user(ghost_id, real_id)` to reassign **every** person
  reference, then delete the guest row. It then marks matching `invites`
  accepted. Don't maintain the table list here — it drifted once already
  (this doc still listed only the trip era long after the competition tables
  were added). **`\sf merge_guest_to_real_user` against the live DB is the
  source of truth**; as of migration 095 it spans the trip era, the
  competition/scoring era (incl. `game_delegates` and the `game_matches`
  side_a/side_b JSONB), and the authorship/audit columns.
- Signup is **not** the only caller. `ghostCrew.update`'s auto-link branch (an
  owner pasting an email onto an existing placeholder) merges too, via the
  `link_guest_to_account` wrapper — the core stays revoked from `authenticated`
  because it would otherwise be an account-takeover primitive. That branch used
  to repoint `trip_members` alone, which orphaned 123 competition rows in
  production (rosters read "Unknown"; scoring stayed gated on the ghost). If you
  add a third path that links a placeholder to an account, call the merge — do
  not hand-roll a subset of it.
- Brand-new emails (no matching guest) skip the merge entirely.
- Deleting a user is also DB-side: `on_auth_user_deleted` (trigger on
  `auth.users`) → `handle_user_delete()` deletes the matching `public.users`
  row (`id = OLD.id::text`); FKs into `public.users` cascade the rest. Added in
  migration 025 — without it, the Supabase dashboard "Delete user" left an
  orphaned `public.users` row and the email stayed blocked by `users_email_key`.

**Keep `merge_guest_to_real_user` in lockstep with the schema** — it runs inside
the signup trigger, so a reference to a dropped table/column makes the whole
signup fail (this exact bug was fixed in migration 023, and migration 024
dropped the `series.owner_id` reassignment in lockstep with `DROP TABLE series`).
When you drop a table or a `user_id`/`created_by` column, update this function in
the same migration.

**ADD a person-referencing table → add it to the merge, in the same migration.**
The drop rule above existed for years; the add rule didn't, which is exactly how
this drifted — the competition engine shipped whole eras of `user_id` columns
that the merge never learned about. This direction fails *silently*, which makes
it the more dangerous one: the merge ends by DELETEing the guest, so an
uncovered column is either **cascade-deleted** (`game_delegates`, `news_posts`,
`chat_reads`, … — data destroyed) or **null'd** (`schedule_items.created_by`,
`circles.created_by`, … — authorship lost). Nothing errors; you find out later.
Two specifics worth knowing:
- **A JSONB person reference needs `jsonb_set`, not `SET col = …`.**
  `game_matches.side_a/side_b` store `{type,id}` and were invisible to every
  `UPDATE … SET user_id` in the function.
- **Any table with a UNIQUE/PK containing `user_id` needs collision handling.**
  If the guest and the real account both hold that key, a plain UPDATE raises
  23505 *inside the signup trigger* and signup fails for that user. Migration
  095 deletes the guest's losing row first (the real account wins) for all nine
  such tables. Follow that pattern.

To check coverage, diff the function against the schema rather than trusting any
list: `SELECT table_name, column_name FROM information_schema.columns WHERE
column_name IN ('user_id','created_by','submitted_by','paid_by_user_id',
'entity_id','participant_id','granted_by','author_id','confirmed_by')` — plus a
scan of `jsonb` columns for embedded ids.

**ADD a table → state its grants, in the same migration.** From 2026-10-30
Supabase no longer grants `anon` / `authenticated` / `service_role` on a new
table in `public` — and that includes the fresh local database CI replays on
every run. A table with no stated grant is unreachable before RLS is even asked.
Migration 211 stated what production held for every relation up to then; from
there, every `CREATE TABLE` carries its own `GRANT … ON TABLE public.<t>`,
named per table (never `ALL TABLES IN SCHEMA`, which would widen a table meant
to be narrow — 204 and 205 give `authenticated` SELECT only). The usual shape
is `GRANT ALL ON TABLE public.<t> TO anon, authenticated, service_role;`, and
RLS decides the rows. `migrationGrants.guard.test.ts` fails a history whose
final tables include one with no grant; `publicViews.catalogue.test.ts` fails
any view that is not `security_invoker` (a `CREATE OR REPLACE VIEW` without
the option resets it to owner security) and any materialized view in `public`.

## Migration Workflow

Migrations are committed as files in `supabase/migrations/`. **CI does NOT apply them to any
remote DB** — each CI job runs `supabase start`, which boots a fresh LOCAL stack and applies
the ENTIRE migration history from scratch on every run (Step 0, #636 — the change that took
CI and local dev off the shared prod project). Two consequences follow:

- **Replay-from-zero is now an enforced gate.** A migration that isn't cleanly replayable on
  an empty DB fails CI immediately — this is what caught the `044` hardcoded-uuid delete
  (#636; it deleted rows by ids that only existed on the prod box, so a fresh replay missed
  them and a later migration collided on a UNIQUE key). Keep migrations additive and
  idempotent (`ADD COLUMN IF NOT EXISTS`, `CREATE OR REPLACE`, guarded inserts) **and
  reproducible from zero** — no DELETE/UPDATE keyed on environment-specific ids; key on
  stable columns.
- **Prod is applied manually, separately from merging.** Merging a PR does NOT push its
  migration to prod. Apply it to the prod project by hand with `supabase db push --linked`
  (records the version under the filename timestamp), as its own step around the deploy.
  There is now one alternative *route* to the same manual act — a `workflow_dispatch`-only
  Action (`.github/workflows/prod-migrations.yml`, documented in `ENVIRONMENT_AUDIT.md`
  §1.2a) for when there is no laptop to run the CLI from. It changes nothing about this
  rule: still manual, still separate from merging, still never on a merge or a schedule.
  **`--linked` from a laptop stays the default path; the button is the exception.**

- **PUSH ONLY FROM A BRANCH WHOSE MIGRATION IS ALREADY MERGED TO `main`.**
  `db push --linked` reads the FILESYSTEM, not git — it does not know what is
  committed, merged, or which branch you are on, and pushes whatever `.sql` sits in
  `supabase/migrations/`. So check `git status` and `git branch --show-current` first,
  every time. **This has now happened twice**, which makes it a pattern rather than an
  accident: an uncommitted 109 reached prod while the merged 108 did not (2026-08-09),
  and 124 was pushed from its still-open PR branch while `main` had only 122/123
  (2026-08-17).
  **Why prod-ahead-of-`main` is worse than untidy: it silently disarms CI.** Every CI
  job replays migrations *from `main`* (#636), so while prod is ahead, CI rebuilds a
  database WITHOUT the newer migration — during the 124 window that meant CI would have
  reconstructed the exact trip-delete regression the hotfix had just removed, and a green
  run would have meant nothing. The environment built to catch a problem reproduces it
  instead. If pushing a hotfix ahead of its merge is genuinely necessary, merge the PR
  immediately after and treat the gap as a window in which CI results are not
  trustworthy.

**Don't apply migrations via the Supabase MCP tool** (`apply_migration`, raw `execute_sql`
for DDL). It records the migration under the *apply timestamp*, which differs from the local
filename timestamp — so the next `supabase db push --linked` fails with "Remote migration
versions not found in local migrations directory." (If it happens: delete the
apply-timestamped row from `supabase_migrations.schema_migrations` — history table only; the
idempotent schema change stays — then re-push.)

**The flow:**

1. Write `supabase/migrations/YYYYMMDDHHMMSS_NNN_name.sql`. The `NNN` is cosmetic (ordering
   is by the timestamp prefix, not `NNN`); check `main` for the next free `NNN`, since two
   open branches can grab the same one.
2. It applies to your LOCAL stack automatically on the next `supabase start` / test run — no
   push needed to run or test it.
3. **Land a migration on `main` as its own PR, BEFORE the client code that depends on it, and
   `supabase db push --linked` it to prod before that code deploys.** The old shared-remote
   *deadlock* rationale is gone (CI no longer pushes to a shared DB, so a migration on one
   branch can't leave `main` "behind remote" for anyone else). But the ordering still matters
   for PROD: the schema must exist in prod before the deploy that reads it — 081 shipped ahead
   of its push once and produced the live "could not find function save_game_config in the
   schema cache." Migrations are additive/idempotent, which is what makes landing them early
   safe.
3b. **A REMOVAL inverts step 3 — same principle, opposite direction.** Step 3 is written for
   ADDITIVE schema, where the code needs the column to exist, so the migration goes first. A
   `DROP COLUMN` / `DROP FUNCTION` reverses the dependency: the code has to stop WRITING the
   thing before the thing can go, or the deploy boundary breaks in the other direction — drop
   `trips.slug` while `trips.create` still inserts it and every trip creation fails with
   "column does not exist" until the new code lands. So for a removal: **land and DEPLOY the
   code that stops using it FIRST, then the drop migration as its own follow-up PR.** Both
   halves of the rule are the same idea — the schema and the code must never be in a state
   where one references something the other hasn't provided — it just points the other way
   depending on whether you're adding or removing. (Established removing the trip-slug
   machinery: #742 shipped the no-slug code, then #743 dropped the column — the
   ordering this rule prescribes, carried out.)
4. **Never edit a migration after it's applied to prod — write a new one.** The one
   exception, set by the `044` fix (#636): a *body-only* change to make a historical migration
   replay cleanly on a fresh DB is safe — prod already recorded that version and won't re-run
   it, and a body edit (unlike a rename) doesn't break the filename-based history check. Use
   it ONLY to restore replayability, never to change what prod already has.
5. **A migration reversing an earlier decision cites what it reverses** —
   reference the earlier migration + its comment, and state why the reversal is
   correct now. The prior comment is evidence, not authority, but it deserves a reply.
6. **Never RAISE a refusal with `ERRCODE = 'serialization_failure'` (40001)** in a function
   PostgREST serves. PostgREST treats 40001 as transient and retries the call, so a
   deterministic refusal ("the results changed since your preview") replays until the gateway
   times out — migration 204's first run produced 504s at 60s instead of a refusal. Use
   `object_not_in_prerequisite_state` (55000) for "stale, review again".

## Index Creation

Plain `CREATE INDEX` is acceptable in migration files for tables that are
**small at the time of migration** (the lock is sub-millisecond). This is what
migration 023 did for `idx_messages_user_id`.

For **large live tables** (>100k rows, or high write volume during active use),
use `CREATE INDEX CONCURRENTLY` applied **out-of-band** via the Supabase CLI
(against the linked DB) or the dashboard SQL editor — **NOT in a migration
file**. Supabase wraps each migration in a transaction, and `CONCURRENTLY`
cannot run inside a transaction, so `supabase db push` errors on it.

> If you must keep the index in version control, put the `CONCURRENTLY`
> statement in a separate `.sql` note (or a comment in the migration) and apply
> it by hand — don't let `db push` execute it.

Anticipated tables that will need out-of-band `CONCURRENTLY` indexing once the
competition/gaming engine ships and they carry real volume (none exist yet — the
2026-06-06 reset left the DB near-empty, and the engine tables aren't built):
- `score_entries` (`game_id`, `user_id`)
- `game_results` (`game_id`, `entity_id`)
- `circle_bet_results` (`bet_id`)

Already indexed plainly and fine as-is: `messages` (`user_id`).

## Schema Cleanup Rule

Before any `DROP COLUMN` or `DROP FUNCTION` migration, grep current `main` for
every reference **and** verify against the live DB. **Audit-tool output is a
starting point, not a verdict** — it produces false positives that are dangerous
to act on. Three real examples from this codebase:

- `trips.comparison_mode` and `trips.itinerary_enabled` were flagged "dead" by
  the 2026-05-28 audit but are **load-bearing reads** — `comparison_mode` in
  `page.tsx` + `TripCard.tsx` (and written on trip create); `itinerary_enabled`
  in `HomeTab.tsx` → `ItineraryPanel`. Dropping either breaks the app.
- `merge_guest_to_real_user(text, text)` was flagged "broken / removable" but is
  the **live signup conversion path**, called by the `handle_new_user` signup
  trigger. Dropping it breaks every invited-user signup. (Nothing replaced it —
  it *is* the mechanism; it was fixed, not removed.)

Never drop a column or function without confirming **zero live reads in code**
AND that **nothing in the DB depends on it** (triggers, functions, views, FKs,
RLS policies, default expressions). When in doubt, comment it out / stop and
flag — don't drop.

## ID Type Convention

All primary keys and foreign keys use **`text`**, not `uuid`. This is app-wide —
`users.id`, `trips.id`, `circles.id` are all `text`. Any new FK column
referencing these tables **must be `text`**; a `uuid` FK → `text` PK errors at
migration time (type mismatch). This `text`-id choice is also why `public.users`
has no FK to `auth.users` (uuid) and why user-delete cleanup is a trigger, not a
cascade — see the auth section.

`circle_events` and `circle_courses` (migration 024) are intentionally **thin
anchor stubs** — `id, circle_id, name, created_at` only. Their full columns
(e.g. `thread_id`, `year`, `recap_text`, `video_url`) are deferred to the
competition/history build, when the real shapes are known. When those land,
`thread_id` and every other FK column must be `text` (e.g.
`thread_id text REFERENCES trips(id)`), per the rule above — never `uuid`.

**Course data is global, NOT circle-scoped** (revised in Slice C part 2). A
course's par, stroke index, and per-tee yards are global facts (Pebble Creek's
index is the same for everyone), so they live in a standalone global **`courses`**
table (migration 039) reached via **`CourseService`** (`src/lib/courseService.ts`)
— *not* `circle_courses`, and *not* the dead `golf_course_details` (archived only).
`circle_courses` stays the thin stub, now reserved for a later **Circle-Era join**
(`circle_id` → `course_id` into the global `courses`), never the course-data home.
Applying a course to a game **snapshots** its `par[]` + `handicap_index[]` into
`games.scorecard_schema.units.metadata` (the shape `strokeHoles` reads); the
snapshot freezes once scores exist, and `games.course_id` is kept as provenance.

## Copy — a confirmation says what is being confirmed, plus what the reader can act on

Nothing else. Anything the app handles for them stays out: what it keeps, what
happens to their games, how the mechanism works. **Apply it before every look:
write the sheet, then cut every line the reader wouldn't miss.**

It keeps recurring, which is why it is a rule. Zach's looks cut words more often
than they change anything else. The pick'em locked page said three things twice.
The first 8d-3 leave and remove sheets carried a reassurance sentence, a
"history stays" line, an "undecided games" line and a games list, and Zach cut
all four. What survived was the title ("Leave {trip}?", "Remove {name} from
{trip}?") and one line, shown only when they are in an expense: money is the one
thing a person still has to settle themselves.

**The tell:** a line that explains what the system does, rather than asking the
reader to decide or do something. A refusal has the same shape: the reason, and
where to go. See "A REFUSAL MUST NAME AN ACTION THE READER CAN TAKE".

## Verification Cadence — stop and ask Zach to look

**Stop and ask Zach to look the moment a surface first becomes reachable — not when the
phase completes.** Stop building *on that surface*, and say plainly that the look is
outstanding — in the PR body, the commit, the report, wherever the next person reads.
This is not a full halt. Pure modules, migrations, server wiring, and any other track
that doesn't sit on top of the surface keep moving; Zach isn't always at a keyboard, and
a rule that blocks hours of parallel work will be broken the first time it's inconvenient
— and a rule that's been broken once is dead. What must not happen: building a second
thing on top of an unlooked-at surface, or letting outstanding looks pile up silently
until they're one batched review at the end. It replaces the loop the bracket format ran
on (~35 PRs, #908–#947), where looks landed at phase boundaries and the gap between
building a surface and seeing it was measured in PRs.

**Reachable = you can navigate to it in the running app through normal UI and it renders
against real data.** Half-wired, unstyled, missing its empty state, and ugly all still
count as reachable — those are exactly the conditions worth looking at, because they're
still cheap to change. "It compiles," "the route resolves," "the query returns rows," and
"the unit test passes" are NOT reachable; none of them put pixels in front of a person.

**The ask is specific or it isn't an ask.** Give: the deployed URL or local path, the
state to be in (which trip / game / competition, and which role — owner vs. member
matters), what is deliberately not built yet, and one or two concrete questions. "Have a
look and let me know what you think" wastes the round trip. Zach will look at what he was
pointed at and answer what he was asked.

**Do NOT stop for work with no surface.** Pure modules, migrations, RPCs, type-level
refactors, and anything whose output is another commit rather than a screen do not trigger
this. Stopping constantly turns the rule into noise, and a rule that's noise stops being
followed.

**The trigger is first render, plus any time the surface's model changes.** Not once per
change to a surface — most changes don't need a second look — but a change to *what the
surface is* does. Two of the six bracket reversals were second looks: the header failed
twice, and the field builder needed re-looking after the model changed underneath it. The
field-picker rework wasn't a new surface, but it was a new answer to what that surface
was for, and the first look had been answered against the old one. Re-look when the
surface starts showing a different entity, a different unit of data, or a different set of
states. Do not re-look for styling, copy, a bug fix, or one more row in a list that
already renders rows.

**Why this is a rule and not another test.** From `BRACKET_RETROSPECTIVE.md` (PR #947),
found-by count across the bracket build: CI **0**, guards + compiler **6**, a person on a
device **~17**, reading **~6** — and most of that reading column is diagnosis of something
a person had already reported, not independent discovery. A person looking at a running
surface found roughly three times as much as every automated mechanism combined. CI found
nothing.

The mechanism behind that number: the format registry can ask *"does this format answer
every question I know about?"* It cannot ask *"is there a question I don't know about?"*
Every expensive finding in the bracket build was a question the previous four formats had
happened to share an answer to — invisible to the registry, invisible to the types, and
invisible to a test written from the same assumptions as the code. Only a person looking
at the thing asks the second question, and they ask it in about four seconds without
being told to. The issues filed off that retrospective (#943, #944, #945, #946) all
improve the automated column. None of them touch the column that actually found things.
This rule is that one.

**The cost asymmetry is the whole argument.** An early look costs one round trip and a
few minutes of Zach's attention. A late look costs everything built on top of the wrong
surface in between — and the later it lands, the more likely the answer is "that's fine,
ship it," not because it's right but because by then the shape has set and the cost of
changing it is visible while the cost of keeping it isn't.

## What "Done" Means for Any Task

1. Feature implemented
2. Tests written and passing
3. Committed with a clear message
4. No TypeScript errors (`npx tsc --noEmit` passes)
5. No console errors in the browser

Note that this list is the *end* checkpoint. The first-look checkpoint happens much
earlier — see **Verification Cadence** above. A task reaching "done" without Zach having
seen the surface when it first rendered means the rule was skipped, not that the rule
didn't apply.

## Local Dev Troubleshooting

**AN E2E FAILURE STARTS WITH `scripts/reproduce-ci-e2e.sh`, NOT WITH THE DEV
SERVER.** CI builds a FRESH database from the migrations every run and serves a
PRODUCTION build; local dev is `next dev` on a long-lived database. #1590's shell
remount failed every CI attempt and almost never locally — until a fresh scratch
stack + a prod build + `CI=1` reproduced it 9 times in 12. The script does exactly
that on its own project id and ports (the shared dev stack is never touched), reads
CI's CLI pin and container list from `ci.yml`, and takes Playwright args
(`--project=critical-path --retries=0 --repeat-each=4`); `test` re-runs on the same
build, `reset` gives a fresh database, `stop` tears it down. Stop the dev server
first and `rm -rf .next` after: the build replaces `.next` with the scratch URL
baked in. The `[retries]` line (`e2e/retryReporter.ts`) names every test that only
passed on retry — the first run of it found a real flake nobody had seen.

**Confirm the working directory and branch of a dev server before trusting the
browser** — verify it's up to date with `origin`. An observation from the wrong
tree is worse than no observation: it already cost one long debugging session.

**The general rule that entry is one case of: YOU DO NOT HAVE THIS MACHINE TO
YOURSELF.** Worktrees share a port space and a Supabase stack, and more than one
Claude Code session can be running at once. Before treating any local result as
evidence — a passing test, a failing test, a rendered page — confirm WHAT
produced it. Three channels have actually bitten:

- **Playwright's `webServer` is the same trap as the browser pane, and looks
  nothing like it.** `playwright.config.ts` pins `PORT = 3000` with
  `reuseExistingServer: !CI`, so locally it does not start a server — it ADOPTS
  whatever already answers on :3000. If another worktree (or the main repo) has
  `next dev` up, your specs run against THAT tree and your branch is never under
  test. Nothing warns you; the run looks normal and reports real-looking
  failures. **The tell is a failure SET that changes across identical runs**
  (observed: 2 → 4 → 5 failures on one unchanged commit, eventually including a
  spec unrelated to the change) — code cannot do that, a moving tree can. Check
  with `netstat -ano | grep :3000` and read the owning PID's command line; the
  path in it is the tree you are actually testing. Run against your own server
  with `E2E_PORT=<your port>`, which `reuseExistingServer` then adopts correctly.
  The earlier symptom is `preview_start` reporting "port 3000 was in use, so
  port N was assigned instead" — that message is the warning, not a detail.
- **The local Supabase stack is ONE stack per repo, shared by every worktree and
  every concurrent session.** Another session running `supabase start` / `db
  reset` restarts the containers under you mid-run. Symptoms are not obviously
  environmental: seeded rows vanish between two queries, `listUsers` returns 502,
  and auth throws `column users.banned_until does not exist` (the GoTrue
  container talking to a database that is still re-initialising). **The tell is a
  broad, drifting set of failures across DB-dependent suites while pure unit
  tests stay green.** Do not diagnose that as your regression, and do not "repair"
  the stack — a `supabase stop`/`start` wipes local data that another session may
  be mid-way through using. Confirm in isolation (`vitest run <file>`, which is
  what the local-stack conventions above already prescribe) and let CI adjudicate:
  CI boots its OWN ephemeral stack per job (#636) and is immune to all of this.
- **A background job you started can contend with the one you are watching.**
  Running the Vitest suite and Playwright against the same stack simultaneously
  manufactures exactly the flakiness you would then go debug.
- **AND YOU MAY NOT HAVE THE DATABASE YOU THINK YOU HAVE.** On 2026-08-21 a
  `vitest run` in a worktree seeded trips, guest users, games and score entries
  into **PRODUCTION** and deleted them again. `vitest.config.mts` and
  `global-setup.ts` both load `.env.local`, that file's
  `NEXT_PUBLIC_SUPABASE_URL` was the prod project, and #636 — which moved CI and
  local dev onto an ephemeral local stack on 2026-07-18 — never updated it.
  Nothing caught it for a month, because **`.env.local` is gitignored**: it
  drifts per machine and never appears in a diff or a review.
  **The tell is latency and nothing else.** The suite passes identically against
  either database. The same 8 tests took **35s against prod and 1.5s against
  local**; if an integration file feels slow in a way it did not used to,
  check what it is connected to before you optimise anything. (The secondary
  tell is an error that makes no sense locally — "Could not find the function
  … in the schema cache" for a migration you just applied, because you applied
  it to a database the run is not using.)
  **This is now guarded, not remembered** —
  `src/__tests__/helpers/assertLocalTestDatabase.ts`, called first thing in
  `global-setup.ts`, aborts any run pointed at a non-local host.
  `ALLOW_REMOTE_TEST_DB=1` is the per-command opt-in. Do not weaken it to a
  warning; the failure mode is "the run looked completely normal".
  **And the env is now SPLIT, so the guard is not load-bearing on its own:**
  `.env.test` (the local stack) is loaded AHEAD of `.env.local` (whatever you
  develop against — prod is the normal choice), by ONE shared loader
  (`src/__tests__/helpers/testEnv.ts`) that both `vitest.config.mts` and
  `global-setup.ts` call. A real env var beats both files, which is how CI's
  ephemeral stack wins. **The reason it is one loader:** the guard judges what
  the run RESOLVES, so a guard reading one file while the clients are built
  from another is a guard that cannot see what it guards — pinned by
  `testEnv.test.ts`, whose decisive case removes `.env.test` and asserts the
  resolution falls through to `.env.local`'s prod URL *and* that the guard
  throws on it. The earlier fix — repointing `.env.local` at local — is NOT the
  answer: it silently changes which data `next dev` shows, paying an unrelated
  cost to fix this one.
  **A `supabase migration up` does NOT reload PostgREST's schema cache**, so a
  brand-new function 404s from `.rpc()` even though it exists. Fix without
  resetting the shared stack (which would wipe another session's data):
  `docker exec supabase_db_buddytrip psql -U postgres -d postgres -c "NOTIFY pgrst, 'reload schema';"`
- **Repeated `supabase db reset` cycles can leave a suite reproducibly red
  locally while CI is green.** Observed 2026-08-17: after several resets while
  iterating on migrations 122–124, three bracket-pick cases in
  `src/server/lib/broadcastScoreEvents.test.ts` failed **consistently, including
  in isolation** — which is exactly the signature that normally means "real
  regression", not "flake". It was neither. **Run the control on `main` before
  believing it** (CLAUDE.md's standing advice, and what settled it here): the
  same three failed on `origin/main` with no local changes at all, and `main`'s
  CI was green. So the tell is not the failure's *consistency* but whether it
  reproduces on an unmodified tree. If it does, it is your environment; a
  `supabase stop` / `start` is the reset that clears it — but see the warning
  above about doing that while another session is mid-run.

**Why this is worth its own rule: the failure mode is believing a result, not
missing one.** Every case above returns a confident, well-formatted answer about
code that was never executed. Cost so far — one long debugging session (wrong
tree), plus four Playwright runs and two rounds of misdiagnosis (adopted server +
shared stack) in a single session, where the wrong conclusion "this change broke
the golf specs" was reported before anyone checked what had been under test.

**Stale `.next` / Turbopack cache replays phantom parse errors — `rm -rf .next` and
restart the dev server.** After a heavy edit session on a large component (e.g.
`MatchGameView.tsx`), the dev server can surface persistent syntax/parse errors whose
line numbers are OFF (usually off-by-one, or pointing at code you already changed) while
`npx tsc --noEmit` and `eslint` are both CLEAN. That mismatch — the compiler is happy but
the dev overlay isn't — is the tell that the Turbopack/`.next` cache is stale, NOT that
your code is broken. Fix: stop the dev server, `rm -rf .next`, start it again. This has
recurred every heavy-edit session; treat it as a known cache-staleness quirk, not a real
error to chase. (Trust `tsc`/`eslint` over the dev overlay when they disagree.)

**The INVERSE symptom, same cause: the DOM is missing something you just added.** The
entry above covers phantom errors for code you already changed; this is the other
direction — you add an element, prop, or attribute, reload, and the page renders the
OLD behaviour with no error anywhere. `tsc` and `eslint` are clean, the file on disk is
correct, and the running page simply predates your edit. **Suspect the bundle before
the logic**, and prove it in one step: add a throwaway `data-*` attribute and look for
it in the DOM. If it isn't there, nothing about your logic is being tested — stop the
dev server, `rm -rf .next`, restart. This has now cost two debugging detours in a single
session (both times the tell was available immediately), which is why it's written down:
the instinct is to re-read your own logic, and the logic is fine.

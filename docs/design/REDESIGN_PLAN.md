# Redesign — features, scale, journey audit and build plan

*Updated 2026-11-16: recalibrated around the rebuild (D19). Companion to the Workflow Wireframes
canvas (Prototype page = source of truth; Explorations page = archive). This is the "Circle Era"
in DEFERRED.md / COMPETITION_ENGINE.md. A Circle is a **Crew** everywhere: under "the database
speaks the code's language", the new schema calls it `crews` (the empty `circles` tables are not
carried).*

**Progress board:** [PMDF Rebuild Board](https://claude.ai/artifact/5ERP9VQXyezWxqkeW4yyKU), every item by phase and status, kept by Claude as work lands or turns up (items added after the plan are counted separately).

---

## 1. What the app does — features, ranked

Written the way a marketing page would list them, then ranked by how much each one matters
to people choosing and keeping the app (how often it's used × how much it sets us apart).

| Rank | Feature | The pitch | Why this rank |
|---|---|---|---|
| 1 | **Keep score of any game** | A fast score sheet for cards, board games, dice and golf. No account needed to start. | Used every week, by anyone, with no setup. It's how people find the app. |
| 2 | **Crews** | Your regular groups, with every game you've played together, the records and the rivalries, year after year. | Turns one-off scoring into history worth coming back to. It's the reason to sign up. |
| 3 | **Competitions** | Ryder Cup–style team cups, points cups, brackets: live standings, the clinch watch, the winner's circle. | The thing nobody else does well, and the most fun. Less frequent than #1. |
| 4 | **Golf** | Scorecards with courses and handicaps; match play, stroke play, scramble, rack-n-stack. | Deep and loved by golf groups; narrower audience. |
| 5 | **Trips** | Plan it together: where (ideas and votes), dates (a poll), lodging, the agenda, invites. | High value, but a few times a year. The app's origin. |
| 6 | **Series, rematches and rivalries** | Best-of series, Play again in one tap, head-to-head records. | Small features that make #1 and #2 sticky. |
| 7 | **News and plans in the open** | Organizers post updates; everyone suggests and votes on dinner spots. | Replaces chat; useful on trips. |
| 8 | **Money** | Split trip receipts, see who owes whom. | Expected on trips; not a reason to choose the app. |
| — | Later | Leagues (pick'em), judged events (tastings, cook-offs), the TV board, join with a code. | See FUTURE_PATTERNS.md. |

**What this means for the roadmap:** the build order follows #1 → #2 → #3. #4 and #5 already
work today and are carried over: their screens and the scoring engine move to the new app with
their tests, and only the data access under them is rewritten for the new schema (D19).

---

## 2. Scale: measured (SCALE_AUDIT.md, PR #1708, 2026-11-16)

The table that was here was written from docs and was partly wrong (boards no longer poll every 30 s;
the app reaches Postgres only through PostgREST, so there is no pooler to configure). The audit replaces
it; `SCALE_AUDIT.md` has the evidence, the load test (`scripts/load/`) and a 15-item fix list by phase.
Production: Supabase **Pro** (org `bbmi`). A bottleneck is a discussion with options, not a reflex to
buy capacity (Principles). For the findings below, the design fixes win on the numbers: even with the
spend cap off, one reset (6,140 messages) is over Pro's highest limit.

**What breaks, in order of cost:**
1. **A member's score read runs a permission function per score row and scans every game in the
   database** (the `FOR ALL` write policies apply to reads; a sub-plan reads all of `games`). An 11-game
   cup: 0.85 ms without RLS, 320–816 ms as a Member. A 408-game container (a long-lived crew): 16 s, past
   the app's 8 s abort. 92% of database time in the load test. D13 (crew games visible to the crew) makes
   it grow with a crew's whole history. Extends issue #1153 (measured at 558 rows).
2. **"Has this game started?" reads every score row** (`game_started` view): 78% of a cold board.
3. **One scoring reset sends 307 broadcasts** (one per row) and each is delivered per watcher: about 6,140
   messages in under a second for 20 watchers, against Pro's 500/s. Backstop polls recover the loss.
4. **Every watcher recomputes the standings on every score** (18.4 reads each).
5. **Home from today's queries:** about 230 reads per open for someone in 5 crews.

**What the foundation must do (fix list items 1–8, all Phase 1):** decide visibility **once per game,
never per score row**, from the member's own membership rows by index, never by scanning `games`; keep
read rules separate from write rules; one "can I see this game" answer for every game-scoped table;
store "started" on the game; **one broadcast per game per statement**, payload a signal, backstop polls
kept; store standings on write; build the per-user home-items index with a `user_events:{userId}` topic;
crew-aware membership helpers; the event queue for pushes and email; paged, state-filtered crew game lists.

**Later phases:** one broadcast topic per live game (Phase 2) with cheaper backstop polls and the load
test as the phase gate; Home reads the index and joins one topic (Phase 4); the board reads stored
standings (Phase 5); one broadcast topic per trip (Phase 6). The six remaining `postgres_changes`
subscriptions move to broadcast as their screens are rebuilt.

**Unknown:** the Pro spend-cap setting (500 vs 2,500 messages/s, 500 vs 10,000 connections), compute size
and PostgREST pool. None changes the fix list.

## 3. Games, competitions and trips — how people tell them apart

Three things you can start from **+**, each one sentence, in this order:

- **Game** — "Keep score of a game (or a best-of series)." The default, the biggest button.
- **Competition** — "Any mix of games, teams if you want them, standings, and an awards
  ceremony at the end." (D24.) Built from stages (D25): standings, head to head, a bracket, a
  series; seasons with playoffs come later as their own milestone.
- **Trip** — "Going somewhere together: dates, a place to stay, the plan." A trip can include
  a competition.

A competition **doesn't need a trip** (D11). In the new schema a competition belongs to a crew and may belong to a trip; a trip holds at most one competition (today's `competitions_one_per_trip`, Zach's ruling 2026-09-22, kept). Today's v1 can't do this (`competitions.trip_id` is NOT NULL since migration 033, and the board loads everything by trip), which is one of the reasons for the rebuild. The board's screens are carried over; what's new is its shell for a crew competition: the crew's band and ‹ back to the crew instead of the trip header (Prototype row 7). It shows on the crew page and on Home like anything else. Inside a trip, "Add a competition" creates the trip's one competition.

**The live card on Home** has one header and one featured thing:
- The **header goes to the event** (the trip, or the competition when there's no trip).
- The **featured thing goes to itself.** What's featured depends on the moment, in this
  order: your live match/game → the next agenda item if it's soon → the standings →
  today's plan. During a round that's your match (→ scoring); in the evening it's the
  standings (→ the competition); the morning of a travel day it's the next agenda item.
- A standalone competition uses the same card: header → the competition, featured → your
  live game or the standings.

---

## 4. Stress test — Home while you're on a trip, playing in a cup

Board: **Home · on a trip, cup live** (Prototype). The trip is one live card (cup bar,
**Open ›**) with your own match inside it (thru 8 · 1 UP, hole strip, **Score hole 9 ›**).
**Your move** mixes the trip's decisions ("Dinner tonight · pick one") with everything else
("Week 4 picks"); **Going on** keeps the Family series and the league rank visible.

---

## 5. Journey audit — holes found

Severity: **[Blocks]** a spec can't be written until it's settled · **[Decide]** needs
Zach's call · **[Draw]** design work, answer is clear · **[Proto]** prototype only.

### J1 · Keep score with a crew
- **a [Blocks → D7 agreed] Series for any game:** a **Single game ▾** chip next to Start on
  Who's playing (Single · Best of 3/5/7); Run it back at game over can also turn a game
  into a series.
- **b [Draw] High or low wins:** catalog games carry it; a blank sheet asks once.
- **c [Draw] The score sheet doesn't say which crew it's in:** crew color band + name in the
  header; tap to change before the first score.
- **d [Draw] Player-count limits:** Start greys out with the reason.
- **e [Draw] Leaving a game unfinished:** it stays Live on Home; the sheet's menu offers
  **Finish · Cancel game** ("Cancel", never "abandon"). A cancelled game isn't counted.
- **f [Draw] Game over → Done** returns to where you started.
- **g [Proto]** The sheet starts with fixed players.

### J2 · Start from a crew page
- **a [Blocks] No finished-game screen.** Every list (crew page, Your games, Home) opens a
  live, editable sheet. Needed: result + the sheet read-only + who can see it + Share +
  Correct + Delete.
- **b [Draw]** The crew page doesn't wear the crew's look.
- **c [Drawn 2026-11-08 → prototype row 9]** Add someone (people you've played with first;
  a name, or a link by text); a member suggests someone (an admin approves at the top of People; ~~or a Helper~~, Helper retired by D21);
  edit a signed-in member (name in this crew + role only); remove someone who's on a trip
  (remove from crew and trip, or only off the trip). Decided 2026-11-08: Helpers can add
  people and approve suggestions; only the admin removes people. **Revised by D21 (16 Nov): no Helper; admins add and remove, members suggest.** Anyone can leave a crew (the
  admin makes someone else admin first). An invite link joins directly and expires after 24 hours.
- **d [Drawn 2026-11-14 → row 7; decided → D16]** Leave, admins, archive, delete. Modelled on Microsoft Teams.
- **e [Decided → D2; retired by D21]** ~~The second role is **Helper**.~~ Crew roles are Admin and Member; organizer is per trip, competition and game.

### J3 · Pick up a series
- **a [Draw] Cancel a series** part-way; shown as unfinished, not counted.
- **b [Proto]** The sheet doesn't show the 112–87 from the Home preview.

### J4 · A game with scoring choices — works; shares J1-a/b.

### J5 · First time, nobody yet
- **a [Decided → D3]** Score without an account; "Sign up to save this game and play with
  others" appears at game over and when you try to make a crew or invite. The local game
  moves into the account on sign-up.
- **b [Draw]** A first-timer's near-empty Home.

### J6 · Fix a past game — J2-a again; **[Draw]** the You page needs profile, settings,
notifications, sign-out, delete account. Plus **Help · Contact us** (needed by D16: a deleted crew is restored on request within 30 days).

### J7 · Make a crew your own — J2-b; photo upload and crop **drawn 2026-11-16 (row 7) and moved to Later** (Zach: standard, not critical as long as launch has a good set of icons to pick from). Launch needs a fuller Picture set than five emoji. When built: reuses the lodging-photo upload (`AddPropertySheet`); new are the crop, resizing on the phone, and a crew-photos bucket whose write rule follows crew roles.

### J8 · Plan a trip, as the admin
- **a [Decided → D4; drawn 2026-11-08 → prototype row 10]** + → Trip asks which crew first
  (or + New crew): "Everyone on the trip joins this crew, so your games stay together after
  you're home." Who's coming starts from the crew's people; anyone new joins the crew too, and
  the invite says "You'll join the BBMI crew."
- **b [Decided → D15; drawn 2026-11-14 → row 9]** Trip mode: automatic by dates, the admin can start or end it early.

### J9 · On the trip, as the admin
- **a [Decided → D6]** Out of trip mode: the title bar says **‹ Home** (or ‹ wherever you came
  from) in place of the app name. No extra tab.
- **b [Drawn 2026-11-08 → row 10]** Add to the agenda: what, when, then It's set (where) or
  Pick one (everyone suggests and votes; the admin picks).
- **c [Spec in words, no drawing]** The golf live card on Home / crew page. Title line carries
  the course: "Golf · Kiva Dunes". Match play: the hole strip (W/L/H), "1 UP thru 8", "Score
  hole 9" (drawn on p-HomeTrip). Stroke play: "+3 thru 12 · 2nd of 4" and your last three holes
  as scores; same tap target to keep scoring.

### J10 · Invited to a trip, as a member
- **a [Blocks → D3]** Sign-up from an invite email, for someone new.
- **b [Decided → D4]** Joining a trip joins its crew.
- **c [Draw]** A member's view of a big crew.

### Cross-cutting
- **X1 [Decided → D5]** Activity is replaced by Events.
- **X2 [→ D9]** Desktop — a new design, not today's desktop. First comps drawn; awaiting review.
- **X3 [Decided → D18]** Which *Your move* items notify the phone.
- **X4 [Decided → D8]** Quick Game is retired once the no-account score sheet ships.
- **X5 [Blocks]** Moving today's data: BBMI's trips into one crew; trip members → crew
  members; ghost crew → name-only people.
- **X6 [Measured → section 2]** Scale audit done (PR #1708); its Phase 1 items go into `CREWS_FOUNDATION.md`.
- **X8 [Drawn 2026-11-16 → row 8]** Golf course library: You → Golf courses (played, nearby, + Add a course); search the library first, then the online lookup with today's count (`courses.apiUsage`); a course page (tees, rating and slope, par and index, rounds played there). Builder is today's `/courses/new` (`CourseEntryFlow`), opened from the library and returning to it. **Entry points:** the You row only once you've played a round or added a course; + → Golf has "Golf courses ›" under the formats; a course name is a link wherever it shows. **New in code:** editing a saved course (no update procedure or policy exists). **Decided (Zach, 16 Nov): anyone can edit a shared course.** Keep an edit history (who changed what, when) so a bad edit can be undone from the admin page; finished games are safe because a game snapshots its course once scores exist.
- **X9 [Scope approved 2026-11-16]** Admin page (desktop, app admins only; needs an app-admin flag, which doesn't exist; a flag on the user, set for Zach only for now): feature flags and a user lookup first (Phase 1–2, since the redesign ships behind a flag); then crews (restore a deleted crew, D16), courses (fix, merge duplicates), help and feedback inbox, and a health panel of counts and links out (Vercel errors, Supabase advisors, an uptime monitor, golf lookups used today, push failures).
- **X7 [Later]** Leagues, the TV board, judged events (FUTURE_PATTERNS.md).

---

## 6. Decisions log

| # | Decision | Status |
|---|---|---|
| D1 | UI name is **Crew** (code keeps `circles`) | ✓ Agreed |
| D2 | ~~Second role is **Helper**~~ Retired by D21 | ✓ Decided 2026-11-08, retired 2026-11-16 |
| D3 | Score a simple game with no account; sign up to save or to play with others | ✓ Agreed |
| D4 | Every trip belongs to a crew; inviting people to a trip puts them in one crew (existing or new); explain it simply | ✓ Agreed |
| D5 | Activity tab | ✓ Replaced by **Events** (competitions, trips, leagues across crews). Tab bar: Home · Crews · + · Events · You |
| D6 | Leave trip mode with **‹ Home** in the title bar | ✓ Agreed |
| D7 | Series chip on Who's playing + Run it back | ✓ Agreed **Revised by D29 (19 Nov): no series chip; a series is a competition, started from Run it back or Competition → Series.** |
| D8 | Retire Quick Game once the no-account sheet ships | ✓ Agreed (it's the same idea, done properly) |
| D9 | Desktop | ✓ Placement approved 2026-11-14 (left rail, two-column Home, crew page, focus-mode sheet, finished game, trip control room, Show on TV). **Caution for the specs:** the trip's Today page is the one genuinely new desktop surface (itinerary + cup board + live games merged); its spec starts from an inventory of the detail today's ItineraryView, CompetitionFace and live game cards carry, so none of it is lost. **Revised by D29 (29 Nov): no Today page; trip mode keeps today's two sides, Trip and Cup.** |
| D10 | "Cancel game" / "Cancel series", never "abandon" | ✓ Agreed |
| D11 | Competitions can stand alone in a crew; + offers Game · Competition · Trip | ✓ Agreed 2026-11-14 |
| D12 | Roles are **Member · Helper · Admin** (not Owner). ~~One admin per crew~~ **A crew can have several admins** (revised 2026-11-14, D16: Teams' answer to orphaned teams). Helpers add people and approve suggestions; only admins remove people, set roles, archive or delete the crew. UI words only: code can keep `owner_id` | ✓ Decided 2026-11-08, revised 2026-11-14 **Revised again by D21 (16 Nov): Helper retired; crew roles are Admin and Member.** |
| D13 | A game in a crew shows to the whole crew by default. **29 Dec (Zach):** a line says so: "Everyone in Mom, Dad & me can see this game." or "Only you can see this game.", on Who's playing before Start and from the crew's dot on a game (P3-13; this said there was no line). The same goes for every event in a crew. **16 Dec (Zach):** the "Hide from the rest of the crew" switch is off the finished game; keeping a game to its players is Later-27, needing better words and a better place to ask. No Share button on games | ✓ Decided 2026-11-11, revised 2026-12-16 and 2026-12-29 |
| D14 | **Open crews** (a crew of people you don't all know, e.g. a 200-person pool) are Later. Phase 1's data model leaves room for them (see Phase 1 guardrails). Crews today are "people we know" | ✓ Agreed 2026-11-14 |
| D15 | **Trip mode** = the trip's `now` status, which already exists (`trip_status()` / `getEffectiveStatus`, migration 020): on for everyone from 3 days before the start date, off 3 days after the end. While on, opening the app lands every trip member on the trip (incl. right after sign-up from the invite); ‹ Home lasts until the next open. **New:** the admin can start it early or end it early (two optional timestamps on the trip, not a stage column; 020 removed a manual stage and dates stay the default). A panel on the trip Home says what it is, why it waits, why start early. Receipts and money stay editable until end + 14 days rounded to Sunday (`isReadOnly`, as today), so trip mode can end at +3. **Revised by D31 (30 Nov): trip mode is a trip with a competition, not a date window; the window still decides when opening the app lands people on the trip.** | ✓ Decided 2026-11-14 |
| D16 | **Crew lifecycle, modelled on Microsoft Teams.** Several admins allowed; only the last admin can't leave ("You're its only admin. Make someone else admin first."). Leaving or being removed takes the crew's games out of that person's own history; their scores stay in the crew's games; the confirm says so ("Its games leave your history."). Leaving a crew leaves its upcoming trips. **Archive** is the normal end: moves to Archived for everyone, nothing deleted, any admin can bring it back. Where: the Crews tab ends with "Archived · N" (only when there are any) → the list → the crew page read only (grey look, "Archived Nov 14" banner, no Start buttons, no Who's playing); admins get **Bring it back** and **Delete crew** there, members can open it and leave. Archived games stay in everyone's Your games and record; Home's Recent skips them. **Delete** wipes its games, cups, trips and receipts for everyone; it's soft-deleted for 30 days and restored only by contacting us (the admin tool restores it), then gone. Needs: a Contact us page (You → Help), and restore-a-deleted-crew in the admin tool. Members see names only, never emails | ✓ Decided 2026-11-14 **Revised by D27 (17 Nov): one "End this crew…" entry; delete is restorable by the admin for 30 days, no Contact us.** |
| D17 | **Brand: Put Me Down For (PMDF)**, "Same crew. Every game. Anywhere." Logo Route A (the Pen line as the last character, `PMDF ___`). Palette Ink / Paper / Pen with Pen on Paper; Live red with dot and word; gold only means won; Lime replaces cyan. Rulings 2026-11-16: palette and the Paper/Ink neutrals adopted now; Archivo and score tiles on the score surfaces Phase 2 builds; ten drawn game glyphs adopted (one per game type, on a tinted tile; `claude/GAME_GLYPHS.md`), lucide for everything else, crests left out; light-as-default not ruled. Everything in `docs/design/BRAND.md`. **Open:** float and chrome surfaces, status colors, logo files, domains (Zach buys), trademark | ✓ Decided 2026-11-16 |
| D18 | **Your move pushes only when someone is waiting on you or a deadline is close;** everything else waits on Home. One push per item, at most one reminder. Yes: invited to a crew/trip/game (invites; replaces the email when they have the app, never both) · make your picks, one reminder ~3h before lock if unpicked (game results) · vote on dates or ideas, when the poll opens + one reminder a day before close if unvoted (planning) · approve a suggested person (organizer) · results needed on a game you run (organizer, already wired) · trip mode starting, early or by date (planning) · settle up, once when the trip becomes its recap, only if you owe or are owed (planning) · made an admin or an organizer (invites; Helper retired by D21). No: "make a crew?" suggestions · Start game N of a series · removed from a crew or a crew archived. The `chat` category retires with chat (News replaces it); settings show five: Games & cups, News, Trips, Invites, Running things | ✓ Decided 2026-11-16 |
| D19 | **Rebuild the database, keep the repo and the engine.** Cut a frozen `v1` branch from `main` before the first rebuild PR merges; the existing Vercel project serves bbmi.app from `v1` against today's Supabase, untouched (a real BBMI bug is the only change that may land on `v1`). A second Vercel project serves `main` on the new domain against the new Supabase project, so nothing built on `main` can reach v1's data. A new Supabase project for PMDF with a designed schema (one clean baseline; the 228 old migrations archived); `main` becomes the new app. Carry over the pure scoring and competition engine and the persistence-agnostic game screens with their tests; rewrite the data-access layer. Production data (13 trips, 27 accounts, 97 guests, 71 games, 1,481 score rows on 16 Nov) moves by one rehearsed script, checked by recomputing every result against v1. Launch on putmedownfor.com. **Cutover:** a quiet week with no trip or game in progress; run the move script, check BBMI and Clemson in the new app, send everyone the new link to re-add the app; bbmi.app stays up a few weeks with a banner pointing to the new app (the one v1 change), then is turned off. **No redirect** from bbmi.app (Zach, 16 Nov: people re-add the app). Login accounts move between the two Supabase projects as part of the script (spec item); everyone signs in again. The schema is designed or reviewed on Fable | ✓ Approved 2026-11-16 |
| D20 | **UUID primary and foreign keys** in the new schema (today every id is `text`; 96 guest ids are `ghost-<uuid>`). People link to `auth.users`. ~~Deleting an account cascades~~ **Corrected 16 Nov** (it contradicted D16): deleting an account removes the login and its link; the crew person stays, by name, with their scores in the crew's games, as today (migration 132) | ✓ Approved 2026-11-16 |
| D21 | **Who organizes (decided, Zach, 16 Nov).** Crew roles are **Admin** and **Member**; **Helper is retired** (revises D2, D12). **Organizer is one word at every level**, scoped to one thing: a trip's organizers are whoever started it plus co-organizers they add from the people going; a competition has its organizers; a game's organizers are today's delegates (`games.addOrganizer` already uses the word), so the glossary's `delegate` becomes organizer in the new schema. **Anyone in a crew can start a trip** and organizes it (Zach: people shouldn't feel they can't plan a gathering of a subset of friends); admins can do anything in the crew, any trip included. A trip organizer, after the redesign, is whoever decides (closes the date and idea votes, confirms bookings, approves agenda suggestions), announces (News) and manages who's going and the trip's details, for that trip. Games and competitions leave trip roles (they have their own organizers). Today's 54 Organizer and 5 Owner trip procedures were mapped to get here. Members suggest, vote, add expenses and score. **Someone new on a trip** (Zach, 16 Nov): an organizer who is an admin adds or invites them straight away (crew and trip); an organizer who is a member suggests them, using the People suggestion flow already drawn (an admin approves at the top of People, pushed as a Your move item per D18); the person shows on the trip as Suggested meanwhile (Zach, 15 Dec: Pending keeps today's meaning, has an email but hasn't joined; Placeholder is no email), joins crew and trip on approval, and drops off if declined | ✓ Decided 2026-11-16 |
| D22 | **Placeholders belong to one crew.** No linking across crews. An admin can merge a placeholder into a person already in the crew (today's link refuses an account already on the trip, so this is new) and two placeholders into one; signing up with the placeholder's email still links automatically. Deleting a crew deletes its placeholders (today deleting a trip leaves its guests behind: the cause of the 65 loose guests) | ✓ Decided 2026-11-16 |
| D23 | **What the move carries** (data-move audit, PR #1710). BBMI 2023–2026 → one crew (Zach and Brad admins); Clemson Fall Golf Trip → its own crew (JD admin). Everything else is test data and stays in v1 only, Test Apparatus included. The three BBMI "Frank" placeholders become one; no placeholder is linked to an account. Teams stay per cup (new every year). Chat is not moved. Dropped: the 65 guests on no trip and one never-confirmed signup with no account | ✓ Decided 2026-11-16 |
| D24 | **+ → Competition is its own choice, with a one-line explainer of what it unlocks** (Zach, 16 Nov). A competition is a collection of games, with teams or without; Cup (head to head) and Tournament (points) are kinds of competition, chosen inside it. The menu word is the existing `COMPETITION_UMBRELLA`, so no glossary change. Inside, reuse today's "What are you playing?" picker (`startingPoints.ts`); its "Just keep score" tile is redundant beside + → Game. **What a competition unlocks** (Zach, 16 Nov): **teams, if you want them; any combination of game types; standings built from awarded points; an awards ceremony at the end.** Live scoring, handicaps, side bets and best-of series are not differentiators: a plain game has them too. Draft explainer for the + menu: *"Any mix of games, teams if you want them, standings, and an awards ceremony at the end."* Some formats are competition-only today because the work wasn't done, not by nature (pick'em and brackets as standalone games); the Phase 5 spec decides which stay that way | ✓ Decided 2026-11-16 |
| D25 | **A choose-your-own-adventure competition builder** (Zach, 16 Nov: "we can support any kind of combination, we just need to make it clear"). Model (Claude's proposal): **who plays** (individuals or teams) + **one or more stages in order** (Standings: games add points, a weekend or a season; Head to head: two teams to a number; Bracket: knockout; Series: best of N) + **advancing** (a stage takes its field from the one before, e.g. top 4) + **what you win** (champion, podium, optional prize name that carries year to year with a defending champion). Standings, Head to head and Bracket exist today; Series comes from Phase 2; advancing is new (the composable-competitions plan left leagues and seasons out). Onboarding: presets first (today's picker), each tile drawing its shape (`Standings → Bracket`); Build your own asks the three questions in plain words. **Phase 1 guardrail:** competitions have ordered stages in the schema from day one. **Decided (Zach, 16 Nov):** (1) **Cup and Tournament stop being type words**, reversing the 2026-10-12 ruling: they were coined to tell match play from points, and the builder makes that a setup step instead. **Two teams (Zach, 16 Nov, after walking through it): setup asks, it doesn't force.** Forcing two teams into head to head was too limiting (it stops individual places scoring for the team, games with more than two finishers, scramble groups ranked by score, points both teams can earn, and a team count that changes). The aim was easy setup for people who don't know match play, met three ways instead: presets decide it for most people (Team cup weekend is head to head); Build your own asks only when there are exactly two teams, with head to head preselected (every real two-team competition so far used it) and each option described by what happens ("Each game, one team wins it, or a tie splits it" / "Each game ranks everyone, and points go by place"); and every game shows its points as a sentence ("Winner gets 4; a tie splits 2–2"). Three or more teams, or individuals, are standings; each game awards by place or as a match between two sides (today's per-game `competition_format`; PR 5). Stage words describe the structure; "Cup" is free for the competition's own name and prize. Display words and the stored value change together (the database speaks the code's language). (2) **Advancing waits** until after launch, released as its own milestone (full seasons, end to end) | ✓ Decided 2026-11-16 **Revised by D29 (19 Nov): Cup returns as the word for the many-games competition, one per trip.** |
| D26 | **Live updates may carry data on private channels** (Zach, 16 Nov), relaxing CLAUDE.md rule #20 (signal-only broadcasts, because today's topics are public). On a private, members-only, listen-only channel, the database sends the change itself (the new score, the new standings) once, and every phone applies it with no follow-up request. Conditions: private channels only; a payload carries only what every listener may already read; the person entering scores still wins over an incoming update (rule #15); catching up is a single fetch of the current state when the app wakes or the connection reconnects; a slow backstop poll runs only while the screen is open, in case the connection dies silently (#1522), and goes if a test shows a dead connection is always detected. Designed in the Phase 1 schema with the scale audit's broadcast fixes. Public signal-only topics keep rule #20 as it is | ✓ Decided 2026-11-16 |
| D27 | **Prototype rulings from Zach's comments, 17 Nov.** (1) **+ explains itself:** Game · Competition · Trip are tiles with a line each (Score one game, or a best-of / Many games, one winner / Plan it, then play it there) and an icon; Trip's icon carries the competition's trophy; Competition and Trip open with what they unlock; the header says Start. (2) **Starting a trip:** + → Trip picks the crew and names the trip (crew and year by default) → "Do you know where you're going?" (I know where → setup guide; Help us decide → ideas) → the ideas screen opens with **Who helps decide** (helpers matter there; their use ends once the crew is being added). (3) **One suggest / vote / comment / pick piece** for places, agenda slots and dates (the agenda slot's pattern). (4) **Dates:** the organizer chooses who votes, the people helping decide (default: too many voters make consensus hard) or everyone coming; the organizer makes the call either way. (5) **Who's coming** on the trip's Crew tab: Helping decide (highlighted), Coming on the app (Invited / Added · not invited yet), Coming not on the app yet, then the rest of the crew with + Add; **people added are a draft and can't see the trip until invited**; the bottom button invites them all; tapping anyone opens their sheet, which carries the trip (invite state, helping decide, team, take off the trip). (6) **An email on a name-only person:** admin-only (it decides whose account inherits the spot); the checkbox appears with a valid email and sends on Save; the admin sees the same words whether or not the email has an account (no account lookup through the form); an existing user gets a Your move request to join and accepts before the games become theirs; a match inside the crew offers a merge (D22). "He won't use the app" silences the add-email reminder. (7) **Ending a crew** (revises D16): one "End this crew…" sheet: Keep its history (archive, bring back anytime) or Delete it (restorable by the admin from Archived for 30 days; "Delete everything now" for immediate) **29 Dec (Zach), changes (6):** an admin saving an email always sends the invite. There is no checkbox, and the button says so, "Add and invite" (`CREW_PAGES.md`, 5a). | ✓ Decided 2026-11-17, revised 2026-12-29 |
| D28 | **Rulings from Zach, 18 Nov.** (1) **A trip stays off the crew page for anyone not invited until it is over;** once it is in the rear-view mirror it appears in the crew's history. (2) **"Ask who's in" is Later**, under the working name *open invitation trips*. (3) **Chat is retired;** organizers text each other for live talk. Comments on a destination idea stay with the idea and keep growing while the trip is choosing where; **comments expire once the thing they are about is confirmed**: the destination set, the dates set, an agenda slot picked. News is not a conversation tool. (4) **Claiming a spot takes effect at once, with no guard in the join flow.** *16 Dec (Zach): this now applies to the invite email only, which is addressed to its person. The crew link has no "Which one are you?": someone from it asks to join, and the admin's approval says whether they're someone the crew already has (a placeholder), so that spot's games carry over. Crew admins reassigning a player game by game is Later-28.* The link in Dave's email is addressed to Dave, so a wrong claim needs someone else to have his email, or someone in a group text tapping the wrong name on the crew link: rare. The fix for that case is on the **admin page** (X9), **item by item, not in bulk**, since a wrong claim can leave two Daves in play: the old placeholder's 8 trips belong to one, this trip may rightly belong to the other. The tool lists the person's trips, competitions and games with a check box each, and moves the ones picked to another account or back to a placeholder (a new one, by name, when the right person isn't on the app yet). Nothing extra in joining. **Revised for the crew link (Zach, 14 Dec):** a personal invite still lets its person straight in, but the shared crew link is a *public link to ask to join*, as with a Teams private team's link: it never expires (an admin resets it to turn the old one off), each tap is a request in Members > Suggested that an admin approves, and Add someone words it as asking, so it never reads as an invite. Text a link is Later (Later-23); Copy link covers it. (5) **New comments:** the people following an item (who suggested it, everyone who commented, the trip's organizers) see a dot and a count on it and a line on the trip in Going on; no push by default, a "Replies to you" switch in settings. No @-mentions (there are no handles). (6) **Who can enter things for others is a per-competition / per-trip setting, Locked by default** (your own group, plus organizers and admins, as today). Open is described plainly: "Anyone can enter scores for anyone, not just their own group." **One setting covers scores, receipts and logistics** (travel details for someone not on the app included): Locked, organizers and admins enter logistics for others; Open, anyone in it can. (7) **The + Start page's header in the PMDF look is approved** ("PUT ME DOWN FOR ___"; corrected 30 Nov: Zach approved the header look, not necessarily the whole page, so the three tabs with pictures, What you get and the crew row are not ruled); regulars see it too for now. The crew row folds open and offers Decide later; **there is no crewless competition or trip**, so Decide later forms a crew from the people added. On scroll the line shrinks to `PMDF ___` in the title bar. (8) **There is no separate invite mechanism:** the first "Email the crew" email to someone is their invite (today's `email_count`), each link carries the person's own token, and every Invite / Resend button opens that one composer. For someone on the app the invite is a push (D18). The crew's People page and the trip's Crew tab are built from the same parts: faces say on the app or not; In is a grid; Not in yet is one list, ordered invited · not invited on the app · not on the app with email · without, each row with its own button; Rest of the crew is ordered by trips taken, "4 trips · Last: BBMI 2024 (Mar 2024)", the date dropping when it won't fit. | ✓ Decided 2026-11-18 |
| D29 | **Rulings from Zach, 19–29 Nov.** (1) **Decide later is gone** (revises D28 (7)): a competition or trip picks its crew on Start, or makes one there with + New crew. Starting a trip is a stepper: **Who · Where · Set up**. (2) **Who helps decide** works like the Crew tab: Not asked yet → Asked, hasn't answered → Helping (they accept from Your move); people on the app only, one Ask button; a brand-new crew shows an empty state. Adding someone new says we'll invite them to PMDF if they're not on it. **One people-list component** serves the trip's Crew tab, Who helps decide and the crew's People page. (3) **Switching a trip's crew** is rare, a way to fix a mistake: destination ideas and their comments stay with the trip, all votes clear, and the old helpers lose access. The sheet ("Bill and Tony lose access") offers "Clear the comments too", off by default. Admins can also clear an idea's comments by hand on the idea panel. (4) **A game is one play; anything with more than one play is a competition** (series, bracket, cup). No Best of row in game setup (revises D7 and Phase 2's PLAY row on How to score); a series starts from **Run it back** at the end of a game, or up front from Competition → Series. On the crew page a series sits under Competitions beside brackets and cups, in progress first with its live game on the row; Games holds single plays only. (5) **Teams and sides:** cup teams exist only in cups; a series or bracket has sides (one person, or partners). Teams do two jobs: award and show points, and limit who can be picked for a matchup. **Partners is a property of the game type** (Rook and Scramble yes; Yahtzee, Scrabble, Stroke play and Skins no); when it applies is still open. Today's Best of N choice is marked Soon and unused, so nothing is removed (#1715 closed). (6) **One cup per trip** (revises D25's retiring of Cup as a type word, and today's one competition per trip): a cup is the many-games, one-trophy competition (head to head or standings); brackets and series are single-game competitions, as many as you like, and may roll up into the cup later. **1st place wins the cup**, team or individual. **How it's scored** is the competition type, with pictures (Head to head, Standings, Bracket, Series): the same page from + → Competition and from a trip. Bracket and Series ask Which game? (one kind, or Choose later). Multi-stage waits (D25 (2)). Head to head or standings can change until a game in it has a score. (7) **Trip games without trip mode:** a Games card in the setup guide and a Games tab. A trip game starts as a shell (kind and day; course, format and players later) and is an itinerary item like a dinner. At 2+ games and 2+ people in the crew (counting you) the trip asks **Make it a competition?** / Not this time, then which games count; a competition groups some of the trip's games, not all. (8) **The Itinerary moves into Phase 6** (out of Later; brief: `ITINERARY_REDESIGN.md`). Four states: **Suggested** (a member's idea: dashed orange, organizers only, Decline / Tentative / Confirm; the member sees their own as "waiting on the organizers") → **Needs details** (outline, grey) → **Tentative** (full card, grey glyph; organizers only) → **Confirmed** (color; everyone). The states follow the cup board; only Suggested is dashed, because it asks for attention. "See it as the crew does" previews the members' view. Organizers add with **Add as tentative** / **Add as confirmed**; members get **+ Suggest something** (no game kind); Edit is Add prefilled, with Delete (asks first). Add, Suggest and Edit have a Where field, and every card with a place gets directions. An item can ask **Are you in?** (Yes / Maybe / No). A suggestion with no day waits in the Not on a day yet tray. No receipts on the itinerary; no end-of-trip sweep. The card design pass (from today's `ItineraryView`, where the time sits) is still to do. (9) **The trip header** is Zach's ring dock on every trip tab, phone and desktop: house chips with directions and a house icon, a hairline, then that house's Door and Wi-fi tiles, switched in one tap (no house band on every day); destination and dates top right; the trip settings gear in the title bar; ADMIN small under the title. It **collapses to one row** once it has scrolled fully out of view and expands near the top, with a small buffer so it doesn't flicker: by position, not scroll direction, so the codes never leave the screen. Short pages and desktop never collapse. (10) **Navigation.** Not in trip mode: the app bar (Home · Crews · + · Events · You) on every page you can leave freely, none on flows (× or ‹ with Next / Done), confirm-on-leave for unsaved edits; a trip's tabs are Itinerary · Crew · Games · Receipts. **Trip mode keeps today's two sides:** the bar is Trip · + · Cup ~~(Games before a competition exists)~~ (no competition, no trip mode: D31), Trip's tabs are Itinerary · Crew · Receipts, and the way out is ‹ or the trip name in the title bar (D6, D15 stand). Desktop: the rail always shows, with Trip | Cup beside the title. This replaces the proposed Today page (D9's caution). | ✓ Decided 2026-11-19 to 2026-11-29 |
| D30 | **The app look (Zach, 29–30 Nov), from the itinerary card pass.** (1) **Itinerary cards** keep today's structure: a stripe (Ink when Confirmed, a grey line when Tentative, none while it needs details), the icon tile, the time above the title, round directions; Suggested is dashed Waiting amber; every button row right-aligns so the same action sits in the same place in every state. Are you in? shows its counts in the answers (Yes · 10). Pick a day opens the trip's days inline and places the item as Tentative. (2) **Status colors:** Waiting (amber) and Danger (red), never a fill; planning, ready and owner retire; Glorious tabled (P0-80). (3) **Look D:** folder tabs, the blank line under the chosen tab, Archivo for times, tinted tiles on Confirmed items, choice chips apart from action buttons, a teal +. Teal on a button means the action that settles something. (4) **Two modes, both with a light page,** a first attempt at each: **light mode** has white bands and the warm page `#EDECE6`; **dark mode** has Ink bands and a cool light slate page `#E8EAEF`. The page stays light because it has to read in sun on the course and at any hour (Zach: light mode, added late in v1, worked better on bright days). The all-dark Night page is retired; its values live on inside the Ink bands. Details in `BRAND.md`, The app look, and `claude/PALETTE.md` revision 8 | ✓ Decided 2026-11-29 to 2026-11-30 |
| D31 | **Trip mode is a trip with a competition** (Zach, 30 Nov; revises D15 and D29 (10)). A trip and its competition are both complex and mostly unrelated, so trip mode exists to keep them apart: from the moment a trip's competition is made (planning included) the trip splits into two sides, **Trip** (Itinerary · Crew · Receipts) and **Cup** (Games · Teams · Settings, Settings for admins only), with the bar Trip · + · Cup. **No competition, no trip mode:** the trip keeps the app bar and its four tabs, and its games live on the Games tab (p-TripGames), which asks Make it a competition? at 2+ games. The Games side of trip mode (p-AltGames) is retired. D15's date window (3 days before to 3 after, start or end early) now only decides when opening the app lands people on the trip. **A competition outside a trip** uses the normal app navigation (Home · Crews · + · Events · You); trip mode is unique to trips. **No trip mode explainer and no start early** (the panel and p-TripModeSoon, p-TripModeMember, p-TripModeStart retire). Instead the switch is announced where it happens: the Make it a competition? card says the trip then gets two sides, Trip and Cup, with a switch at the bottom; and everyone on the trip sees a one-time note on the bar the next time they open it (“BBMI 2027 now has a cup”, × to dismiss; p-ItinCupNew), since members didn’t make the change. | ✓ Decided 2026-11-30 |
| D32 | **The crew holds the flow** (Zach, 1 Dec; P0-87). Starting something happens inside a crew, not after picking one on the page: on + Start the crew is a chip in the header band (tap it for a sheet: the crews with who's in them, Enter names, + New crew; a trip's sheet has no Enter names, since everyone on a trip joins its crew), and the page opens on the real question (What are you playing?). Every later step keeps the band with the crew in it, so Who's playing opens on the crew's people (tap to sit someone out, + Someone else); only Enter names uses the add-by-name page, which still offers to keep the game in a crew they're all in. **Anything inside a crew carries its color** as a strip along the top of the band: crew pages, games and competitions in it, a trip and everything on it (BRAND.md, The app look). The + Start kind picker (Game · Competition · Trip) is a set of folder tabs (Zach OK, 30 Nov). **Wording and the sheet (Zach, 1 Dec):** the crew sheet asks "Which crew?" (it picks the player pool, not who plays); no crew is "Enter names" (typing names, not picking people); past + Start the crew chip is the crew's dot alone, since the strip already names the crew; every Who's playing page labels its people "Players"; a blank sheet is named in place (the name and a pencil; no "Tap to name it"), never asked "What are you playing?"; and names are put in order on the score sheet (its Players tab: ↑↓, + Add a player), not while picking who plays. **The crew can be set from the score sheet** (Zach, 1 Dec): the crew dot on the right of the header (dashed when there's no crew) opens Which crew? any time before Finish, so no crew is never a dead end; picking one after names are typed opens **Who's who**, one mechanism with three outcomes for each typed name (Zach, 1–3 Dec): matched to one of the crew's people (exact names match on their own), **+ New crew member**, or **no match**, which leaves nothing to the right of the name. An unmatched name is only a name on this game: not a placeholder person and not in the crew. The whole row is the tap target, and its options end with No match so a wrong match can be undone. Someone new added by a member is Pending until an admin approves (D21 kept); the crew can change freely until Finish, matching again each time, and after Finish it moves to the finished game's menu beside adding a past game to a crew; + Start keeps Enter names. In a series the crew applies to the series. **The score sheet's header (Zach, 1 Dec):** ‹, the name with a pencil, and the crew dot on the right where it can always be found; under it, folder tabs **Scores · Rules · Players · Settings**. Finish and Cancel game sit on Settings, which leaves the header to the name. | ✓ Decided 2026-12-01 |
| D33 | **Type: use a role, never a size** (Zach, 1 Dec; `TYPOGRAPHY.md`, P0-93). Three faces with one job each: Archivo condensed at 800 for the logo lettering, section labels, scores, times and day names; the system sans at 400 and 700 only for everything people read or tap; Caveat Brush only in the logo. Sixteen roles carry every size, weight, case and color; nothing under 12px; text fields 16px; caps come from the role, never the string; a chosen state changes color, not weight. **Names, screen titles included, show as typed** (game names too, since a blank sheet's title is whatever its owner types). One reading size (15) and one secondary (13). Team names keep the 16 Nov rule; how a team name looks beside a person's name is open for the competition design (more than two teams, other layouts). | ✓ Decided 2026-12-01 |
| D34 | **Adding a game, game series and sheets (Zach, 17–18 Dec; P0-117, P0-118, P0-110).** (1) **Adding a game** uses one picker from every way in (+ Start's What are you playing?); up front only the kind, with Not sure yet in a competition. **The day is not asked when a game is added** (revises D29 (7)'s "kind and day"): it stays in the game's settings as the optional Show on the itinerary. A competition's games start with defaults, shown on a Competition games panel whose Details opens Competition game default settings; the only kind with more setup is golf (tee times, real course data, matches). Blank sheets and library games stay as today in a competition: final results are entered, play happens offline. (2) **A side game is "Just for fun" on screen**, a grey pill on the board, worth no points; code and database keep side game. (3) **"Competition" is the word for a collection of games with an end result in mind**, series included; a later thought is for Cup to become the layer that unlocks playoffs and the trophy ceremony. (4) **Game Series** is the kind's name. Its length is Open ended (until someone says mercy), Game count, or Best of / First to: one setting with both numbers side by side, each following the other (first to k is best of 2k − 1, so first to 2 is best of 3, and best of steps by 2); best of holds for two sides only, so with three or more players it is plain First to. **Order (Zach, 19 Dec):** New series → Series length (under the series icon) → How to score → Who's playing → game 1. The length comes first, before the sides are known, so it always offers Best of / First to; if three or more are picked, Best of drops away and it stays First to, and Who's playing's button names it (Start game 1 · best of 3, or · first to 2). Who's playing has no standings card: the sheet preview shows who is in, and game 1's results show the series. A trip's competition can't be a Game Series: a series is for long-term play, not a clock-limited trip; the chosen one says what it means and shows its number. A series that reaches its length offers Start series again or End the series; an open-ended one ends from its page. (5) **Sheets and dialogs are the cool page gray** `#E8EAEF` (was Paper, 1 Dec). | ✓ Decided 2026-12-17 to 2026-12-18 |
| D35 | **Series endings, Needs you, notifications, and filling the audit's holes (Zach, 18 Dec; P0-123).** (1) **After a series game** that isn't the last: Start game N+1 or Done. Ending a series early, or calling an open-ended one, is in the series' settings (End the series, above the danger zone); a set length ends itself and offers Start series again or End the series. (2) **Approved to join** pushes once ("You're in ...") and the crew shows on Crews with a dot. (3) **No Needs you row or list** (replaces D18's Your move): dots lead from Crews or Events to the crew or event to the tab or row where you act, and only that place says why. (4) **Notifications are listed in one place**, `NOTIFICATIONS.md` (Redesign section): five switches under one Push notifications switch, all on; turning one off stops its pushes and keeps its dots; the settings page doesn't explain dots. Replies to you waits for following or tagging. (5) **A competition's live state on Home is the competition**: Home's card opens the competition or the trip's cup page, never a game in it. (6) **A finished cup** works as a trip's does today: its final page, opened later from History, with the fireworks for the winning side. (7) **Scoring another group** opens their scorecard read only, as a finished game's does today. (8) **No Game Series on a trip.** (9) **A new crew** takes its color and icon under the name, before its people, so nobody sees it in the default first. (10) **Standings setup** is today's, restyled and checked for holes. | ✓ Decided 2026-12-18 |
| D36 | **A competition's people, In planning, and the trip pages (Zach, 18 Dec).** (1) **Who's in?** comes after a competition's name and dates: the crew's picker (the same as Who's playing), a starting point that can be added to any time. Only the people in it see it; others in the crew don't. (2) **In planning until the organizer opens it.** The people in it see its tile in Coming up, locked and dimmed with an IN PLANNING sash; anyone with a job in it (a game's organizer, a captain) can open it before then. Opening it is members' access, not a line between setup and play, and it is a dot, not a push. A trip needs no Who's in: its roster decides. (3) **Trip pages** are today's steps in the new look. The date poll takes the simpler version (the organizer picks who votes: helpers or everyone coming). The shared suggest/vote/comment piece is a new feature for the end of the build. The itinerary comes into the new look now; members suggesting plans, Are you in?, and the rest of what opening items to other people needs come later. News only gets a new place out of chat; no time on it, since it may go. (4) **A series' settings say End series early**, with who leads. (5) **Player pool**: the Teams tab's Rest of the crew is the Player pool, with an edit button to the competition's settings, where a Player pool row opens the Who's in picker. | ✓ Decided 2026-12-18 |
| D37 | **Who can be added, and where (Zach, 18 Dec; P0-125).** Every + Someone else opens the one Add someone sheet. **Name first:** a name and one tap adds someone; the email is folded away (+ Add an email). It reuses today's Crew tab add and its email check (`tripMembers.checkEmail` through `useEmailValidation` / `ValidationFeedback`), which says only whether the email has an account, never whose, in the same states and border colors (Checking…, Already on Put Me Down For, No account yet, That email doesn't look right); the identity-returning `users.search` is not used. **No one is found by name**; You've played with is Later (Later-34). What else it offers depends on where it opens (`ds.ADD_SOMEONE`). **The sheet only adds; nothing is sent from it** (Zach). **At game time there is no sheet** (Zach, 19 Dec): Who's playing has two short headers, each with one line under it: **Crew members** ("Pick who is going to play.") and **Add names** ("If you need more names for the scoresheet, add them here and invite them to sign up later."), names for this game ending in a **+** the size of a face; with no crew only **Add names** ("Add everyone who's playing."), which opens a small dialog with one field, **Cancel / Add**. It takes a name and nothing else: no email, no account check, no invite, no banner. Game time is the worst moment to ask anyone to sign up, and invites work on trips and competitions because they happen in advance. A name added at game time plays as a white face on that game only, with no access, and **that game never carries over**, even if they join later; only competition placeholders carry history. Crew people keep their own face (a pending one keeps the ✉) and nothing at game time asks you to act on it. **Inviting stays on the crew's Members page**, as today: the add form (name, optional email, `checkEmail`); a person with an email reads **· pending invite** (amber) until the nudge's **Send invites**, then **· invited Dec 17** (Pen), with a **Follow up** nudge for anyone who hasn't joined, both opening today's **Email the crew** dialog with those people ticked (`CrewRoster.tsx`, `CrewTab.tsx`; p-MembersPending, `ds.invite_nudge`, `ds.invite_state`). Saving an email sends nothing (revises D27 (6)'s send on Save; p-PersonEmail). Game-time inviting is Later-35, to be built only if people keep adding game-time names to the crew afterwards. Drawn and dropped 18–19 Dec: a prompt at Start, a Join / Just today choice, a separate Not in the crew list, per-player Invite buttons, and a Not registered banner on Who's playing. **A competition or a trip**: someone new joins the crew (a trip: the trip too). **A game with no crew** takes names only, and Enter names retires as its own page; to share a game, start it in a crew. **Game guests are Later, last on the list** (Later-33; PERMISSIONS has no guest role, CLAUDE.md #30). A view-only link is Later-32. Boards: p-PlayersAdd, p-PlayersOut, p-PlayersPick; style guide Sheets. **Under the two sections, the real score sheet header** (Zach, 19 Dec): the sheet's names, filled in the order people are picked, with one line, "Tap and hold a name to move it." Partners read "Zach & Mom", one column a side, as Canasta was ruled, seats 1 and 2 against 3 and 4, so partners are set here with no step of their own. Every name shrinks together until the longest fits (`ds.fit_names`), on the preview and on the sheet. Not on golf. **29 Dec (Zach): saving an email sends the invite,** wherever an admin saves one, and the button says so. This replaces "The sheet only adds; nothing is sent from it", "Saving an email sends nothing" and the wait on Members for Send invites. Send invites stays for the ones that haven't gone out: held back before launch, over a daily limit, or come over from v1. Nothing changes at game time: a name only (`CREW_PAGES.md`, 5a and 5b). |
| D38 | **Joining from an invite email (Zach, 19 Dec; P0-55).** The invite email's link opens on one of today's paths (`src/app/invite`, `resolveAccessRoute`), each drawn in the new look on the row right of p-InviteJoin. (1) **No account:** sign up on the page and you're in as the placeholder (p-InviteJoin). (2) **The address has an account, signed out:** today's sign-in with the address filled in; Sign in and join (p-InviteSignIn). (3) **Signed in as that address:** one Join tap (p-InviteIn). (4) **Signed in as someone else:** today's two ways on, kept: Join as Dad with this account, then today's consent step with a name and two addresses to check, so a forwarded link reads a name that isn't yours (p-InviteOther, p-InviteOtherConfirm); or sign out and use the invited address. If that account is already in the crew under another name there is nothing to join as: it says so and points to the admin, who moves games item by item (P0-65) (p-InviteAlreadyIn). (5) **Dead links,** today's copy with crew for trip: already used, taken off the crew, not valid (p-InviteUsed, p-InviteRemoved, p-InviteBad). **The Join tap is the accept for everyone, account or not** (revises today, where inviting an address with an account adds it at once): the person is Pending until they tap, so no placeholder's games move to an account without its owner (keeps D27 (6) now that Your move is retired). **A trip invite is the same flow;** the page names the trip and the crew it puts you in, since everyone on a trip joins its crew (p-InviteTrip). The crew link stays ask-then-approve (D28 (4), p-AddLee). **Joining lands on the crew page with a welcome over it, once** (Zach): the crew's mark, who's in, and how active it is (games played, on right now, this week), then Let's go (p-CrewWelcome). **The invite email** (p-InviteEmail, drawn for review): from the inviter in the crew's color, the inviter's note when there is one (today's Email the crew message), who's in and how much they play, "Your 12 as Dad come with you" only when the placeholder has games, Join; the lockup is an image, since mail apps don't load web fonts. **As built (Zach, 26 Dec; P1-37):** the image is the logo (`docs/design/logo`), the same for every crew, with "Joining <crew>" below it in plain type, and the email uses no web fonts. The logo comes attached inside the email until launch, then loads from the site (#1782). | ✓ Decided 2026-12-19 |
| D39 | **The core workflows' holes, drawn (Zach, 19 Dec: "do them all"; P0-123).** Every row of the Core workflows page now runs start to finish with no hole. (1) **Standings for individuals** (competition page, right of p-CupPointsLocked), built to CLINCH_AND_PODIUM, where people behave exactly like teams: just made, Anyone's cup, everyone at 0 as an open tie (p-StandNew); a game's points, today's Total Points and Point Distribution opened (1st 3, 2nd 2, 3rd 1, Add 4th place, 6 of 6 pts; p-StandPoints); entering places, today's finishing order (tap and hold to move, Tied joins a row to the one above, Save results; p-StandPlaces); a member's view, the same board with nothing to manage (p-StandMember); All games are in, the organizers' sheet (To the winner's circle / Add another game; p-StandCircle); Final, the trophy lit in the person color, Mom and her score, every place locked with its ribbon, the ribbons being the podium (p-StandFinal). The competition's middle tab says **Players** for individuals (Claude's call, open to Zach). (2) **Who won Euchre** in a head-to-head cup: today's Match outcome, Team A / Tie / Team B, the points as a sentence, Save results (p-CupEuchre). (3) **Correct scores** opens today's correction: the amber Scoring changes permitted banner, any score tappable, Save scoring changes (p-GameCorrect, from p-GameDone). (4) **A new crew's page:** Make the crew lands on the crew page in its own color and mark, Current as Home on a quiet day, All quiet and the starters (p-CrewEmpty). (5) **The trip's dot:** the Pen dot on the tab where you act, the date poll as the Itinerary's vote card, Dates · pick one (p-TripDot). (6) **The trip pages in the new look** (D36), same steps, words and links: Where (p-TripWhere), ideas and voting (p-WhereOwner), Who helps decide with the one people picker (p-Planners, p-PlannersNew; P0-125), When, the simpler poll (p-DatePoll), the setup guide (p-TripSetup), Which games count as a sheet over the Games tab (p-CompPickGames). **No Who · Where · Set up progress bar** (Zach, 19 Dec): who helps is an optional part of deciding where. **A destination is decided as today** (`CreateTripFlow`, `IdeaZonePanel`): I know where needs a place typed before Next works (only checked for being filled in, not validated), and Help us decide keeps the trip on ideas and voting, with no tabs, until an Owner or Organizer taps Make it the destination. Nothing else moves you forward, so voting has no skip-to-setup button. The destination can still be changed later in Trip settings → Trip details (`trips.changeDestination`); expected to be rare. The setup guide's rows carry icon tiles (calendar, people, bed, pin, trophy) with the step number as a small badge (Zach: text alone is too mechanical). | ✓ Drawn 2026-12-19; trip pages approved with these changes |
| D40 | **One way to pick people, settled (Zach, 20 Dec: "make sure we have finally settled on a standard"; P0-125).** The rules in `ds.py` (above `person_face`) and the style guide now say what the 18 and 19 Dec rulings made true, and every picker board was checked against them, by measuring the faces, not by eye. (1) **The rules:** the crew's faces first (opt in, only you start picked); a face says three things with one mark each (fill who, ring picked, badge a role; no Asked, no Helping word, no check badge, no dashed invited ring); one way to add at the end (Add names with the + and the name dialog at game time, `ds.game_picker`; one + Someone else and the Add someone sheet elsewhere, `ds.people_picker`); each section's one line right under its header; a search box only at 20 or more. (2) **Drift fixed:** the game-time boards drew faces with their own code (the name 16px under the circle against the ruled 10, the grid 26px apart against 18, the + sitting 9px low, the retired check badge's code still in them); Who's in and Who helps decide had their line under the faces; Who helps decide had a search box at 8 people; four competition boards had their own + Someone else button; the Add someone board was the retired one (You've played with, an email that sends). All now come from `ds.py`. (3) **New boards:** the Add someone sheet from where it opens: Members (p-AddPerson), a new crew (p-AddNewCrew), Who's in (p-AddToComp), Who helps decide (p-AddHelper, an email required). Retired p-PlayersFirst (Enter names); Which games count now leads to the Teams board. (4) **Zach's answers, same day:** a pending person can be picked anywhere and takes part once they join, so the organizer never has to come back to pick them (Bill stays picked on Who helps decide; the build must let an invite carry the role, since today `trips.create` adds co-planners by user id only); away from game time a pending face carries its invite line under the name (pending invite, then invited Dec 17); "hasn't answered yet" is gone. The Add someone sheet's line under the email says what it's for: optional, it lets them see the crew (the trip, the games), and we invite them if they don't have an account yet ("Helping needs an account" retired). (5) **A trip's Crew tab, redrawn** (p-TripInvite): today's CrewTab as a members list, `ds.member_list` (the crew's Members page, now a part): the invite nudges, Confirmed with Owner and Organizer chips and travel, Pending with invite lines, Placeholders with Add email, + Someone else, Email the crew. Its Add someone sheet (p-AddToTrip) shows the rest of the crew's faces first (`add_someone_sheet` pool), then someone new. (6) **Zach, 20 Dec, after the first look:** someone new is added only on the crew's Members page (and while making a new crew). Who helps decide, a competition's Who's in and a trip show the faces as a **Player pool** with **Manage** right-justified on its header (to Members); their + Someone else and sheets are gone (p-AddHelper, p-AddToComp retired). Adding someone new straight to a trip or a competition is Later. The crew's sheet is titled **Add someone to the crew**, and nothing explains the email: the account check says whether we'll invite them (the "so they can see" lines are gone; they confused more than they said). A trip's Crew tab is **one list**, ordered as today's (Owner, Organizers, members; on the app, pending, placeholders), since the avatar, email and invite line already tell people apart; its + Someone else opens **Add someone to the trip**, the crew's Player pool with Manage (`ds.pool_sheet`). (7) **Zach, 20 Dec:** the crew's Members page is **one ordered list** too (Members · N; admins first; on the app, pending, placeholders), so both lists read the same. A competition's Who's in and a trip (its Add someone to the trip sheet) **keep Add names** under the Player pool, as games do: a name only, a placeholder in that event; Who helps decide doesn't, since a name can't see the trip. Every dashed add under a list or a pool is the ruled `btn('+ Add someone', 'add', 'full')` (the picker's hand-styled + Someone else is gone). **Later-37:** the Members page lists placeholders from the crew's events and asks, for each, one of these members, or invite as new. (8) **Found writing the build rules (P0-20):** the trip Crew tab drew its starter with an Owner chip, but D21 has no Owner (a trip's organizers are whoever started it plus co-organizers), so the chip is Organizer; and `ds.face` (4 Dec) still called itself "the one way to pick people" beside `person_face`: it is the team board's face, renamed in the style guide (Team faces, on a team board). | ✓ Drawn 2026-12-20 |
| D41 | **Roles, competitions and a trip's games, settled (Zach, 20 Dec, writing the build rules).** (1) **Roles: D21 stands.** Crew roles are Admin and Member; **Organizer** is a job on one trip, competition or game (whoever started it plus co-organizers), not a crew role, so a member can plan a trip for some of the crew without being an admin. (2) **Competitions:** a game is one play; a game on its own is never a competition. A competition is a container of games, and one holding a single game is legal (Zach, 20 Dec, later: an edge case that must not break anything, so nothing checks for two or more). A **Cup** is head to head (teams) or standings (teams optional); a **Game Series** is a competition; a **Bracket** is one too but stays off the build list (Later-26). (3) **A competition on a trip is the same competition**, linked to the trip; the only difference is its player pool (the trip's people, themselves first picked from the crew, rather than the crew). A cup needs no trip: the link exists for trip mode (the bar) and for looking back at the trip once it's archived. At most one per trip. **The link is one nullable id** (Zach, 20 Dec, later): null it and the competition detaches and shows like any other competition, with no other change. No trip-specific competition code; competitions are reusable building blocks, to be composed later into a season, postseason and championship cup (D25's ordered stages, Later-14). (4) **A trip owns its games.** Competition mode gives the trip one competition; a trip game is in it or **Just for fun**, and with no competition there is nothing to check (derived, no stored flag). **A new game counts by default:** Add a game's Counts for starts on the competition, switchable to Just for fun (p-AddTripCupPick, p-AddTripCupSide, as drawn for P0-117); never decided by where the game was started from, which would make the logic depend on keeping a UI path. CLAUDE.md's rebuild word table and rule #29 note say this. | ✓ Decided 2026-12-20 |
| D42 | **Tokens and stored choices (Zach, 20 Dec, reviewing `BRAND_TOKENS.md`, P0-23).** (1) **One look's values everywhere:** the parts still reading the retired light mode's warm line, raised and ground move to the page's cool values (ds.py's `PAGE`; 150 boards swept, the six dated itinerary look studies kept as records). (2) **A team is a fill, a tint, a dot or an underline, never colored text** (`result_cells`, `projection_pill` and the tee sheet's headers to move, before and after shown). (3) **Stored choices are names from one library**, not just colors: the database stores the name with a CHECK over the set, and code looks up what to draw or say (`BRAND_TOKENS.md` section 8). (4) The strokes chip (10px) and the 1V1 / 2V2 tag (9px) are **art exceptions** to the 12px floor (`TYPOGRAPHY.md`). (5) **A new color comes with its checks**: its job and contrast against every surface it sits on, as rows in `check_tokens.py`, before it enters ds.py. The crew dot's ring (`#474D69`, retired with the dark float on 1 Dec and never checked as a ring) is the case that raised it: proposed, no ring in a band and a Pen ring on a chosen swatch. | ✓ Decided 2026-12-20 ((2) and the ring approved by Zach after the before and after, same day: no ring in a band, a Pen ring on a chosen swatch; applied to ds.py, the style guide and the boards) |
| D43 | **Agents test every phase as users, and the look pass ends (Zach, 20 Dec, after PR #1733 merged: "start building and see what user testing and app usage reveals").** (1) **Each phase with screens (2 to 7) ends with agent user testing** on its preview, before Zach's look on a phone and before the next phase's build starts: a panel of agents of different capabilities, each a person with a goal, drives the app in a browser and reports where it got stuck (Build plan, "Agent user testing"). Findings go on the board the same day. (2) **The look pass is done** (P0-21, P0-22, P0-87): Zach walked the 13 core workflows and is happy with them. The 20 screens still in the old look are drawn with the spec of the phase that builds them, one phase ahead of the build (P2: first open, sign up, Your games, delete and cancel a game, a player mid-game, the four golf course screens; P3: Email the crew, the invite page; P6: someone on a trip, the + sheets on a trip, remove from a trip, switch crew, the agenda slots, which of the trip's games count). | ✓ Decided 2026-12-20 |
| D44 | **Only the people on a trip see it** (Zach, 20 Dec, for `CREWS_FOUNDATION.md`). A trip is private to its people, not the whole crew: it doesn't show on the crew page or in Events for anyone not on it (fits D21: anyone can plan a gathering for some of the crew). Its games and its competition have the same audience. With D13 (a crew's games show to the whole crew) and D36 (a competition shows only to its people), every container's audience is now ruled: a thing is seen by the people of the container it belongs to. | ✓ Decided 2026-12-20 |
| D45 | **Who sees and runs what inside a crew: the Teams model (Zach, 20 Dec, ruling on `CREWS_FOUNDATION.md` section 17).** (1) **Crew = a Microsoft Teams team; a trip or competition = a private channel.** Only its people open it, admins included (D44 holds for admins). An admin sees every trip and competition in the crew on the crew's admin page (name, kind, organizers, who's in, dates, status) but nothing inside, can delete one under the same rules its organizers have (nothing played), and Delete crew lists them. Leaving the crew leaves them (D16), as leaving a team leaves its private channels. (2) **Nothing links at sign-up** (D38 over D22): a placeholder is a name and links only by an admin's merge; a pending person links only by tapping Join. (3) **An admin merges a placeholder into a member without the member's tap** (D22 stands); a member can take any finished game out of their own history, and their seat becomes a placeholder with the name they had: the undo for a wrong merge. (4) **Only admins invite, and an invite is to the crew only** (revises D38's trip invite, p-InviteTrip): you join the crew first, then a trip's organizer adds and invites you to the trip inside the app. To bring in someone from outside, a trip organizer adds them to the trip as a name and scores for them, or a member suggests them to the crew, an admin approves, then they're added to the trip. **Someone added to a trip is a draft until the organizer invites them** (D27 (5) stands): organizers often list a few names while deciding, and nobody should see a trip they're then taken off. (8) **Detaching a competition from its trip takes its games with it and copies the trip's people into it** (D41): after a trip, its cup can stand on its own in Events as the crew's record (every BBMI cup over the years), while the trip keeps its lodging, agenda and receipts. (5) **Anyone on a trip can start a Just for fun game on it**; games in its competition stay with the competition's organizers. (6) **Any member can start a competition** and organizes it. (7) **You can edit your own name in a crew**; admins can edit anyone's. | ✓ Decided 2026-12-20 |
| D46 | **No name-only people in a crew: a name belongs to one game or one competition (Zach, 21 Dec, for `CREWS_FOUNDATION.md`).** (1) **The crew is people with an email:** members (signed up) and invited people (a name and an email, not signed up). Invited and not signing up are the same thing: Dad is invited, never signs up, and is still in the crew, on every trip and in every cup, and his results build up on him year after year; the day he taps Join they are already his. Nothing links automatically. Prompts explain it (Members: "hasn't joined yet"; the invite says his scores are kept for him). (2) **No email, no crew:** no account, no trip, no receipts (someone's 12-year-old). They can still play as a name. (3) **A trip is crew people only.** (4) **A competition's Who's in takes crew people and names.** Only the competition's organizers add a name to Who's in, at any time, play included; once there, any game organizer can use it in any of that competition's games, and it goes on the team it plays for if teams are used. A competition's games take no typed-in names (format logic stays the same for every game). The bar substitute is "Guy in Green Shirt": added to Who's in, put on the team of the player who left, in the one game he played; that player is never credited with it. (5) **A game outside a competition** still takes typed-in names (D37). (6) **Wrong or duplicate entries:** an admin fixes an invited person's email before they join, and removes a wrong entry (a removed person's results stay on their name, as anyone who leaves). (7) **Retired:** the placeholder person state, the admin merge (D22, P1-11, P3-05), taking a game out of your history (D45 (3)), D45 (2). (8) **The move:** v1 people with an email are real and come over as crew people. **So are the guests with no email on BBMI 2023 to 2025: they played** (corrected, Zach, 29 Dec; this said they were test placeholders). They come over as past members (`former`): by name, with no email, holding their games and results. Rows confirmed as one person become one (D23). Zach's test accounts stay behind, and he confirms the list by name before the run. Inviting one of the past members back later must reach the same person, not make a second one (P3-14). (9) **Later:** moving results from a name, or from a wrong entry, to a crew member (the case: years under a wrong email, then he signs up on his own); trip names for people with no email, so voting and receipt splits count them. (10) **A crew made from a finished no-crew game asks for emails** (Zach, 21 Dec): everyone but you was a name on the game; tapping a name opens the person sheet (name in this crew, email with the account check, Member or Admin; 22 Dec), the maker carries the ADMIN chip under their face, and each name given an email is invited and takes over that name's seat, **an email that has an account the same as any other: they join by tapping Join (Zach, 28 Dec; it said "or links an account")**, and the email check says "Already on Put Me Down For. We'll ask them to join."; a name left blank stays a name. The one moment a name becomes a person, because the crew is being made from that game. **Someone who left is `former`** (the state name, Zach 21 Dec). **29 Dec (Zach), for `CREW_PAGES.md`:** an invited person can also leave the crew without an admin: they tap "Unsubscribe from crew invites" in the invite (words: Zach, 31 Dec), which covers every crew, or 30 days have passed since their address was refused or bounced. Someone with results becomes a past member, and someone without goes, as in (6). Both lose the email. An address nobody has tried to email is never cleared, and neither is one we gave up on because the mail service was down or refused our key or sender. The line in (1), that his scores are kept for him, is in the invite only when he has played, with no counts and no other names. | ✓ Decided 2026-12-21, revised 2026-12-29 |
| D47 | **Who is left running things (Zach, 23 Dec, on the P1-09 Phase 0 report).** (1) **The last organizer of a trip or competition: as Teams does with a private channel.** They can't step down or leave until they name another who has joined; if an admin removes them, the longest-standing member on it takes over. (2) **Admin picked for someone invited** (D46 (10)'s person sheet) counts when they join with the email that was invited; with a different one they come in as a member, so a forwarded link never hands out admin. (3) The check for whether an email has an account has an hourly limit per person. | ✓ Decided 2026-12-23 |
| D48 | **Captains keep v1's team powers (Zach, 24 Dec, on #1746).** A team's captain can rename it (name, short name, color), reorder it, add someone from Who's in who is on no team, and take someone off it (never themselves); adding and taking off only before the competition has results. The competition's organizers can do all of it too. | ✓ Decided 2026-12-24 |
| D49 | **Taken off a trip or out of Who's in: played games stay theirs (Zach, 24 Dec, on #1745).** They stay the same person (D46), so no placeholder: their seats and results in played games stay on their name, and their team keeps those points. Their seats in unplayed games go, and they come off their team from then on. Leaving the crew (`former`) works the same way. | ✓ Decided 2026-12-24 |
| D50 | **What deleting an account leaves (Zach, 24 Dec, on the P1-12 Phase 0 report).** (1) **A deleted crew blocks nobody:** its only admin can delete their account while it waits for its purge, and it stays deleted. (2) **A game outside any crew is kept if another account is in it,** and passes to the one who has been in it longest; only a game where theirs was the only account goes. The rest stands: a crew's only admin names another first (D16), the person stays by name on their results (D20), and a crew nobody else has joined is deleted (D46). | ✓ Decided 2026-12-24 |
| D51 | **Launch games, and games as properties (Zach, 26 Dec, for `GAME_LOOP.md`).** Phase 2 ships **Golf and the Blank sheet** only. Every other game comes later, on a framework where a game is a set of properties (when it ends, who wins, and a few more) and works by filling them in. The first pass at the properties is `GAME_PROPERTIES.md`. The library of games ships with the app, not in the database, and grows as people ask for games. | ✓ Decided 2026-12-26 |
| D52 | **The game loop's open points (Zach, 26 Dec, for `GAME_LOOP.md`, section 2).** Series are built first in Phase 5 (revises D7, D29's place in Phase 2). The free sheet's game comes along at sign-up. Golf side bets and skins money wait until after launch; their code is on the `v1` branch at `4ff7c3aa`, not on `main`, and Later-44 brings it back (Zach, 28 Dec; `GAME_LOOP.md` 5c). **No Cancel for a single game, Delete does it** (revises D10; series keep Cancel). A late joiner starts at a number you pick. Play again opens a new sheet with the same people and rules. A tie reads "Mom and Dad tied". A small Home comes with Phase 2. The golf course screens wait for Phase 4 (revises D43's list). A new score calls off an asked-for finish. | ✓ Decided 2026-12-26 |

**D5 options (in place of Activity):**
- **Events** — every competition, trip and (later) league you're in: upcoming, live, past.
  Gives standalone competitions an obvious home, keeps the + centered with two tabs each side
  (Home · Crews · + · Events · You). *Recommended.*
- **Games** — move Your games out of You into its own tab; You becomes record + settings.
- **Nothing** — four tabs with an off-center +.

---

## 7. Build plan

### Principles
- **Close the holes before the first spec**; specs are written from Prototype boards.
- **Every spec covers phone and desktop.** Desktop is designed alongside each phase, not
  bolted on after.
- **Model first, then vertical slices,** each shippable end to end.
- **v1 keeps running untouched on bbmi.app** (D19): a frozen `v1` branch, today's Supabase. `main`
  is the new app on its own Vercel and Supabase projects, seen only by Zach until the cutover, so
  nothing needs a feature flag.
- **Carry over, don't rebuild, what works:** the scoring engine and the persistence-agnostic game
  screens (rule #7) move with their tests; the data access under them is rewritten for the new
  schema. A bug that lives in carried code comes with it (#1699) and is fixed in the phase that
  carries it.
- **Design one phase ahead of the build.**
- **Reuse before new:** each spec's Phase 0 audits StandardGrid, GolfCard, Sheet,
  ReorderableList, NeedsAttentionCard, CupTrophy/ribbons, ghost crew, invites, News,
  Quick Game.
- **The database speaks the code's language** (Zach, 2026-11-16). Every stored value, column and table uses the same word the code and the screen use; no enum that maps to a differently named key. With no active users, the redesign is the time to do these renames, and we come out of it with a codebase and schema that follow good practice throughout. (This overrides the old habit of keeping a stored value and renaming only the display, e.g. `cancelled` / "Canceled", `Organizer` / "Helper".)
- **A performance bottleneck is a discussion, not a reflex** (Zach, 2026-11-16). When a spec or an audit hits one, Claude Code stops and reports it with the options: the design change (query, trigger, model) and what more capacity would buy. We pick the fix together. More capacity is a legitimate option when it is the right one, never the default answer that skips looking at the design. Production is on Supabase **Pro** (org `bbmi`, checked 2026-11-16): Realtime 500 messages/s.
- **Performance is a requirement in every spec:** what's computed on write, what's pushed,
  what each screen costs per open; load-tested where it matters.
- House spec rules hold: Phase 0 report-and-STOP, DO NOT lists, a commit per task, STOPs
  for on-device looks; Zach runs production migrations.
- **The board is the status of record.** Every item lives on the [PMDF Rebuild Board](https://claude.ai/artifact/5ERP9VQXyezWxqkeW4yyKU); work found mid-phase (an audit, a look, a STOP, an issue) is added there the same day with where it came from, so growth shows. Folded GitHub issues are named on the item that owns them, and its spec reads them.

### Which model when
Opus 5.5 is the default. Switch only where the work changes shape:

| Work | Model | Why |
|---|---|---|
| Design sessions, reviewing boards, writing specs, ruling on copy | **Opus 5.5** | Judgment over a lot of context; the default |
| The data model and RLS for Phase 1 (`CREWS_FOUNDATION.md`), the live-update design (D26), the move script (D23) | **Fable** | The few problems where a wrong call is expensive and hard to undo. One deep pass, then back to Opus |
| An independent check of high-stakes work (the schema, an RLS change, the move, a finished spec) by a model that didn't write it | **Fable** | A fresh reviewer that isn't grading its own work |
| Claude Code carrying out a reviewed spec task by task; refreshing audits; copy renames (Owner → Admin); tests; doc mirroring | **Sonnet 5.5** | The thinking is already in the spec; this is careful execution, faster and cheaper |
| Claude Code's Phase 0 report-and-STOP on a new spec | **Opus 5.5** | It decides what the spec got wrong about the code |

Each spec names its model at the top, and a STOP that turns up a design question goes back to
Opus before work continues.

### Agent user testing (D43)

Every phase with screens (2 to 7) ends with it, on that phase's preview, before Zach's look on a phone and before the
next phase's build starts. Each phase's spec names its panel and tasks.

- **The panel: people, not testers.** Each agent plays one person with one goal and gets no screen names, steps or
  design docs: "Your brother-in-law sent you this link. Join the crew and put yourself down for Saturday's golf."
  Capability varies the way people do. **Haiku 5.5** plays someone who skims and taps the first likely thing;
  **Sonnet 5.5** an ordinary crew member; **Opus 5.5** an organizer setting up something involved (a cup with teams,
  a trip). At least one agent of each, at phone size (390 x 844), and one at desktop.
- **The tasks come from the core workflows** (the Workflow Wireframes' w-Flow boards), in the person's words, plus
  one task the phase's drawings don't cover, to see where people go when the app has no answer.
- **How they drive it:** a real browser (Playwright, or Claude in Chrome) against the preview, signed in as seeded
  test accounts in a seeded crew. Never production, never real people's data.
- **What each reports:** per task, finished or not; the path taken against the drawn path; every wrong turn and every
  pause, with the screen and the words that misled; anything it came to believe that was false.
- **Collation:** a model that didn't build the phase (Opus, or Fable on high-stakes phases) merges the reports.
  A place where two or more agents stumbled comes first. Each finding goes on the board the same day, with
  the phase and its source; a copy fix goes back into the drawing and ds.py, not only the code.
- **What it is not:** agents read every word and never get bored, distracted or sunburned, so they find the holes in
  a flow and miss what a hurried person on a phone misses. They add to Zach's look on a phone, and to the crew
  using the app, and replace neither.

### Phases

**Phase 0 — Design and decisions.** Done: J1–J10, desktop comps (D9), trip mode (D15), crew
lifecycle (D16), course library (X8), admin scope (X9), pushes (D18), brand (D17), glyphs, and
decisions D19–D26. Left:
- **Redraw for 16 Nov's decisions:** drop Helper from role choices (D21); + → Competition with its
  explainer, reusing today's picker (D24, D25); Suggested people on a trip (D21).
- **Check the crew add / invite / plan-a-trip workflow end to end** (Zach, 16 Nov: "some holes
  there… or the first part of trip planning is weak and is missing a lot of what we've already
  built"). Walk it against today's trip planning (ideas and votes, the date poll, the setup guide,
  lodging, invites and the invite blast) and redraw what's missing before `TRIPS_IN_CREWS.md`.
- **The look pass:** once the grey boards are approved, redraw the key screens in the PMDF look
  (Home, the score sheet, the finished game, a crew page, the competition board, desktop Home) so
  every spec has a visual reference.
- **`BRAND_TOKENS.md`** (drafted 20 Dec, P0-23: `docs/design/BRAND_TOKENS.md`, with `canvas/check_tokens.py`; five questions open in its section 9) for Claude Code: the token split, the neutrals, the eight team colors and
  the cyan mapping, Archivo with its fallback, the score tile, the game glyph map (an exhaustive
  `Record` by game type id, dice as the fallback), the tinted tile and the stage table (grey until
  scoring is on; teal is not a status). Lands before Phase 2, the first phase that builds screens.
- **The rules update** (drafted 20 Dec, P0-20: CLAUDE.md's "The rebuild (Put Me Down For)" section, pointers from rules #20, #22, #29 and the chat E2E, and STYLE_GUIDE.md marked as v1's): CLAUDE.md and STYLE_GUIDE in one docs commit, the first step of the
  foundation spec. Includes the glossary (Cup and Tournament retire as type words, D25; Helper
  retired and delegate becomes organizer, D21), rule #20 relaxed for private channels (D26),
  system fonts (Archivo), game icons (glyphs), trip-only hooks and rule #29 (a game's container is
  a crew), and retiring the chat rules and the chat-action E2E spec.

**Phase 0.5 — Audits (done).** Read-only, each a report PR, all merged 16 Nov: `SCALE_AUDIT.md`
(#1708: today's hot paths, a load test, the 15-item fix list), `DATA_MOVE_AUDIT.md` (#1710: what
moves and how; D22, D23), `REACHABILITY_AUDIT.md` (#1711: what's reachable, what's orphaned).
The open-issue list was triaged the same day: 16 kept open, 67 folded into board items and closed, 27 closed as obsolete or already fixed.

**Phase 1 — Foundation.** Spec: `CREWS_FOUNDATION.md` (Opus writes; Fable designs the schema
and RLS, then a fresh Fable reviews).
- **Freeze v1:** cut the `v1` branch from `main` before the first rebuild PR merges; the bbmi.app
  Vercel project serves `v1`; a new Supabase project and a new Vercel project serve `main` (D19).
- **One clean baseline migration** for the new schema, with UUID keys (D20) and every table's
  grants stated; the 228 old migrations are archived, not replayed.
- **The model:** crews, members and roles (Admin, Member; organizers per trip, competition and
  game, D21); people and placeholders keyed to a crew (D22; merging a placeholder into a member;
  deleting an account keeps the crew person and their scores); competitions with ordered stages
  (D25) belonging to a crew and optionally a trip; games belonging to a crew, a competition or
  neither; the visibility rule (D13).
- **The scale groundwork, designed in rather than added later** (SCALE_AUDIT.md): visibility
  checked once per game; separate read and write rules; "started" stored on the game; one
  broadcast per game per statement; standings stored on write; a home-items index and a per-user
  live topic; crew-aware permission helpers; an event queue for pushes and follow-up work; paged
  lists; private channels that carry the change itself (D26). Load-tested before Phase 2.
- **Carry over** the scoring engine and the game screens with their tests; write the data access
  for people and crews; the app-admin flag (X9).
- **The move script, part 1:** crews, people, placeholders (D23), with the local-only
  possible-match list. Part 2 is in Phase 7.

**Phase 1 guardrails for open crews (D14).** Not built now, but nothing in Phase 1 may rule
them out. Each is cheap now and a migration later:
- **Join policy on the crew** (`join_policy`: invite only today; "anyone with the link" later).
  Stored, not shown.
- **Invites aren't trip-only.** Today `invites` hangs off `trip_id` with a fixed 7-day expiry.
  Make the target a crew or a competition, with `expires_at` and `max_uses` per invite; 24 hours
  is the default for crew links, not a rule.
- **Entrants are not members.** A competition's players are its own rows; never assume everyone
  in the crew is in it, or that joining one joins the other.
- **No list assumes a small crew.** Member and stats queries are paged and capped; anything that
  shows faces takes a cap and falls back to a count plus search (BigCrew's "+23 ▾" is the model).
- **Members can't read each other's contact details.** Other members get name and photo through
  a view or RLS; email and phone stay with the person and the admin.
- **Names per crew** ("name in this crew", J2-c) so six Mikes can be told apart.
- **Notifications:** a per-crew mute and an "about me" flag on each event in the registry; the
  BATCH coalescing that NOTIFICATIONS.md leaves undesigned must cover "14 people joined".
- **"People you've played with"** comes from games played together, not from sharing a crew,
  so a big crew of strangers never fills your suggestions.
- **Crews can end** (`archived_at`): out of the rail and the Crews list, history kept.
- **Competitions have ordered stages** (D25): a competition holds one or more stages (standings, head to head, bracket, series), each game belongs to a stage, and a stage can take its field from the one before. Launch may offer one stage at a time; the schema must not.

**Phase 2 — The everyday game loop.** Spec: `GAME_LOOP.md`. *(26 Dec: the spec is current; where the text below differs, the spec wins.)* + → Game → Who's playing → score sheet
→ game over → finished-game screen → Your games → add a past game to a crew. Works with no
account (local), "sign up to save" moves it to the account. Live updates on one private topic per live game (D26).
Retires Quick Game (gone in Part E, 28 Dec).
Golf inside this loop reuses today's Quick Games screens unchanged (setup sheet, CoursePicker,
ScoreEntryView + keypad, side bets, finish/settlement). New for golf: + → Golf lists the formats
(in place of the dashboard tiles) with any round in progress; finished rounds are saved to the
database (Your games, history) instead of one localStorage slot per format; the no-account path
needs the login wall and the authed course procedures opened up, or course-less rounds until
sign-up. Prototype row 11.
Two standard screens (prototype row 12), used by every game type including golf:
- **How to score**: the game's token, name, rule, player limits, then ways to score (with previews
  in the game's own sheet shape) and who wins. On the way in for every game; a game with one
  way to score shows Everyone for themselves, already chosen. Who's playing shows the rule under
  the game name and reopens it. No PLAY row: a game is one play, and a series up front starts
  from Competition → Series (D29).
- **A finished game**: header · crew band · result · series · the sheet · money · where it lives
  (or make a crew / sign up) · next. Same slots for game over and opened later. The bottom row is
  always one button: Start game N in an open series, Play series again once a series is over (won
  or ended early), otherwise Play again. Series choices live in the series slot: End the series
  here while it's open (the leader wins, "Ended early · You won 3–2"; a tie ends as a draw), Extend
  to best of N+2 when it's won, Run it back (Best of 3/5/7; this game is game 1) on the latest
  single game, which makes the series a competition (D29). Every sheet says TOTAL. Who sees it (D13): a crew game shows to the crew,
  with nothing said, and nothing to set (the hide switch is Later-27, 16 Dec).
  No Share button; Correct scores and Delete this game are quiet links.
- **Continuing a series** never needs the history: Home's Going on (Start game N); the series row
  on a crew page or in Your games opens with the live game or "Game N · Up next · Start" first;
  How to score offers an open series when the picked players already have one in that game.
  End the series sits in the series card of every game in an open series. No separate series page.
- **The score sheet must be abstractable** (SCORE_SHEET_PATTERNS.md): one shell (rows, TOTAL,
  Cancel/Finish) whose entry panel swaps by pattern (count up, went out, bid and make, split a
  fixed pool, fill a box, who won the round), driven by `scorecard_schema` like golf's cards.
  Phase 2 builds the shell with count-up only, but must not hard-code it.
  Every "play again" in the app continues an open series between the same people.

**Phase 3 — Crews.** Spec: `CREW_PAGES.md`. Crews tab, crew page, Edit crew (Lime replaces
cyan), people flows (admins add and remove, members suggest, D21; merging placeholders, D22),
crew invites (a shared link to ask to join, no expiry, reset by an admin: D28, 14 Dec), leave / archive / delete and the Archived list (D16),
and the Contact us page D16 needs.

**Phase 4 — Home, navigation and the desktop shell.** Spec: `HOME_AND_NAV.md`. Home by urgency,
the mini score sheet, the tab bar (D5), Events, the You page, the desktop shell, the golf course
library with editing and history (X8), the five push settings (D18), the admin page v1 (X9).

**Phase 5 — Competitions.** Spec: `COMPETITIONS_STANDALONE.md`. Today's cups and tournaments on
the new schema (teams, rosters, the board, brackets, pick'em, clinch, podium, re-credit); the
builder (D25: who plays, stages, what you win; presets first, each tile drawing its shape; two
teams ask head to head or points with head to head preselected); start one from + in a crew;
standings computed on write and pushed; the live card on Home; Series as a stage. How it's scored
(Head to head, Standings, Bracket, Series) is one page from + and from a trip; one cup per trip,
brackets and series as many as you like; partners per game type (D29). Fixes the false
clinch that comes with the engine (#1699).

**Phase 6 — Trips inside crews.** Spec: `TRIPS_IN_CREWS.md` (may split), written after Phase 0's
trip-workflow check. Trips belong to crews (anyone can start one and organizes it; newcomers are
Suggested until an admin approves, D21); planning on the new schema (ideas and votes,
the date poll, lodging, quick info); the Who · Where · Set up stepper and the crew switch (D29);
the one-tab Itinerary with Suggested, Needs details, Tentative and Confirmed (D29, folding in
the agenda; brief: `ITINERARY_REDESIGN.md`); trip games as shells and Make it a competition?; the ring-dock header; receipts and
splits; News (chat is not moved, D23); trip mode as two sides, Trip and Cup (D15, D29); team pages
with results; the trip live card.

**Phase 7 — Launch and cutover.** Spec: `LAUNCH.md` (Fable reviews the move).
- **The rename to Put Me Down For:** app name, icons, the favicon from the P, the email sender,
  auth emails and reset pages in the new project. No bbmi.app redirect: people re-add the app.
- **The move script, part 2:** games, competitions, trips, money, lodging photos and login
  accounts (everyone signs in again); recompute every moved result and compare it with v1 (the
  BBMI replay, #419); rehearse the whole move end to end.
- **Cutover:** a quiet week with no trip or game in progress; run the move; check BBMI and
  Clemson in the new app; send everyone the new link to re-add the app; a banner on bbmi.app
  points to the new app (the one v1 change) for a few weeks, then v1 is turned off.
- Zach: buy the domains; a trademark search.

**Later (after launch).** Joined stages: a season, then playoffs, released as its own milestone
(D25); start from a previous trip or cup (Zach, 16 Nov: "reuse parts of a previous trip? Same
crew? Are the teams the same too?"); moving games between crews; leagues; open crews and pools
(D14); the TV board; join with a code; judged events; crew photos (J7); Google profile photos;
pins in the desktop rail (see below); the past-trip recap (see below); the feature ideas kept as GitHub issues.

### Desktop rail: events under their crew (decided 2026-11-08)
A crew in the rail always opens its crew page. While a trip or competition is live or about
to start, it gets its own indented line under its crew ("BBMI 2027 · LIVE"), one click to it.
It appears and drops off on its own (a few days after it ends, once money is settled). On the
event, its line is active and the crew is bold as its parent. No "pin to rail" prompt.
Later, maybe: a quiet pin icon for things the app can't know you care about (a league, a
series); desktop only, since the phone has no rail and Home already sorts by urgency.

### Past trips are a recap, not empty tabs (end of the list)
A finished trip shouldn't open as the live trip with Agenda, Lodging, Money and People tabs
that are mostly empty (most past trips today have only competitions and people). It becomes
one page of a few panels, no tabs:
- **The result** — who won the cup, final score, standouts.
- **The games** — kept in full: every competition and game, with links into each.
- **Who came** — faces and names.
- **Where and when** — one line (from lodging, if it was entered).
- **Money** — "all settled", only if money was used.
A panel with no data doesn't show. The crew page's Events list and Events → Past link here.

### Home: the rules (decided 2026-11-12, prototype row 1; brought up to date 2026-12-19 from p-Home)
Always this order; a section shows only when it has something:
- **CURRENT** (was Live now, Zach 11 Dec): what's happening now in games you're in: live games with their scores and the
  Live badge, then games ready for play. An event you're in that's on today is one card (a trip, with your match inside).
  A competition opens the competition, never a game in it (D35 (5)). With nothing on, it stays and says All quiet (p-HomeSunday, d-HomeQuiet; Zach, 19 Dec): the one section that shows empty.
  **Live on a card (Zach, 27 Dec; p-Home, p-HomeLiveCup, p-HomeLiveTrip, d-Home):** the right side says when. A live game
  has the Live badge at the top right, on its name's line, and the standings under the name with the full width: "Mom 138 ·
  Zach 112 · Dad 97", as many as fit, best first, then "· 2 more" (was "112 pts thru 7"; golf keeps "2 UP thru 13"). A trip
  or a cup has no Live badge: its date goes in the same red badge, dot and all, where the date always sits, only while a game
  in it is being scored. Otherwise the date is plain, even while the event is on. To a screen reader the red date says Live
  too. Home only: inside a cup, a live game's row keeps the badge before its second line.
- **COMING UP**: the next 2 dated events.
- **RECENT** (replaces Play again): the last 3 finished games, newest first, each its own row, even with the same
  name and the same people (Zach, 27 Dec; was one row per group):
  the game, its crew under it in Quiet (no second line without a crew), and the date. No score (Zach, 8 Dec). Tapping one
  opens the finished game, whose one button is Play again. Live games don't repeat here. "All your games ›" in the header.
- **Starters** (+ Keep score, + Plan a trip): only while nothing is Current or Coming up and there are fewer than 3 recent games.
- **Not on Home:** **Your move** is retired (Zach, 8 Dec; D35 (3)): anything waiting on you is a dot on Crews or Events,
  leading to where you act. **Going on** is retired: a series lives on Events and its crew's page (Zach, 15 Dec); leagues are later.
  A no-crew game's "make a crew?" ask is on its finished page (p-NoCrewNew).
A first game and a busy week are the same Home; there is no separate new-user mode.

### Already built: carry it over, never re-spec it (checked against main @ bbc3bcc)
Prototype boards titled **Exists ·** stand in for these. Specs reference the component and say
only what changes around it. Under the rebuild (D19) the screens move as they are; the data
access under them is rewritten for the new schema, so a spec names the component and the new
procedure it reads from.

| Area | What exists today |
|---|---|
| Trip planning | Trip tabs (Home, Crew, Lodging, Agenda, Receipts); destination ideas, voting and lock (`IdeaZonePanel`); date poll; setup guide (`FreshTripGuide`); lodging; agenda (`ScheduleTab`) and the read-only itinerary; quick-info tiles; receipts and splits |
| Trip people | Crew tab roster; roles Owner / Organizer / Member; name-only (ghost) crew; email invites and invite blast; the `/invite` page with invite links and spent-link handling |
| News | `NewsPanel`, composer, rich text, notifications |
| Competitions | The starting-point picker ("What are you playing?", tiles with `StartingPointArt`, Build your own) and its review; the Head-to-Head Cup / Tournament chooser; `TeamsPanel` (up to 8 teams, colors); the competition board (`CompetitionFace`, hero, leaderboard, games panel, clinch celebration, podium, side games) |
| Golf | Quick Games (setup sheet, `CoursePicker`, handicaps, side bets and settlement, finish screens); trip golf games (stroke, match, skins, rack-n-stack, scramble); `ScoreEntryView` + keypad; `StandardGrid` / `ScorecardSheet` |

**What the specs do cover (new):** crews as the container (data, pages, people, look);
+ / Home / tabs / desktop shell; How to score, Who's playing, the everyday score sheet shell and
the finished-game screen; Your games and You; Events; crew-scoped competition creation (the
picker's new "For which crew?" step and the standalone wiring); trips belonging to crews (who
joins the crew, ‹ Home); team pages with results; the scale work; the move. Renames happen at every layer at once in the new schema (the database speaks the code's language): Owner → Admin, Helper never exists, delegate → organizer, Circle → Crew, Cup and Tournament as types → stages (D21, D25).

### Spec list
1. ~~`SCALE_AUDIT.md`~~, ~~`DATA_MOVE_AUDIT.md`~~, ~~`REACHABILITY_AUDIT.md`~~ — Phase 0.5, merged
2. `CREWS_FOUNDATION.md` — Phase 1 (Fable designs the schema and RLS)
3. `GAME_LOOP.md` — Phase 2 (may split: start · sheet & game over · Your games & sign-up)
4. `CREW_PAGES.md` — Phase 3
5. `HOME_AND_NAV.md` — Phase 4 (incl. desktop shell, course library, pushes, admin page)
6. `COMPETITIONS_STANDALONE.md` — Phase 5
7. `TRIPS_IN_CREWS.md` — Phase 6 (may split; the Itinerary's brief is `ITINERARY_REDESIGN.md`)
8. `LAUNCH.md` — Phase 7 (the rename, the move, the cutover)

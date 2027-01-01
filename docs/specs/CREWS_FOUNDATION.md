# CREWS_FOUNDATION.md: Phase 1, the foundation

_**Draft 11, 21 Dec 2026 (P1-06).** Draft 2 was the Fable schema and RLS pass; an independent Fable review then
attacked it on a scratch database and found it not ready to build from. Draft 3 fixed what that review found
(Appendix B15 lists it), added a check and a mutant for each, and added rows 33 to 48 to section 16 and items 18
to 27 to section 17. The review's second pass closed all twelve and found four more; draft 4 fixed those
(B15, item 7; rows 29, 31, 37 and 40; item 25). Its third pass found the credited roster could still be frozen
early; draft 5 closes that (B15, item 8; row 40; section 5's table; item 28). Its fourth pass found one more door, through
the corrections flag; draft 6 closes it (row 40's door 3; items 28 and 29). Draft 7 applies Zach's rulings of 20 Dec on
section 17's items 1, 2, 3, 9, 10, 14 and 27: the Teams model for admins, no link at sign-up, taking a game out of
your own history, only admins invite, anyone on a trip starts a game there, your own name (rows 49 to 54). Draft 8
applies D45 as amended (an invite is to the crew only; items 6, 8, 20 and 33 ruled) and fixes the four findings
of the review of draft 7 (Appendix B15, item 10; items 36 and 37). Draft 9 fixes the review of draft 8: a
signal between a function and a trigger is now a row no login can write, never a transaction setting
(Appendix B1 and B15, item 11; rows 14 and 55). **Draft 10 applies D46 (Zach, 21 Dec): there is no name-only
person in a crew.** A crew's people have an email (members and invited people); a name belongs to one game, or
to one competition's Who's in (`competition_names`). The admin merge, taking a game out of your history and the
placeholder state are retired (rows 20, 21, 54; items 2, 3, 31, 32, 36, 37). Draft 11 closes the four low
findings of the review of draft 10 (row 62; items 41 and 46; Appendix B15, item 13). Draft 1 (P1-05) was written by Opus 5.5 from the
decisions log (`docs/design/REDESIGN_PLAN.md`, D1 to D44), `SCALE_AUDIT.md`, `DATA_MOVE_AUDIT.md`, the Rebuild
Board's Phase 1 items and the live v1 schema (read-only, 20 Dec: 51 tables). This pass turns sections 3 to 9
into a design, answers section 15, and adds section 16 (the guard tests), section 17 (for Zach) and Appendices B
and C. The SQL is `CREWS_FOUNDATION_SCHEMA.md` (Appendix B); it was run on a scratch PostgreSQL 16, not on
Supabase (B15 says what that covers). **Next:** Zach approves (P1-07). Nothing here is
built until then._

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
| People, and names | D20 (corrected), D23, D37, D38, D40, D45 (4), **D46** (which retires D22 and D45 (2), (3)) |
| Containers | D3, D4, D11, D25, D29 (1), D31, D34, D36, D41 |
| Who sees what | D13, D36, D44, D45 (1), (5) to (8) |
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

| Table | Holds | Key points |
|---|---|---|
| `accounts` | One row per login: display name and face | `id` = `auth.users.id`, `ON DELETE CASCADE`. Readable by people who share a crew with it. Email lives only on `auth.users` (D16) |
| `account_settings` | Notification preferences | Its owner only |
| `app_admins` | The app-admin flag (X9, P1-23) | A row, not a column, so no account can write its own. Set by hand; read by the admin page |
| `people` | One row per person per crew: `crew_id` (NOT NULL), `account_id` (nullable), `name` in this crew, `state`, `role` | An account in three crews is three rows; at most one row per account per crew |
| `person_contacts` | An invited person's email | Its crew's admins only (question 1, section 15) |

SQL: Appendix B, B2 and B3.

- **The crew is people with an email** (D46): members, who have signed up, and invited people, who have a
  name and an email and haven't. Invited and not signing up are the same thing: Dad is invited, never signs
  up, and is still in the crew, on every trip and in every cup, with his results building up on his person.
  The day he taps Join the login goes onto that same person, so they are already his. **There is no
  name-only person in a crew.** Someone with no email plays as a name, in one competition or one game
  (section 4).
- **States** (a stored name, D42), held true by CHECKs and one commit-time trigger:

  | State | Login | Email | Means |
  |---|---|---|---|
  | `member` | yes | on `auth.users` | in the crew, signed up |
  | `pending` | no | in `person_contacts`, always | invited, not signed up: "pending invite" until `invited_at` is set, then "invited Dec 17" (D37). In the crew: on trips, in competitions, in games |
  | `suggested` | either | in `person_contacts` unless they have a login | a member suggested them (with an email), or they asked to join from the crew link (D21, D28 (4)). Sees nothing, and plays in nothing but a trip's list, until an admin approves; dropped if declined |
  | `former` | no | no | left, was removed, or deleted their login: kept by name on their old results (`left_at`). History; nobody creates one, and they can be added to nothing new until an admin invites them back (021). The one exception is the move, which brings v1's guests with no email over as `former` (section 12) |

  Only `member` grants anything.
- **How a person arrives:** `add_person(crew, name, email)` by an admin (invited); `invite_past_member(person, email)`, the same
  person again (021); `suggest_person(crew,
  name, email)` by any member (Suggested, then `review_suggested`); the crew link; `create_crew`. No client
  can insert a `people` row, and an invited person's email can be corrected by an admin (D46 (6)) but not
  removed: `keep_email` refuses, at commit, an invited or login-less Suggested person with no email, for
  every role.
- **One person per address in a crew, and members never learn whose address is here** (D16). An admin's add,
  an admin's correction and an approval are refused, in words, when the address is already someone in the
  crew: an invited person's, or a member's sign-in address (read from `auth.users`; it doesn't say whose). A
  member's suggestion is **never** refused for that: it goes through, and the admin is told on approving.
  A bad address is refused in words too.
- **Inviting** (migration 002): `person_invite(person)` gives the person's live link or makes one. A
  copied link is not a sending: only the worker records one (below). Correcting the email revokes
  the link that went to the old address and sets them back to "pending invite".
- **Emailing an invite** (P1-37, migration 007; Zach, 26 Dec): our server asks (`queue_invites`, service role only, so
  a preview, which shares the database and has no such key, can't), and the worker sends. **Once a day per address per
  crew**, by the address and not the person, so changing an email back and forth or removing and adding someone doesn't
  get round it; **50 a day per admin**; a send that failed counts for neither. The day is the last 24 hours. **The
  inviter's note is plain text, 500 characters, with no web link**, and a refusal names the bit that reads as one. The
  worker reads the address and the link as it sends (`invite_to_send`) and sends nothing to someone who joined, was
  removed or had their email corrected, or for a crew that was archived or deleted. It records how it went
  (`end_invite_send`): only an email that was sent makes someone "invited Dec 17"; copying a link doesn't.
  `person_contacts.send_state` is `sending` or `failed`, for admins. The mail service's daily limit waits
  (`postpone_event`) without using up a try. **No name in the email can become a link:** crew, inviter and member
  names are taken apart where a mail app would link them ("evil. com") and shortened, in the subject, the HTML and the
  plain text (`nameInEmail`).
- **The invite rules** (P3-07, migration 019; `CREW_PAGES.md` section 5): an address that said stop isn't emailed by any
  crew, checked at a save and again before each send, by a keyed hash that only our server can make. **No hash, no words to
  send.** Three a day to one address across every crew. A refused address sets `person_contacts.failed_at`, for admins; any
  other failure doesn't. Someone with the invited email confirmed can join or decline in the app. The email names nobody
  but the inviter.
- **A name typed at game time is not a person** (D37): a `game_players` row with a `name` and no `person_id`.
  No access, never carries over.
- **Leaving, being removed, and deleting a login** (D16, D20 corrected, D46 (2)): `remove_person`. A member's
  login comes off their row and they become `former`, by name on their results; everything that login could
  see or do in the crew ends with that write, because every grant is found through a person row (section 5).
  An invited person with results becomes `former` the same way, their email gone. An invited or Suggested
  person with no results is deleted: that is how an admin removes a wrong or duplicate entry (D46 (6)).
- **Deleting an account** (D50; migration 004) leaves each crew exactly as `remove_person` does (one function,
  `private.person_leaves`), except that a trip or competition only they organized passes on instead of refusing.
  Someone still waiting for approval leaves no row. A crew's only admin is refused, unless the crew is deleted. A
  no-crew game with another account in it passes to the one in it longest; the others go. `my_deletion()` says all of
  this to the caller beforehand. The delete itself is Supabase's admin API, on our server.
- **Taken off a trip or out of Who's in, or leaving the crew** (D49, #1745; the seats are built, migration 003,
  and coming off the team is P5-02's): seats and results
  in played games stay on their name and their team keeps those points; seats in unplayed games are removed,
  and they come off their team from then on. Never a placeholder.
- **Retired by D46:** the admin merge (`merge_people`, D22), taking a game out of your own history
  (`leave_game`, `people.split_from`, D45 (3)), and the `placeholder` state with its email trigger. Moving
  results from a name, or from a wrong entry, onto a crew member is Later (D46 (9)).
- **Your own name:** a member edits their own `name` in a crew, and nothing else on their row; admins edit
  anyone's name and role.
- **Joining** (D38): `accept_invite(token)` is the only thing that puts a login on a person who already
  exists. Signing up links nothing by email. The crew link (`request_to_join`) makes a new Suggested person an
  admin approves. **If the address they sign in with was also invited, they are one person:** approving fills in
  the invited one, and the invite still works while they wait. **An invite is to the crew and nothing inside it** (D45 (4)): joining invites to no trip,
  and a draft trip row stays a draft until that trip's organizer invites them in the app. A deleted crew can't be joined; a crew link honours its expiry and limit.
- **Nothing is found by email, by a login.** D37's `checkEmail` says only yes or no: `email_has_account(asker,
  crew, email)`, which only the service role can run, for an admin of that crew, 60 times an hour per login. Its
  twin for someone making a crew from their own game, `email_has_account_for_game(asker, game, email)`, shares the sixty, and so does
  `email_has_account_for_new_crew(asker, email)`, for a crew with no game (P3-02). The
  address is on `auth.users`. A preview without the service key can't answer, and adding someone never needs it.

---

## 4. Containers

SQL: Appendix B, B3 to B8.

### Crews (`crews`; membership is `people`)

- The table is `crews` (the database speaks the code's word; this overrides D1's "code keeps circles").
- `name`, `color` (a crew color name, default `default`), `mark` (a crew mark name, default `pmdf`),
  `join_policy` (`invite_only`; `open` is in the set and never written, D14), `archived_at`, `deleted_at`.
- **Archived** (D16): readable; nothing new can be started in it (`my_active_crew_ids()`).
- **Deleted** (D16, D27 (7)): invisible to everyone but its admins, who can bring it back by clearing
  `deleted_at`. The time is the database's: a client sets or clears the column and never chooses its value.
  A `crew_purge` event is queued 30 days out, keyed by the crew and the moment, so delete, restore, delete
  queues two and the first does nothing. The worker's `purge_crew` deletes only a crew that is deleted now and
  has been for 30 days: its games first, then the crew and everything under it.
- **A crew that loses its last member is deleted** (ruled, D46): the same soft delete, by trigger, purged
  30 days later. From 021 that comes only from deleting an account: nobody would be left to bring it back, so the last one in it
  can't leave, and deletes the crew instead.
  **Delete everything now** is `delete_crew_now`, an admin's explicit call, for a crew that is deleted already (018).
  It ends the 30 days there and then: no admin sees the crew or brings it back, and the purge is due at once.
  **`purge_crew` deletes 200 games a call** and queues the next, until there are none; then the crew. In one go a
  large crew passed the 8 seconds any call gets, the worker's too. So a crew can be half gone, and four things hold: once its
  30 days are over nobody brings it back, our server included; what a call deletes and the next one are saved together, and one
  given up on is tried again a day later; two at once take turns; and a purge sends no live messages, since nobody can see
  those games.
- **Archived** (018): nobody new gets in, by any way, and nothing starts in it; what was on is played to the end. Its time
  is the database's too. An archived or deleted crew keeps its name, color and icon until it's brought back.
- Made by `create_crew`, which makes the crew and its first admin together.

### Trips (`trips`, `trip_people`, `trip_organizers`)

- `crew_id` NOT NULL (D4). `trip_people` carries `crew_id` so two composite keys hold "everyone on a trip is a
  person of its crew".
- **Only the trip's people see the trip** (D44), its games and its competition included. **That holds for the
  crew's admins too** (the Teams model, ruled 20 Dec: a crew is a team, a trip or competition a private
  channel). An admin who isn't on a trip sees it only in the admin's list (`crew_events`: its name, dates,
  organizers and how many are on it, with the names when she opens it: `crew_event_people`) and can delete it there under the same rule as its organizers. A trip person with no
  `invited_at` is a draft and can't see it yet (D27 (5)).
- Made by `create_trip` (anyone in the crew, D21): the trip, its maker as its first person and first organizer.
  Deleted by `delete_trip` (its organizers, or any admin of the crew), which refuses once a game on it has
  a result. No client has DELETE on `trips`.
- **Anyone on the trip** (invited) **can start a Just for fun game on it** and runs that game (ruled 20 Dec).
  A game in the trip's competition is added by the competition's organizers.
- **A trip is crew people only** (D46 (3)): no email, no crew, no trip. To bring someone in, a member
  suggests them to the crew with their email, an admin approves, and the organizer adds them to the trip.
  Someone with no email can still play in the trip's competition, as a name in its Who's in, or in a Just for
  fun game as a typed name. Trip names (so votes and receipt splits count them) are Later (D46 (9)).
- A Suggested person can wait on a trip (D21). Someone who left the crew can't be added to one.
- `trip_organizers` hangs off `trip_people`'s key, so an organizer taken off the trip stops being one.
- Trip mode is derived (D31); nothing stored. `trips.crew_id` doesn't change in Phase 1; switching a trip's
  crew (D29 (3)) is a Phase 6 function.
- Phase 1 holds the columns access and Home need (`name`, `destination`, the dates, `entry_policy`). Planning
  columns arrive with Phase 6.

### Competitions (`competitions`, `competition_stages`, `competition_people`, `competition_names`, `competition_organizers`, `teams`, `team_members`, `competition_standings`)

- `crew_id` NOT NULL (D29 (1)). `trip_id` nullable, unique where not null (one per trip).
- **Kind** is what was started: `cup`, `series`, `bracket` (in the set, not offered, Later-26). **How it is
  scored is the stage's kind**: `head_to_head`, `standings`, `bracket`, `series`. A cup's head to head or
  standings is its stage. A trigger pairs them (a series is a series stage, a bracket is bracket stages, a cup
  starts head to head or on standings) and holds a stage's kind once a game in it has a score (D29 (6)).
  `create_competition` refuses `bracket` (not offered). No Game Series on a trip, by CHECK (D34 (4)).
- **Ordered stages from day one** (D25, P1-32): `create_competition` writes one; nothing stops a second. Every
  competition game names its stage.
- **Who's in** (D36, D46 (4)) is crew people and names.
  - **People:** `competition_people`, for a competition outside a trip. A trip's competition takes the
    trip's people, and a direct insert there is refused.
  - **Names:** `competition_names`, one row per name per competition, a trip's competition included. A name
    is someone with no email ("Guy in Green Shirt", someone's 12-year-old). It is not a person: it has no
    login, no crew and no trip, and exists nowhere outside this competition. **Only the competition's
    organizers add one, at any time, play included.** Once there, any game's organizer can seat it in any of
    that competition's games, and it can be put on a team. It can be an entrant in individual standings.
  - **Renamed** by the organizers; unique in the competition, whatever the case. **Removed** by the
    organizers while it has no seat in any game and was on no team when a game finished (its team row goes
    with it). Otherwise it stays, and the refusal says so and says to rename it or take it out of the game.
  - The bar substitute: added to Who's in, put on the team of the player who left, seated in the one game he
    played. The player who left is never credited with it.
- **The link to a trip is one nullable id** (D41). It is set when the competition is made and can only be
  nulled. Nulling it copies the trip's invited people into Who's in (skipping anyone Suggested or since gone
  from the crew, who can't be in a competition) and takes the competition's games off the trip, in
  the same statement, so the same people see the same things and the app writes nothing else.
- **In planning until opened** (D36 (2)): `opened_at`. Before that its people see the tile (the row) and
  nothing inside; anyone with a job in it (an organizer, a captain, a game's organizer), and an admin who is
  one of its people, see inside. An admin who is not one of its people sees it only in `crew_events`. One rule for every competition, a trip's included.
- Teams belong to one competition (D23); one team per color (a team color name). Captains are a flag on
  `team_members`, and a captain is a person. A team member is a person or one of the competition's names;
  an organizer and a person in Who's in are current people of the competition's crew (a member or an
  invited person; not Suggested, not gone); a team is picked from Who's in.
- A competition with one game is legal; nothing counts games (D41).
- Any member of the crew can start one and becomes its organizer (ruled 20 Dec).
- Deleted only by `delete_competition` (its organizers, or any admin of the crew), which refuses once any
  game in it has a result: that one is canceled (D10).

### Games (`games`, `game_players`, `game_organizers`, `play_groups`, `game_matches`, the score tables)

- **A game's home** (D3, D41): no crew (it belongs to one login, `owner_account_id`), a crew, a trip of that
  crew, or a competition of that crew. Composite keys hold the trip and the competition to the game's crew; a
  trigger holds a game and its competition to the same trip, or to none. **Just for fun** is a trip or crew
  game with no `competition_id`: derived.
- A new trip game counts by default; that is Add a game's choice, never where it was started (D41). Moving a
  game in or out of a competition, or to another stage, needs that competition's organizer, stops once the
  game has a result, and is refused while a player isn't one of the competition's people.
- **Deleted by `delete_game`.** With no result: whoever runs it. With a result: whoever runs it outside a
  competition (the finished game's Delete this game); inside one, the competition's organizers. No client has
  DELETE on `games`.
- **Seats, not people, carry the scores.** Every score, match side, skin and result points at a
  `game_players` row. A seat is exactly one of three things (D37, D46 (4), (5)):
  - a person of the game's crew (a member or an invited person), on the game's trip or in its competition;
  - one of the game's competition's names, **in a competition game only**;
  - a name typed on this game, **outside a competition only**. A competition's games take no typed-in
    names, so every format sees the same kind of seat.
  A seat's team is one of its game's competition's teams. A game with a typed name can't move into a
  competition, and a game with a competition's name seated can't move out. When an unplayed competition on a
  trip is deleted, a name seated in one of the trip's games stays with that game as its own typed name.
- **No person id inside JSON, and no typed id without a foreign key.** v1's `side_a` / `side_b` JSON,
  `participant_id` + `participant_type`, `entity_id` + `entity_type` and the `credited_roster` map are
  foreign-key columns here, with a CHECK that exactly one is set (v1's #595, #956).
- Score storage keeps today's two shapes (CLAUDE.md #27): `score_entries` and `match_hole_outcomes`, plus
  `skins_hole_outcomes`.
- `game_organizers` replaces v1's `game_delegates` (D21). Whoever starts a game organizes it, by trigger.
- `game_type_id` is one of the ten ids, or null for "Not sure yet" in a competition (D34 (1)).

**The carried engine sees player ids where v1 passed user ids.** The pure modules take ids as opaque strings,
so they are unchanged; the data access maps "me" to my player row. Phase 0 checks every screen that compares
a participant id with the signed-in user.

---

## 5. Roles and authority

SQL: Appendix B, B10 (helpers) and B11 (policies).

- **Crew roles:** `admin`, `member` (D21). Several admins; a constraint trigger, checked at commit, refuses
  any write that would leave a crew with members and no admin (D16). It binds the service role too, and two
  admins going at the same moment (the second waits for the first).
- **An invited person can be made an admin** (D47 (2)). It counts once they join with the email that was invited;
  joining with another email, they are a member.
- **Organizer** is a job on one thing (D21, D41), one table per thing (question 3, section 15).
- **A trip or competition keeps an organizer** (D47 (1)): one who has joined and is still one of its people. The
  last can't step down, come off it or leave the crew until they make someone else an organizer
  (`last_organizer`, with its name in DETAIL). Taken off by someone else, or their login deleted: whoever has been
  on it longest takes over. One that is over holds nobody back and passes on the same way. With nobody else on it
  who has joined, the last may go, and an admin can delete it.
- **Captains** are per team. A captain can rename their team (name, short name, color), reorder it, add someone
  from Who's in who is on no team, and take someone off (never themselves), the last two before results (D48, #1746;
  built with P5-02).

| Act | Who |
|---|---|
| Run the crew: add people (a name and an email), correct an invited person's email, invite, approve Suggested, remove, edit anyone's name or role, archive, delete | its admins |
| In a trip or competition they are one of the people of: everything its organizers can | the admins (D21) |
| In a trip or competition they are **not** in: see it in the admin's list (name, kind, dates, status, organizers, who is in it), and delete it if nothing in it has a result. Nothing else (the Teams model, ruled 20 Dec) | the admins |
| Edit your own name in the crew | any member |
| Suggest a person | any member |
| Start a crew game, a trip, a crew competition, and so organize it (the starter is its first organizer, by trigger) | any member of a crew that isn't archived |
| Run a crew game that isn't on a trip or in a competition | its organizers (whoever started it, and anyone they add), and the crew's admins |
| Start a Just for fun game on a trip | anyone on the trip (invited) |
| Run a trip (its details, its people, its organizers), make its competition, delete it while nothing on it has a result | the trip's organizers |
| Run a competition (settings, stages, Who's in, teams, organizers, opening it), add a game to it, move a game in, out or between stages, re-credit, delete a played game in it | the competition's organizers |
| Run a game (settings, players, groups, matches, results, its organizers), delete it while it has no result or isn't in a competition | the game's organizers, and its competition's |
| Add a name to a competition's Who's in, rename it, remove it | the competition's organizers only (D46 (4)), at any time |
| Seat a name from Who's in in a game of that competition | that game's organizers, and the competition's |
| Put a name on a team | the competition's organizers |
| Suggest a person to the crew, with their email | any member |
| Enter a score | section 6, "Who may score" |
| A no-crew game | the login it belongs to (when that login is deleted, D50 says who is next) |

**Every grant is found through a person row, and checks that the person is still one of the thing's people**
(CLAUDE.md #30):

- A job row (organizer, captain, player) names a person. The helper resolves the person to the caller through
  `my_people()`, which admits only `state = 'member'` rows carrying the caller's login. Leaving the crew takes
  the login off the row, so every job row stops granting in that write, whether or not anything cleans it up.
- A job inside a trip or competition also needs the caller to still be one of its people:
  `can_manage_game_row` requires the game to still be visible to its organizer, `can_manage_competition` and
  `is_team_captain` require the competition to still be the caller's, and `trip_organizers` cannot outlive its
  `trip_people` row.

**Helpers answer about the caller** (CLAUDE.md #28). All live in `private`, which the Data API does not
expose. None takes a container id and answers a fact about the container: each answers "may the caller", and
returns false or nothing for a container the caller has no part in. `invite_preview(token)` is the one
function `anon` can call; its argument is a secret, not an id. The app's server asks through
`my_access(kind, id)`: the same helpers, for the caller, so the rules are written once.

**Who writes what nobody types.** A policy can say who may write a row; it can't stop them writing a false
value. So each derived value has one writer, and it isn't the client:

| Value | Writer |
|---|---|
| Who entered a score (`submitted_by`, `submitted_at`) | a trigger, from the caller |
| `started_at`, and the first score taking a pending game live | triggers (v1 flipped the status from the server with the service role, which a preview doesn't have) |
| The credited roster and `credited_at` (rulings 15 to 17) | a trigger, **only when the game's status becomes `complete`**: the competition's teams are copied then, and results written earlier get their team then. Writing a result row stamps nothing. **The stamp is undone only for a game that was never really finished:** not complete, corrections not open, and blank (no score, outcome, match result or result row). A correction is none of those (v1's lifecycle keeps a correcting game `complete` with `corrections_open` true, and it has scores), so a trade followed by a correction still credits through the original roster. No client calls a stamp or writes `credited_at` |
| A result's `credited_team_id` | a trigger, from the credited roster; afterwards only the re-credit function (Appendix C) |
| A re-credit row | the re-credit function; no client INSERT; its key ties the game to that competition |
| A game's results and a match's status, result and margin | **whoever runs the game** (finish, corrections, a config change), as in v1's policies. A plain player's score writes neither: the live strip is computed on the phone from the scores (CLAUDE.md #8), and the stored result is written at finish. Unconfirmed: whether any v1 path recomputes stored match rows on a plain player's score (CLAUDE.md #9 and #27 read differently); Phase 0 checks, and if one does, it becomes a queued event for the worker, never a wider policy |
| Standings | the worker (section 8) |
| A crew's `deleted_at` time | a trigger |

**How a function tells a trigger "this statement is mine".** Three triggers let through, for one statement,
what they otherwise refuse (`delete_competition` moving its games out and handing them its names, a detach
taking games off the trip, the database setting a credited team). The signal is a row in
`private.signals`, keyed by the transaction, which no client can read or write; the trigger asks
`private.signaled(kind, id)`. Never a transaction setting: one that was never set reads NULL, which once
switched a check off on every fresh connection, and any login can call `set_config`.

**Two things a policy cannot say, so a trigger does** (CLAUDE.md #26):

- A `WITH CHECK` sees one row. It cannot tell that `competition_id` or `stage_id` changed, so
  `game_home_guard` asks the organizers of the competition the game leaves and the one it joins.
- A grant can't hold a key still on the score tables, because PostgREST's upsert needs UPDATE on every column
  it sends. `keep_keys` refuses a change to `id`, `game_id` and the natural key.
- A helper that looks a row up by id reads the row as it was before the UPDATE. `games_update` therefore
  passes the row's own columns to `can_manage_game_row`.

Columns that decide access (`crew_id` everywhere, a person's `account_id` and `state`, a game's `trip_id` and
`owner_account_id`) are in no client UPDATE grant; they change only inside the functions of B14. The two that a
client may change, a competition's `trip_id` (to null) and a game's `competition_id`, are held by the triggers
above.

---

## 6. Who sees what (D13, D36, D44; P1-14, P1-15)

**One rule:** you see a thing if you are one of the people of the container it belongs to.

| Thing | Seen by |
|---|---|
| A crew, its people | its members |
| A crew game (no trip, no competition) | the crew (D13) |
| A trip, and its Just for fun games | the trip's people who have been invited (D44, D27 (5)); its organizers |
| A competition's tile | its people: Who's in, or the trip's people (D36) |
| Inside a competition (stages, teams, standings, games) | the same people once it is opened; before that, whoever has a job in it (D36 (2)) |
| A game with no crew | the login it belongs to |
| The admin's list: every trip and competition in the crew, by name, kind, dates, status, organizers and who is in it | the crew's admins, whether or not they are in it. They see nothing inside one they aren't in |

**How it is answered** (SCALE_AUDIT fix 1):

- **A read asks `private.visible_game_ids()`.** `games` and every game-scoped table have the same SELECT
  policy: `game_id IN (SELECT private.visible_game_ids())`. It runs once per statement and returns a set of
  ids; score rows are filtered against the set. Nothing runs per score row **on a read**.
- **A write asks `private.can_see_game(id)`**, by key. A write policy runs for each row it touches, so it must
  not enumerate (run per row, the set made a 288-score delete take 921 ms in a 5,003-game crew). `can_score`,
  `can_manage_game` and `can_listen` use the point check; a write still costs a function per row, about 0.1 ms,
  and no longer grows with the crew (B15).
- **The rule is therefore written twice, and a guard holds the two equal:** for every seeded login and every
  game, `can_see_game(id)` equals `id IN visible_game_ids()` (section 16, row 33), with a mutant on each side.
- **It starts from the caller's membership rows.** Four arms that cannot overlap (a competition's games, a
  trip's other games, a crew's games, a login's own no-crew games), each reaching `games` through its own
  partial index. No arm scans `games`.
- **What it costs:** one enumeration per statement, as long as the list of games the caller can see. Measured
  on a scratch database at 20,008 games: 0.5 to 0.6 ms for a 408-game crew (Appendix B, B15). It grows with a
  crew's history; section 13 measures it at the seeded volume, and if it shows there, that is a discussion.
- **Read rules and write rules are separate** (P1-15). No `FOR ALL` policy anywhere.
- Every UPDATE policy states its own `WITH CHECK` (CLAUDE.md #26).

**Who may score** (`private.can_score`, asked on a write): scoring is on, the game isn't canceled, and it
isn't complete unless corrections are open; the caller can see the game; and one of: they run the game; the competition's or trip's
`entry_policy` is `open` (D28 (6)); or the game is a score sheet game (`games.sheet`) outside both and they have a seat in
it, so everyone playing keeps score for everyone (Zach, 27 Dec; `20261227200000_013_seat_scores.sql`); or, locked, the unit
is their own: their own row, their match, their group (v1's `can_score_unit`, re-expressed on players). A crew member
without a seat scores nothing. In stroke play outside both, a player's own unit is anyone in their group, or everyone when
nobody is in a group (Zach, 27 Dec; `20261227220000_014_golf.sql`). This is only about
scores: finishing, settings, removing players and deleting are still for whoever runs the game.

**Done when** (from SCALE_AUDIT fix 1): `EXPLAIN ANALYZE` of the hot reads as a member shows no sub-plan looping
per score row and no sequential scan of `games`; a member's read is within 2x of the same read without RLS plus
one membership lookup.

---

## 7. Stored choices are names (D42; CLAUDE.md rebuild rule 9)

Every enumerated value is stored as a name, checked by a CHECK over its set, and listed once in a code library as
a `const` array (the type, the CHECK and every `Record` keyed by it come from that one list). The sets the
baseline holds:

| Set | Column | Names | Library |
|---|---|---|---|
| Crew role | `people.role` | admin, member | roles module |
| Person state | `people.state` | member, pending, suggested, former | people module |
| Crew color | `crews.color` | red, orange, ochre, lime, green, blue, purple, pink, default | `BRAND_TOKENS.md` section 4 |
| Crew mark | `crews.mark` | pmdf, and the 42 `ds.CREW_MARKS` names | marks module |
| Person mark | `accounts.avatar_mark` | the 93 names in `docs/design/marks/person` | marks module |
| Team color | `teams.color` | red, orange, yellow, lime, green, blue, purple, pink | `BRAND_TOKENS.md` section 3 |
| Join policy | `crews.join_policy` | invite_only, open | crews module |
| Entry policy | `trips.entry_policy`, `competitions.entry_policy` | locked, open | roles module |
| Competition kind | `competitions.kind` | cup, series, bracket | competitions module |
| Stage kind | `competition_stages.kind` | head_to_head, standings, bracket, series | competitions module |
| Competition status | `competitions.status` | upcoming, active, completed, canceled | competitions module |
| Starting point | `competitions.starting_point` | team_cup_weekend, golf_week, bar_night_bracket | `startingPoints.ts` |
| Game type | `games.game_type_id` | the ten `gtt_*` ids | `gameTypes.ts` |
| Game status | `games.status` | pending, active, complete, canceled | games module |
| Entry mode | `games.entry_mode` | score, outcome | games module |
| Game format | `games.competition_format` | head_to_head, matches, bracket_se, bracket_de | `configDraft.ts` |
| Match status, result | `game_matches` | pending, active, complete; a_win, b_win, halve | `matchPlay.ts` |
| Hole and skin results | the outcome tables | side_a, side_b, halved; won, tied | engine modules |
| Result value | `game_results.value_kind` | rank, points | engine modules |
| Invite kind | `invites.kind` | person, crew_link | invites module |
| Home item kind | `home_items.kind` | game, competition, trip | home module |
| Event kind, status | `events` | standings_compute, push_send, email_send, crew_purge; queued, claimed, done, dead | events module |

The baseline generates each CHECK from its library, so the SQL in Appendix B is the result, not the source.
v1's `competition_format` also allowed `bracket` and `best_of_n`; whether any code still writes either is
unconfirmed, and Phase 0 checks before the set is fixed. A CHECK whose set must change gets a migration; a
CHECK and its library disagreeing fails a guard test (section 16).

---

## 8. Scale, designed in (SCALE_AUDIT fix list; the scaling note)

The rules every design here is judged by (scaling note, part 1): **idle costs about nothing; cost per open
surface is constant however much someone has; anything that grows with history is paged; know the fan-out term
(writes x viewers).**

SQL: Appendix B, B9 (tables) and B12 (triggers).

| Item | Design | Board |
|---|---|---|
| Started | `games.started_at`. Set by statement-level triggers on the first row of `score_entries`, `match_hole_outcomes` or `skins_hole_outcomes`, by a match result entered by hand, and by finishing (v1's `game_started`, migration 215). Cleared when the last of those rows is deleted, or the last hand-entered match result is cleared, and the game isn't complete. The first score also takes a pending game to `active`. No client can write `started_at`. The pick'em and bracket arms come with their tables (Appendix C) | P1-16 |
| One broadcast per game per statement | Statement-level triggers with a transition table: one `realtime.send` per game per statement, per topic. A statement touching 288 rows sends one message | P1-17 |
| Standings on write | `competition_standings`: one row per team or person per stage. A change to anything they are worked out from queues **one** `standings_compute` event per stage (a unique index on the queued key makes the second a no-op): scores, results, a game's setup (its `setup_version`), the teams and who is on them, the competition's and the stage's rules. The worker computes with the carried engine and calls `write_standings`, naming the event it is for; it replaces the stage's rows and sends them once on the competition's topic. Two computes of one stage never overlap, and a write without its claim is refused. Standings are stale exactly while a compute is queued or claimed; the board shows the stored rows meanwhile. No SQL rollup exists | P1-18 |
| Home index | `home_items`, keyed by account: one row per thing the account is **in** that belongs on Home. A game has a row only when it stands alone (D35 (5)); a competition outside a trip has one per person; a trip has one per invited person. It stores the thing's status and dates; the section (Current, Coming up, Recent) is worked out when read, so a trip starting today needs no write. Written by triggers (question 4), once per statement. Only the accounts whose rows changed are told, never the crew. A deleted crew's rows go, and come back with it | P1-19 |
| Event queue | `events`: recorded by the database in the transaction of the write that caused it (a trigger, or the function doing the write); never by app code with a user's token. The worker claims a bounded batch with `claim_events` (`FOR UPDATE SKIP LOCKED`; a claim older than five minutes is taken again; five attempts, then dead) and ends each with `finish_event`, which puts a failed one back to go again later. A change holds the waiting event until it commits, so a compute never starts without it. Pushes and email are events; `push_send_log` is carried under it | P1-21 |
| Paged lists | Keyset paging on an index that ends in `id`: Members `people (crew_id, state, name, id)`; a crew's games `games (crew_id, status, created_at DESC, id)`; a trip's games `games (trip_id, display_order, id)`; a crew's competitions and trips likewise; Home `home_items (account_id, state, sort_at DESC, thing)`. State is a column in the index, so the filter is in the query | P1-22 |
| Work after a commit | Best-effort by construction (CLAUDE.md). Every `realtime.send` in a trigger is inside a handler that swallows its failure; the queue is written inside the commit, so nothing that must happen is left to after it | all |
| Failed reads | Read through the `rowOrThrow` family before any write (CLAUDE.md) | all |

**The worker** (`src/server/lib/worker.ts`; setup in `docs/ops/WORKER.md`). A request that queued something someone is
waiting for runs it after it responds (`nudgeWorker`, best-effort). The backstop is `pg_cron`, which looks once a minute
and calls `/api/worker` through `pg_net` only when something is due (Zach, 24 Dec; migration 006), so idle costs nothing.
It claims again until nothing is left, because an event waits while another with its key is being worked on. It holds the
service role, so it runs on Production only: a preview queues events and does none of them.
**For P5-04:** `standings_compute` ends with nothing written until the calculation is in. The stages to work out first are
those whose `standings_computed_at` is null; queue one compute for each in P5-04's migration.

**Reading them.** `home.get` takes the reader's own date and makes three short reads of `home_items` side by side: open
games, events not over yet, the last 3 finished games, which are Recent. What goes in Current and Coming up is
`src/lib/home.ts`. Your games (P4) is not a page of `home_items`, which holds only games that stand alone. The other
lists are in `src/server/routers/lists.ts` and `people.list`, all paged by `src/server/lib/keyset.ts`. `people.list`
also searches by any part of a name, counts the matches with its first page, and marks each name someone else in the
crew has too (`sameName`): such a row shows `sameNameLine` under it, "added Dec 26" or "invited Dec 17", and for an
admin an invited person's email (#1559; Zach, 26 Dec). Measured with
5,000 games in one crew: a page of games takes 4 to 7 ms, first page or 4,000 rows down, nearly all of it the access
answer (`visible_game_ids`), which does grow with the games someone can see; Home's reads take under 8 ms each.

**Measured** (P1-19, 24 Dec, local stack): a 200-person competition's change that shows on Home adds about 33 ms and
200 messages. Putting 200 people in at once is 200 messages and about 26 ms; before migration 005 it was 40,600 and
6.6 seconds, because Home was rewritten once per person.

---

## 9. Live updates (D26; P1-33)

SQL: Appendix B, B13.

- **Four private topics**, named by scope and id. The database is the only sender. `realtime.messages` has one
  SELECT policy, `private.can_listen(realtime.topic())`, and no INSERT policy, so no client can send.

  | Topic | Listeners (the same answers as section 6) | Carries |
  |---|---|---|
  | `game:{gameId}` | `visible_game_ids()` | the cells a statement changed (`scores`); match results (`matches`); `refetch` in place of more than 40 cells; the holes and skins a statement changed (`outcomes`), with no cells for more than 40, and as a signal for pick'em and brackets; `results` and `config` as signals; the game's lifecycle (`game`) |
  | `competition:{competitionId}` | `my_open_competition_ids()` | the stage's standings when the worker writes them; a game added, removed, or changing status |
  | `crew:{crewId}` | the crew's members | a crew game added, removed or changing status; `people` as a signal |
  | `account:{accountId}` | that login | `home` as a signal; Home reads itself again. `crew`: a crew they're in changed its name, color, icon, archived or deleted state, with all five, or is `gone` for good (018; its admins only) |

- **A payload carries only what every listener may already read.** The crew topic is the widest audience, so it
  never carries anything from a trip or a competition. Score cells go only to the game's topic. A competition's
  topic carries standings, never cells.
- **A game that moves** (into or out of a competition, or off a trip with it) is `game_removed` on the board
  it left and `game_added` on the one it joined.
- The first score of a pending game is two messages on the game's topic, once: the cells, and the game going
  live.
- **A score sends nothing to the competition's topic.** The board changes when the worker writes standings: once
  per event, not once per viewer or per score (P1-18).
- **Recomputing a match on every score is data, not config.** A `game_matches` UPDATE that changes only status,
  result or margin sends `matches` with the rows; anything else sends `config`. Watchers check `configHash` only
  when the config moved (CLAUDE.md #16).
- A screen joins one shared, ref-counted channel per scope (CLAUDE.md #22); Home joins `account:` and
  the `game:` topic of each game it shows as on, 20 at most, whose scores go straight onto the card (P2-10).
- **The person entering scores still wins** over an incoming update (CLAUDE.md #15): `scores` cells go through
  the one reconcile path with its protected keys.
- **Catching up** is one fetch of the current state on wake or reconnect. A slow backstop poll runs only while
  the screen is open (CLAUDE.md #19, #20); it goes only if a test shows a dead connection is always detected.
- The topic strings are a two-sided contract with the hooks; a test subscribes with a real client (section 16).
- No public topic remains in Phase 1. If one is added it keeps rule #20 (signal only).

**In the app** (P1-33). A screen calls the hook for what it shows (`src/hooks/useLive.ts`) and reads with `LIVE_QUERY`:
`useLiveGame`, `useLiveCrew`, `useLiveHome`; `useLiveCrews`, for a crew's name, color, icon, archiving and deleting, is
around all of them but You and Your games; `useLiveCompetition` hands its messages to the board (Phase 5).
`src/lib/liveChannel.ts` shares and closes the channels; `src/lib/liveUpdates.ts` says what a message does. Scores are
written into the cached `play.get`; everything else reads again, at most once every two seconds. Opening a screen reads
twice: once to show it, and once after joining, for what changed in between. A join that is refused or closed is tried
three more times (after 2, 10 and 30 seconds) and then when the screen is looked at again; supabase-js alone would try a
refused one every ten seconds for as long as the screen is open. v1's `useRealtimeScoreEvents` goes with its screens
(Phase 5).

**How long a join lasts** (measured 24 Dec, local stack): Realtime asks the policy when someone joins and again when their
token is replaced. Someone removed from a crew went on receiving its messages on their old token for as long as we
watched (32 seconds), and was cut off within 1.5 seconds of a new one. A token lasts an hour unless the project says otherwise. The reads
behind the messages are refused at once.

---

## 10. The baseline migration (P1-08)

- **The schema is Appendix B, plus the tables Appendix C marks "in the baseline"**, in Appendix B's order.
- One migration builds the whole schema on an empty database. UUID keys everywhere (D20); every table states its
  grants (CLAUDE.md, "ADD a table → state its grants"); every table enables RLS in the same migration that
  creates it; every view `security_invoker`.
- The production project gives new tables TRUNCATE, REFERENCES, TRIGGER and MAINTAIN by default (read 23 Dec); the
  baseline revokes them, and `roles.sql` gives CI's database the same start. It was created with
  automatic RLS on new `public` tables ON. The automatic RLS is a backstop that fails closed; the migrations never
  rely on it, because CI's database doesn't have it. A guard test fails any `public` table without RLS enabled, so
  the backstop never has to fire.
- The 228 v1 migrations are in `supabase/migrations/_archive/v1` and are not replayed. CI replays the
  baseline from zero on every run, as today (#636).
- The guards that still apply: `src/__tests__/db/catalogue.guard.test.ts` (replacing v1's grant and view guards), the
  local test database guard (`assertLocalTestDatabase.ts`), the split env loader.
- **Tests that need v1's tables or screens are parked** in `src/__tests__/parkedTests.ts` (Zach, 23 Dec). A test comes
  off the list when its code is carried over, or is deleted with a reason, and the list only shrinks. It is split by
  phase: v1's trip, cup and chat screens leave `main` with the phase that rebuilds each, and their tests with them,
  so **a phase's gate needs only its own part empty** (Zach, 24 Dec). The app on `main` doesn't work end to end
  until Phase 6.
- A seed for local work and the four shared test users, rebuilt for the new model. Folded issues: #1377, #1540,
  #1552, #549 (test isolation and retries).
- Every FK stated; the v1 dangling references don't recur (#595, #956).
- **One Node version everywhere.** `.nvmrc`, `engines` and CI are on 24, the version v1 has run in
  production. The new Vercel project is set to match.

---

## 11. Carry over the engine and the game screens (P1-24, P1-25)

- **Carried with their tests, unchanged in behaviour:** the pure scoring and competition modules in `src/lib`
  (`strokePlay`, `matchPlay`, `rackNStack`, `skins`, `stableford`, `gloriousHoles`, the pick'em and bracket
  modules, `competitionPlacement`, `cupCompletion`, `pointsClinch`, `standingsRows`, `scoreReconcile`,
  `configHash`) and the persistence-agnostic game screens in `src/components/games` (CLAUDE.md #7). A bug that
  lives in carried code comes with it and is fixed in the phase that carries it.
- **Rewritten:** the data access under them, for people and crews on the new schema.
- Folded issues: #952 (P1-24: the server always sends a player's name), #1524 (P1-25). #913, #1207, #1287, #1310, #1317
  and #1688 are about trip, cup and pick'em screens or their tests, so they wait for Phase 5.
- **The server side for crews and people is built** (P1-09, P1-10, P1-20, P1-23): `crews`, `people`, `crewInvites` and
  `organizers` routers; `access.ts` for "may they", asked of the database (`my_access`); `dbRefusal.ts` for a refusal
  in words. `tripMembers`, `ghostCrew`, `invites`, `users.search` and `middleware.ts` stay until the
  last screen that calls each is rebuilt (Phases 3, 5 and 6): most of the game screens still read v1's member list.
- **Your own account is on the new tables** (P1-25): `users.getMe`, `updateMe` and `updateAvatar` on `accounts`, the
  `notifications` router on `account_settings` and `push_subscriptions`. The avatar picker offers exactly
  `PERSON_MARKS`, three fewer than v1 (`leaf2`, `plant2`, `hand-rock`); the move (P1-26) has to turn anyone holding one of
  those back to initials, or the CHECK refuses the row.
- **The database keeps a game with scores safe** (P1-24, `20261224130000_003_game_locks.sql`): v1 kept these rules
  in its save function. `save_game_setup`, `finish_game` and `reset_game` each save everything or nothing, and
  the locks hold for a row changed directly too. `games.setup_version` says whether a copy of the setup is
  current. The results are worked out on the server; `game_scores_key` says whether a score changed meanwhile.
  The locks bind a login. **A Phase 5 function that recomputes a finished game's results** (new points, a
  re-credit) runs as its owner or with the service key, and has to check who is asking itself.
- **The newest entry in a cell wins, not the last to arrive** (P1-28, `20261226234500_010_late_entries.sql`). Scores, hole
  winners and skins carry `entered_at`, the time of the tap, and the database drops a write that is no newer than what it
  has: no error, no live message, no standings. A clear (`clear_entry`) and a reset (`reset_game`) carry a time too, kept in
  `cleared_cells`, so what was entered before them can't come back. That table is not a score: nothing that asks whether a
  game was played may read it. More than a minute ahead of the server is refused (`clock_ahead`). The rules bind a login's
  own statement, as 003's do; anything that writes scores as its owner puts its own time on them.
- **What the score sheet needs** (P2-04, `20261227010000_011_score_sheet.sql`): `games.sheet` says which sheet a game was
  started from; `remove_player` takes one player out with their scores, before the finish; and no login deletes a score row
  directly any more (#1799). Rows 108 to 111. v1's `scores`, `matchOutcomes` and `skinsOutcomes` routers still try to, on
  screens that don't run on this database.
- **Canceling a correction** (P3-16, `20261230140000_017_cancel_correction.sql`): opening a finished game copies its score rows
  whole into `private.correction_copies`, by trigger, and `games.correction_id` names the copy. `cancel_correction` puts the rows
  back with their own times, so they are older than the mark it leaves in `cleared_cells`: **a row older than its game's mark is
  a score like any other**, not something to clear. From 017 a score, a hole, a skin or a clear also looks again whether the game
  is open once it has waited for it, because a policy answers from before the wait. A new table that holds results has to be
  added to the copy before its type gets a Cancel. Rows 138 to 143.
- **A correction nobody comes back to closes a day after its last change** (P3-16, 017). `finish_due` answers for a finished
  game that is open for corrections too, by `games.correction_opened_at` and `last_scored`, and the same `game_finish` event
  wakes the worker: opening queues it, and a change queues another only when none is waiting. `game_finish_step` closes one with
  nothing different itself and answers `never`; for the rest the worker saves what Save would. `worker.ts` asks and sends what it
  did before 017, so the worker that is live when 017 is pushed handles corrections rightly too. Not in a competition, until
  Phase 4. Rows 144 to 146.
- **Asking for a finish** (P2-10, `20261227190000_012_asked_finish.sql`): `ask_to_finish` keeps who asked and when on the
  game, which is not setup, and queues `game_finish`. A score, a correction, a clear, a reset or a finish takes the ask
  away and leaves the event. The worker asks `game_finish_step` what to do, and finishes through `finish_game_itself`,
  which looks again with the game held. `private.finish_due` is the one place that says when. Not a competition's game, until Phase 5 can
  finish one. Rows 112 to 117.
- **Golf finishes by itself seven days after its last score** (P2-09, `20261227220000_014_golf.sql`), stroke play, match
  play and skins outside a competition, once the round is in. Whether it is in is golf's rules, so the worker works it
  out and says so (`p_round_in`); `finish_due` answers with the earlier of this and an ask. The first score queues the
  look. Later ones write nothing, unless a look that found holes missing has ended: then the next score queues another.
  Rows 118 to 120.
- **P1-24 carries what Phase 2's games need:** stroke play, match play, skins and the generic games, in a crew or in
  none. The `play` router (`src/server/routers/play.ts`) reads, starts, sets up, scores, finishes, reopens, resets and
  deletes one; `src/lib/playedGame.ts` works out its result and is safe to call from a screen too. It replaces v1's
  `games`, `matches`, `scores`, `playGroups`, `matchOutcomes` and `skinsOutcomes`, which stay until the trip and cup
  screens that call them are rebuilt. Scramble, rack-n-stack, pick'em, brackets, Matches and a competition's games are
  Phase 5's; `finish` refuses a competition's game until then. A count-up game's winner is P2-04's.
- **Which player is me** is `play.get`'s `meId`: a player's id, or null for someone watching. With nobody signed in there
  is no call to make, so a screen passes null. A screen never works it out itself, and never puts an empty id in its place.
- **A score is any whole number from -99,999 to 99,999**, so card games fit. v1 took 1 to 99.
- **A read stops at 1,000 rows without saying so** (Supabase's `max_rows`), inside another table's rows too. 56 players
  over 18 holes is more. `play.ts` reads the rest in pages; anything else that reads a whole game's scores has to.
- **The scoring tests that were parked** (P1-24). 10 stay for P1-12 (done, 5 left) and live scores. 33 moved to Phase 5, because they
  are about cups, teams, points or a game type Phase 5 builds, or have a part that is. These 31 are deleted:

  | Parked test | Why it can go |
  |---|---|
  | `games.configHash`, `configHash.coverage` | Replaced by `games.setup_version`: row 75 |
  | `games`, `games.saveConfig`, `.stroke`, `.skins`, `.constraints` | Replaced: rows 72 to 76 and `play.api.test.ts` |
  | `games.saveConfig.scoringType`, `games.courseLockStarted`, `games.gloriousPlayedHoles` | Replaced: row 73 |
  | `games.saveConfig.priorModifiersRead` | Retired: results are worked out when a game finishes, not when its settings are saved |
  | `games.saveConfig.finalized`, `games.enableScoring.finalized` | Replaced: row 74. **Still needed in Phase 5:** changing a finished cup game's points |
  | `games.relockIdempotence` | Changed: finishing a finished game is refused and changes nothing (v1 accepted it and changed nothing) |
  | `games.placementsAtomic`, `games.runpost`, `games.soloStroke` | Replaced: row 77, `play.api.test.ts`, `playedGame.test.ts` |
  | `games.deleteRead` | Retired: `delete_game` reads and deletes in the database |
  | `matchOutcomes`, `matchOutcomes.e2e`, `matches.holeOutcome`, `matches.liveStatus` | Replaced: row 16, `play.api.test.ts`, `playedGame.test.ts`. A match's state is worked out, not kept while it is played |
  | `scores`, `scores.permissions`, `scores.abortSafety`, `scoreGatesFailClosed`, `skinsHoleOutcomes.rls` | Replaced: rows 16, 17, 42, 43, 80 and `play.api.test.ts`. Who may score is the database's answer, so no read can fail open |
  | `delegateSetupGate` | Replaced: rows 2, 3 and 75 |
  | `gameResultsOneRowPerUnit` | The table's unique constraints; the merge it also tested is gone (D46) |
  | `viewSecurityInvoker.rls` | The catalogue test: there are no views |
  | `slowPaths.measure` | Retired: it timed v1's server calls |
- **A save that didn't save says so** (#1524): `savesReallySave.guard.test.ts` fails a caller-scoped UPDATE or DELETE
  that neither confirms a row changed nor says why none is fine. v1's files are listed with their counts, which
  only go down.
- **The parked tests of crews, people and roles.** The ones marked Retired or Replaced are deleted (P1-25); one with
  something still needed waits in its phase's part:

  | Parked test | What happens to it |
  |---|---|
  | `ghostCrew.*` (4), `guestMerge`, `orphanGuestSeatGuard` | Retired: no placeholders and no merge (D46) |
  | `invitesRoleSplit.rls`, `organizerParity.guards`, `organizerParity.rls` (its invites) | Retired: only admins invite, Organizer is not a crew role (D21, D45). The ideas, date poll and team cases are Phase 5's and 6's to write |
  | `organizerRole`, `rosterPermissions` | Rows 4, 5, 68 and 69 hold who runs a trip or competition. `organizerRole` is deleted. **Still needed, with the team screens (P5-02):** what a captain may add to and take off their own team (#1746) |
  | `invites.claim`, `inviteLink` | Replaced: rows 41, 44, 63 to 65 and `crews.api.test.ts`. Which way on it offers is `invitePage.api.test.ts` |
  | `inviteLink.readFails` | The same rule holds in `accessTo` and the routers. On the invite page: `invitePage.api.test.ts` |
  | `tripMembers.roleGuard`, `.selfInsert.rls`, `.removeScoping` | Replaced: rows 19, 56, 57, 65, 67 and the catalogue's "people come and go through functions" |
  | `tripMembers.removeKeepsHistory` | Replaced for scores: row 57. **Still needed, with expenses:** a payer who leaves stays on the expense |
  | `tripMembers`, `users` | Replaced for the crew's list, adding and the email check: `crews.api.test.ts`. Your own profile: `account.api.test.ts`. `users` is deleted (P1-12): `users.search` asks a function the new database doesn't have, and goes with the trip screens that call it |
  | `notifications`, `pushSubscriptions.rls`, `irreversibleReadsFailClosed`, `middleware` | Replaced: `account.api.test.ts` and `live.guard.test.ts` (whose device it is). Deleted |
  | `users.deleteMe.orphanGuard` | Replaced: rows 70 and 82, `account.api.test.ts`. Only being a crew's only admin blocks it |
  | `accountDeletePlaceholder`, `deletedAccountNoRelink` | Replaced: rows 22 and 81 to 84. Nothing links by email (row 12) |
  | `userDeleteFks.coverage` | Replaced: the catalogue's "no key stops an account being deleted" |
- **Settings fields hold no ids** (P1-27): migration 009 refuses one in `games.config`, `modifiers`,
  `bracket_config` and `competition_stages.config`. Ids buried elsewhere, News blocks and re-credit history among
  them, are re-mapped by the move (`docs/ops/MOVE.md`).
- **One origin helper.** `siteUrl()` (`src/lib/siteUrl.ts`): `NEXT_PUBLIC_SITE_URL`, then `https://` + `VERCEL_URL`,
  then localhost. Every reader calls it, and a test fails a second one.
  The new Vercel project sets `NEXT_PUBLIC_SITE_URL` for Production only, so a preview's links and API calls
  point at the preview itself, never at production.

---

## 12. Move script, part 1 (D23; P1-26)

- **Carried:** BBMI 2023 to 2026 becomes one crew (Zach and Brad admins); the Clemson Fall Golf Trip becomes its
  own crew (JD admin). Everything else is test data and stays in v1 only, Test Apparatus included.
- **People** (D46 (8)): every v1 person **with an email** on a carried trip is real and becomes a person of
  that crew: a member if they have an account, invited (`pending`, with that email) if not. Zach's test accounts
  are not moved; the list is kept outside the repo, and he confirms it by name before the run. The 65 guests on
  no trip and the one never-confirmed signup are dropped.
- **Past members** (D46 (8) as corrected; Zach, 29 Dec): the guests with **no email** on BBMI 2023 to 2025 are
  real people who played, not test placeholders. Each becomes a `former` person of the BBMI crew: by name, with
  no email and no login, and their seats, scores and results are that person's, not a typed name's. Rows
  confirmed as one person become one (D23), so their v1 ids all lead to the same person.
  - **Not built yet.** Part 1 as built leaves them out; part 2 (P7-05) changes that. The schema already allows
    such a person: `keep_email` asks nothing of a `former` one. `people_former_iff_left` does need a `left_at`,
    which P7-05 has to choose, and it has to check that a `former` person can be given their old seats.
  - The ruling is about BBMI. The audit found no guests on the Clemson trip; if one with no email turns up
    there, ask Zach.
  - Inviting one of them back must reach the same person, not make a second one. That is P3-14: today
    `add_person` would make a new one (item 43).
- **Logins** move between the two Supabase projects; everyone signs in again (D19).
- **The possible-matches list** is no longer needed for part 1 as built (it merges nothing). Part 2 merges
  only the past members' rows confirmed as one person (D23), never a guess. The list of
  excluded test accounts and names is written locally and never committed (no personal data in reports).
- **Checks the script must pass:** counts per crew against v1; every person reference resolves; a rerun is a
  no-op. Part 2 (games, scores, results, checked by recomputing every result against v1) is Phase 7.
- **Ruled on the Phase 0 report** (Zach, 25 Dec; built in `scripts/move/`, run from `docs/ops/MOVE.md`): logins are
  built here, and P7-07 is the production run. A login keeps its id, its password and v1's confirmed state; the
  move never confirms an email. An account on no carried trip is not moved. Logins are their own step before
  the transaction, and a rerun finishes a run that stopped after it. The script stops unless BBMI has exactly 2
  admins and Clemson exactly 1. Crew ids are fixed and a person's id is worked out from the crew and their v1
  id, so ids never change between runs and part 2 needs no saved map. A rehearsal ends by resetting the local
  database, because it holds real emails.

---

## 13. The load test (P1-28; folds #673)

On the seeded volume (`scripts/load/seed-bulk.sql`, rebuilt for the new schema) and `scripts/load/load.mjs`:

- the reads in section 6 as a member, within 2x of the same reads without RLS plus one membership lookup;
- the 408-game crew's board loads;
- 4 scorers and 20 watchers pass, with one message per game per statement on every topic;
- Home is one indexed read per open.
- `visible_game_ids()` for a member of the 408-game crew, and of a crew with 5,000 games: its time, and no
  sequential scan of `games` in its plan (section 6);
- one status change of a 200-person competition: the time `home_sync` adds to the write (section 8);
- bulk writes through the policies, in the 5,000-game crew: an organizer deleting one game's 288 scores, a
  player updating her own 18, an organizer updating 16 players. Report each beside the same write with no RLS
  (the scratch run: 31 ms against 4 to 7 for the delete). None may grow with the crew's history; what ratio
  is acceptable is a discussion, not a number this spec sets.

The local results, and how to run it, are in `docs/audits/LOAD_TEST.md`.

Any bottleneck found is a discussion with Zach, not a reflex (plan principles): the report gives the design change
and what more capacity would buy.

---

## 14. Tasks for Claude Code

In order; each its own commit and PR-sized where it can be. Phase 0 first: Claude Code reads this spec against
the code and the decisions, reports what it got wrong, and STOPs.

1. **Phase 0 report-and-STOP** (Opus 5.5).
2. **CI on `v1`** (P1-34).
3. **Baseline migration and its guards** (P1-08), from Appendix B and Appendix C once approved; the guard
   tests of section 16 land with it.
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
invites with their own expiry and use limit (to the crew only for now, D45 (4)), paged member lists, or private
contact details. What a crew of hundreds needs is built: the admin's list in pages (`lists.crewEvents`,
`lists.crewEventPeople`), and a crew's people counted and searched (`people.list`).

**DO NOT:**
- touch `v1`, bbmi.app, or v1's Supabase project;
- link or push to the new project before the baseline is approved;
- apply a migration through the Supabase MCP (CLAUDE.md);
- store a hex value, a label or a free-text role in a row (D42);
- put a score, a name or a standing in a payload on a public topic (#20);
- write a second rollup, a second finalize, or a second "has this been played" predicate (CLAUDE.md #8, #27).

---

## 15. The five questions, answered

1. **Pending email: a separate table, `person_contacts`.** A column grant is by role, not by row: every member
   and every admin is the same database role, so a grant that hides `email` from members hides it from admins
   too, and breaks every `select *` on `people`. A table with its own policy (the crew's admins, all four
   commands) says the rule directly. Since D46 every invited person has a row here: `keep_email` holds that at
   commit, and no client can insert or delete one (admins correct the address).
2. **The event queue: a table (`events`) and a scheduled worker, not Supabase Queues.** Three reasons. An event
   is written in the same transaction as the write that caused it, by a trigger, so it can't be lost after a
   commit or sent for a write that rolled back. A unique index on the queued key gives "one compute per stage"
   and later "14 people joined" as one event, which pgmq has no way to say. And the baseline replays on CI's
   empty database with no extension to enable. What runs the schedule is unconfirmed (section 8).
3. **Organizer tables: one per container** (`trip_organizers`, `competition_organizers`, `game_organizers`).
   Each keeps its foreign key, and `trip_organizers` uses it: keyed to `trip_people`, it cannot outlive the
   person's place on the trip. A typed target would lose that.
4. **Who writes the Home index: triggers.** Home lists what you are in, so a change fans out to that thing's
   people (a game's players, a competition's or trip's people), never to the crew: a handful of rows on a state
   change, none on a score. A trigger makes them in the writer's transaction, so Home is never behind and a
   worker being down can't stale it. The one large case, a 200-person competition changing status, is 200 rows
   and is measured in section 13; if it is too slow there, moving that one writer to the queue is the fallback.
5. **Which database previews use: shared until the cutover** (Zach, 20 Dec). Until launch the PMDF database
   holds no real use, so previews and production share it, and D43's agents test there. Conditions:
   - **Move rehearsals** (P1-26, P7-09) run on the local stack, or on PMDF and are wiped straight after, so the
     crews' real data is never where previews and agents read.
   - **The service role key** goes on Preview when the worker first runs on one (P2-14's agent testing at the
     latest).
   - **At the cutover** (P7-11), in this order: reset PMDF to the baseline, take the service role key back to
     Production only, run the move. From then on previews need their own database (a second small project or
     Supabase branching), decided before P7-11.

   This pass adds one fact: without a service role key a preview queues events and never sends them, and its
   standings never compute. So "Production only" for that key means previews show stored standings from the
   seed and nothing live on a board.

---

## 16. Guard tests the access rules need (for P1-08 and P1-14)

Rules for all of them (CLAUDE.md, "prove the instrument can produce a red"):

- **Two arms.** Every refusal sits beside the same act succeeding for someone who should be able to, in the
  same test, on the same rows. A refusal with no passing arm is not evidence.
- **The mutant is part of the file.** Each row below names a mutation that must turn the test red. The mutant
  runs as a standing case against a mutated copy of the function or policy, so the day the test can no longer
  fail, something says so.
- **Membership is removed by a path that leaves the relationship row** (#30). Removing someone with
  `remove_person` cleans up their job rows and tests nothing.
- **Count rows that exist.** Before asserting "sees 0", assert as an admin that there is one to see. (Found
  here: a "members can't read emails" check passed against a table that was empty.)
- **Nothing is asserted inside a transaction that is then rolled back.** (Found here too.)
- Each test builds its own crew and logins (`ctx.createAccount`); the shared users are not edited (#6).

| # | Rule | The two arms | Mutation that must go red |
|---|---|---|---|
| 1 | Only a current member is anyone (`my_people`) | a member reads the crew; a Suggested login (asked to join) reads only its own row | drop `p.state = 'member'` |
| 2 | A job needs a current member (#30) | an organizer edits the game; then, with the login still on the person row, the `game_organizers` row still there and only `state` changed away from `member` (by the service role), the same login is refused | drop `p.state = 'member'` from `my_people`. Membership is decided in that one place, so no mutation of `can_manage_game_row`'s organizer arm alone can admit a non-member: the arm has nothing to resolve the caller with except `my_people`. That is the design, and this row shares row 1's mutant on purpose |
| 2b | Leaving takes the login off (#30) | after `remove_person`, the person row has no `account_id`, and the login reads nothing of the crew; before it, both | in `remove_person`, don't null `account_id` |
| 3 | A game organizer off the trip (#30) | a game organizer on the trip manages the game; with their `trip_people` row deleted and the `game_organizers` row still there, refused | drop `p_game_id IN (visible_game_ids())` from `can_manage_game_row` |
| 4 | A trip organizer off the trip (#30) | an organizer manages the trip; after their `trip_people` row is deleted the organizer row is gone and they are refused | change `trip_organizers`' key to plain `trips` and `people` keys |
| 5 | A captain or competition organizer out of the competition (#30) | in Who's in: manages; with the `competition_people` row deleted and the job row still there: refused | drop the `my_competition_ids()` condition from `can_manage_competition`, then from `is_team_captain` |
| 6 | A trip is its people's (D44) | a trip person sees the trip, its games and scores; a crew member not on it sees none of the three | drop `g.trip_id IS NULL` from the crew arm of `visible_game_ids` |
| 7 | A draft trip person waits (D27 (5)) | `invited_at` set: sees; null: doesn't | drop `tp.invited_at IS NOT NULL` |
| 8 | A competition is its people's (D36) | in Who's in: sees the tile; a crew member not in it: nothing | add a crew arm to `my_competition_ids` |
| 9 | In planning (D36 (2)) | opened: its people read stages, teams, games, scores, and may listen; unopened: the tile only; an organizer reads inside either way | replace `c.opened_at IS NOT NULL` with `true` |
| 10 | The outsider | reads nothing of the crew from any table, as a count per table of rows belonging to that crew, beside a member's non-zero count. The test loops the catalogue, with a stated list of exceptions and what each is asserted to return instead: `courses` (every login reads every course, by design); `events` and `push_send_log` (no client grant: the read is refused, not empty); `accounts`, `account_settings`, `app_admins`, `home_items`, `push_subscriptions` (the outsider's own rows only: assert none of the crew members' rows) | make any one SELECT policy `USING (true)`; a table added without being in the loop or the exception list fails the test |
| 11 | Emails are the admins' (D16) | an admin reads a `person_contacts` row; a member reads none of it and can't add one | policy to `crew_id IN (my_crew_ids())` |
| 12 | A login is attached only by the Join tap (D38) | `accept_invite` attaches; a direct `UPDATE people SET account_id` is refused for an admin; signing up with a pending person's email links nothing | add `account_id` to the UPDATE grant |
| 13 | A used invite | first use joins; a second use by the same login and by another login are both refused | make the used check `false` (the second login is the arm that catches it; the first is also stopped by "already in this crew") |
| 14 | Whether a game counts is the competition's call (#26) | a competition organizer moves a game in, out, and between stages; a game's own organizer, who doesn't run the competition, is refused all three. **The refusal arm runs first on a fresh connection, before anything on that connection has called `delete_competition`, detached a competition or left a game; and again after a `delete_competition` on the same connection.** State that ordering in the test: draft 8's bypass was off only on connections that had used it, so a suite that shares one connection passed against it | remove the authority check from `game_home_guard`; **restore draft 8's form (`NOT (… AND current_setting('pmdf.deleting', true) = …)`): the fresh-connection arm must go red** |
| 15 | A game's home holds | a trip game points at its trip's competition; pointing at another's is refused; a player outside the pool is refused, as an admin | return early from `game_home_guard`, then from `game_player_in_pool` |
| 16 | Who may score | a player enters their own unit; another player's is refused; an organizer enters anyone's; with `entry_policy = 'open'` anyone in it does. In a score sheet game outside a trip and a competition, anyone with a seat enters, changes and clears anyone's; a member without one, a former member and an outsider are refused, and so is a player finishing it, changing its settings, removing a player or deleting it. In stroke play outside both, a player enters, changes and clears anyone's in their group, or everyone's when nobody is in one; another group's, and a player in no group when there are some, are refused. One case each for a match, a 2v2 side, a scramble group, a rack cart, a skins grouping | make the locked branch `RETURN true`; a seat gives only their own; no seat needed; every golf game too; a trip's too; a competition's too; finished stays open; in stroke play: only their own; no seat needed; groups don't share; groups don't matter; in none is a group; a trip's; a competition's |
| 17 | Scoring off | refused while `scoring_enabled` is false; accepted once on | drop the `scoring_enabled` test |
| 18 | No-crew games | the owner sees and edits; no other login sees; nobody makes one for another login | drop `owner_account_id = auth.uid()` from `games_insert` |
| 19 | The last admin (D16) | promote someone, then leave: fine; leave, or be demoted, as the only admin: refused at commit | make `keep_one_admin` a no-op |
| 20 | *(Retired by D46: the admin merge is gone.)* | | |
| 21 | *(Retired by D46: there is no merge to cover every column. Scores and results point at seats, never at `people`, so removing a person rewrites none.)* | | |
| 22 | Deleting a login (D20) | the person stays, by name, `former`; their scores stay; the login's Home rows go | drop the `detach_people` trigger: the delete must then fail on the CHECK, never succeed with a `member` row and no login |
| 23 | Started | the first score sets `started_at`; deleting the last clears it; finishing sets it; no client UPDATE can | make `clear_started` a no-op |
| 24 | One message per game per statement (P1-17) | a 3-row insert writes one row to `realtime.messages` for the game's topic, carrying 3 cells; a 288-row delete writes one, `refetch` | swap in a row-level trigger |
| 24d | A hole's winner and a skin go out with the change (P2-09) | the hole, its result and when; a clear and a reset with their own times; more than 40, no cells | only say something changed; send a clear as a result; the hole's time for a clear, on each table; the hole's time for a reset; however many |
| 24c | Every table that can hold a score sends (#1432) | each of `BROADCAST_TABLES` has a trigger that sends on insert, update and delete | drop one |
| 25 | One compute per stage (P1-18) | two score statements leave one queued `standings_compute`; nothing goes to the competition's topic until `write_standings` | drop the `ON CONFLICT` |
| 26 | The worker's doors | a client is refused `write_standings`, `claim_events` and any read of `events`; the service role is not | grant `write_standings` to `authenticated` |
| 27 | Listening | a member may join `game:`, `crew:` and their own `account:`; an outsider none; nobody another login's `account:`; a malformed topic is refused. Then with a real client on the local stack: the join is refused, not merely silent | make the `game` arm of `can_listen` `true` |
| 28 | A payload goes no wider than its readers | a trip game's status change writes nothing to `crew:`; a score writes nothing to `competition:` | send every game change to `crew:` |
| 29 | A deleted crew | its admin deletes it, still reaches it, can start nothing in it, and brings it back; a purge is queued 30 days out. **Delete everything now** (`delete_crew_now`, D27 (7)): a login outside the crew, and a member who isn't an admin, are refused; any one admin's call removes the crew and its games at once | put `deleted_at IS NOT NULL` back in the admin arm of `crews_select` (the restore is then refused, #26); drop the admin check from `delete_crew_now` |
| 30 | A competition with a result isn't deleted | an unplayed one deletes; one with a started game is refused; a client's direct DELETE is refused | make the started check `false` |
| 31 | Detaching a competition (D41) | null `trip_id`: its games leave the trip, the trip's invited people become Who's in, the same people still see it; setting `trip_id` later is refused. **With an invited trip person who is Suggested, and one who has since left the crew** (ordinary on a past trip): the detach still succeeds, and neither is in Who's in | remove the games UPDATE from `competition_detach_games`; remove the `left_at` / `state` filter from the copy (the detach then fails on `person_fits`) |
| 32 | No scan of `games` on a read | at the seeded volume, the plan of `visible_game_ids()` and of a member's score read has no `Seq Scan on games` and no sub-plan with loops above 1 | write an arm as `IN (SELECT …)` in place of `= ANY (ARRAY(…))` (this scanned 20,008 games here) |
| 33 | The two forms of the visibility rule agree (section 6) | for each seeded login (an admin, an organizer, a member on a trip, a draft trip person, someone in an unopened competition, an outsider) and every game: `can_see_game(id)` equals `id IN visible_game_ids()`. A control asserts some login sees some games and not others, so "all false" can't pass | on the point side: drop `invited_at` from `can_see_game_row`; make `can_open_competition` ignore `opened_at`; skip the trip branch. On the set side: rows 6, 7 and 9's mutants must turn this row red too |
| 34 | A write policy doesn't enumerate | at the seeded volume, an organizer's delete of one game's 288 scores has no `visible_game_ids` in its plan or its nested statements, and its time doesn't change between a 400-game and a 5,000-game crew | call `visible_game_ids()` from `score_access` |
| 35 | Nobody but the worker runs the worker's functions | with Supabase's default function grants **on** in the test database: `anon` and a login are refused `claim_events`, `write_standings`, `purge_crew`; the service role is not; `anon` can execute `invite_preview` and nothing else | remove both the `ALTER DEFAULT PRIVILEGES … IN SCHEMA public` line and the final revoke loop. (Removing either alone must stay green: they are two lines of defence, and the test says so by name) |
| 36 | A name goes into Who's in only by the competition's organizers (D46 (4)) | the competition's organizer inserts a name, before play and during it; a game's organizer who doesn't run the competition, and someone outside it, are refused; `add_names` no longer exists, so nothing puts a name on a trip or in the crew | let anyone who sees the competition insert a name |
| 37 | A crew with played games can be purged | a crew deleted 31 days ago, with scored games, is purged and nothing of it remains; one deleted a moment ago is not; a plain `DELETE` of such a crew as the service role works too. **The fixture INSERTs the crew with an old `deleted_at`**: `crew_delete_stamp` is an UPDATE trigger and binds the service role, so an UPDATE can't backdate it (which is row 45's point) | make the keys to `people` not deferrable |
| 38 | A result isn't deleted with its container | a trip with a played game: `delete_trip` refused; an unplayed trip: deleted; a client `DELETE` on `trips` or `games`: refused. A game's organizer can't `delete_game` a played competition game; the competition's organizer can | make each started check `false`; grant DELETE on `games` |
| 39 | A re-credit is the competition's, and about its own game | no client INSERT on `game_recredits`; as the service role, a row naming a game outside the competition is refused by its key; the re-credit function (Appendix C) records the caller | replace the composite key with a plain one; grant INSERT |
| 40 | The credited roster is stamped by finishing, undone only if never finished, and kept through a correction | **Typed by nobody:** no client can set `games.credited_at`, call a stamp, or write `game_credited_roster`; a game's organizer can neither supply nor change `credited_team_id`, and can change the result's own values. **Door 1** (a game's organizer who doesn't run the competition, before teams exist): insert one `game_results` row on a pending game, then delete it: `credited_at` is null after the insert and after the delete, no roster rows. **Door 2:** set `status = 'complete'` then `'pending'` on an empty game in one transaction: `credited_at`, `started_at` and the roster are all clear, and the game can still change competition. **Door 2b:** complete with one score in it, back to active (the stamp stays: control), delete the score: the credit goes. **Door 3:** complete an empty game, set `status = 'pending', corrections_open = true` in one statement (the stamp stays: control), then close corrections: the credit goes, no roster rows. **After each door, a real finalize** (teams made, score, results, complete) credits the player's team. **Correction:** finalize, trade the player to another team (control: `team_members` shows the trade), open corrections, delete and re-insert the results, close: the result's team and the roster are the ORIGINAL | put `credited_at` back in the UPDATE grant; stamp on a result insert; keep the stamps when a blank game leaves `complete`; keep the credit when a game goes blank; stamp no roster on completing; fire the finish trigger on `status` only, so closing corrections is never re-checked (door 3 must go red); drop `NOT corrections_open` from the finish undo (door 3's control must go red); don't fill results written before completion; give re-inserted results no team; **make the undo fire whenever a game's results are gone, corrections or not: the correction arm must go red** |
| 41 | A draft stays a draft, and an invite is to the crew only (D45 (4)) | `invites` has no `trip_id` or `competition_id`. Someone listed on two trips as a draft joins the crew by invite and sees neither; when one trip's organizer invites them, they see that trip and not the other. Approving a Suggested person invites to none; detaching copies invited people only | stamp trip rows in `accept_invite`; drop the invited filter in `competition_home_guard` |
| 42 | A closed game is closed | complete with corrections closed: a player can't edit or add a score; corrections open: she edits what row 16 gives her, so on a trip her own and nobody else's | drop the complete test from `score_access` |
| 43 | Who entered a score is the caller | the stored `submitted_by` is the caller's person; a client naming one is refused; a score's `game_id` can't be changed; an upsert of the same cell works | make `set_submitter` and `keep_keys` no-ops |
| 44 | Invites and links | a deleted crew isn't joinable (from a login that isn't in it); an expired crew link and one at its limit are refused, a live one takes a request | drop each test |
| 45 | The time of deletion is the database's | a client writing `deleted_at = 2020` gets now; delete, restore, delete queues two purges | make `crew_delete_stamp` a no-op; key the purge by crew alone |
| 46 | Stages fit, and hold | a series with a bracket stage, and a bracket competition, are refused; a series with a series stage isn't; a stage's kind can't change once a game in it has a score; a game's organizer can't move it to another stage, the competition's can; a game with a player outside the competition doesn't move in | make each guard `false` |
| 47 | People fit their container | a Suggested person can wait on a trip and can't be a player, an organizer or on a team; a person of another crew can't be given a job; a team member comes from Who's in: a person in the pool, or one of this competition's names (a name from another competition is refused by its key); an invited person fits wherever a member does; someone who left fits nowhere new | return early from `person_fits`; drop the state test from `game_player_in_pool` |
| 48 | Boards hear a move; a cleared result un-starts | a game moved into a competition is `game_removed` on the crew's topic and `game_added` on the competition's; clearing a hand-entered match result clears `started_at`; the first score takes a pending game live | skip the move branch; drop the `unstarted_upd` trigger; leave the status alone |
| 49 | The Teams model: an admin is not in everything | an admin who isn't on a trip sees no trip row, none of its games, people or scores, can't listen to its game, can't change it or add a game to it; the trip's organizer does all of those. The same for a competition she isn't in (no tile, teams or games; can't move a game into it), beside its organizer. The point check and the set agree for the admin (row 33) | add the admin arm back to `my_trip_ids`, then to `my_competition_ids`; make `can_see_game_row` return true for an admin (row 33 must go red); let `can_manage_trip` and `can_manage_competition` admit an admin who isn't in it |
| 50 | The admin's list, and the admin's delete | `crew_events` gives an admin the trip's name, its organizers and how many are on it, and each competition with whether it has results; a member is refused. An admin deletes an unplayed trip she isn't on and an unplayed competition she isn't in; a played one of either is refused. **A trip's competition holding an unplayed game: an admin who isn't in it deletes it, and the game stays on the trip as Just for fun** | drop the admin check from `crew_events`; drop the admin arm from `delete_trip`, then from `delete_competition`; stop `delete_competition` telling `game_home_guard`; and the reverse: make the guard skip its authority check whenever the game has no competition (row 14 must go red) |
| 51 | Only admins invite | a member can't insert an invite; an admin can; a member can suggest a person to the crew, with an email. **An admin not on a trip can't put herself on it or make herself its organizer** (a visibility check alone hides this: an UPDATE she can't see returns 0 rows whatever `can_manage_trip` says) | let `can_manage_trip` admit an admin who isn't on the trip |
| 52 | Anyone on the trip starts a game there | an invited trip person who isn't an organizer starts a Just for fun game on the trip and runs it; a crew member not on the trip, and one on it only as a draft, can't, and don't see it; an admin not on the trip can't | put `can_manage_trip` back in the trip arm of `games_insert`; replace the arm with `true` |
| 53 | Your own name, and only that | a member renames herself; can't rename anyone else; can't make herself admin. An admin renames an invited person and changes a role | make `people_update_self` refuse; make `people_role_guard` a no-op |
| 54 | *(Retired by D46: taking a game out of your history is gone, with `people.split_from`.)* | | |
| 55 | A login can't fake a signal | as a login, with raw SQL, on a fresh connection: reading or writing `private.signals`, and calling `signal_on` or `signaled`, are refused. With `pmdf.deleting`, `pmdf.detaching`, `pmdf.leaving` and `pmdf.recredit` set for the session by the client: a game still can't be taken out of a competition the caller doesn't run, a Suggested person still can't be seated, a game's trip and a result's credited team still can't be written. Arms: `delete_competition` and a stage move by the competition's organizer still work, and no signal row is left behind | read the deleting signal, then the leaving signal, from a setting (null-safe, so only the fake catches it); grant the table to logins; grant `signal_on`; never remove a signal |
| 56 | The crew is people with an email (D46) | `add_person` makes an invited person with an email; the same email twice in a crew is refused; no client can insert a `people` row (assert with constraints made immediate, so the refusal is the grant's and not `keep_email`'s); an admin corrects an invited person's email; nobody deletes one; as the service role, deleting an invited person's email fails at commit. A member can't add a person; a member suggests one with an email | open `add_person` to members; grant INSERT on `people`; make `keep_email` a no-op |
| 57 | Removing a person (D46 (2), (6)) | a member removes nobody else, **including a person with no login** (the comparison with `account_id` is NULL there: without `COALESCE` it let any member remove any invited person); an admin removes an invited person with no results and the row is gone; one with results stays by name as `former`, with no email, keeping the seat; someone `former` is added to nothing new | drop the `COALESCE`; delete a person who has results (must fail on the seat's key, checked with constraints immediate); don't take the login off |
| 58 | A crew that loses its last member is deleted | the only member can't leave a crew that still holds an invited person (021); they delete their account: `deleted_at` is set and one purge is queued; a crew with a member is untouched | make `crew_last_member` a no-op |
| 59 | A competition's names (D46 (4)) | a competition game refuses a typed name; a name is seated by a game's organizer in a game of its competition, and refused in a game of another competition and in a game outside any; it goes on a team, and a name from another competition is refused on one; the organizer scores for it; its result is credited to the team it played for and the person beside it to their own; the credited roster holds it; it can stand in individual standings; it is not in `people` and not on Home. Unique in the competition whatever the case | let a competition game take a typed name; drop the competition match on a seated name; let a name be seated outside a competition; leave names out of the credit join |
| 60 | Renaming and removing a name | a game's organizer can't rename it, the competition's organizer can; a name with no seat and no finished game is removed. Refused, with a message that says what to do (assert the code, with constraints immediate so a raw key error can't pass for it): a name seated in a game **and on no team** (so only the seat stops it), and a name with no seat that was on a team when a game finished (control: 0 seats, 1 roster row). The admin's list shows a competition's names with its people | let anyone who sees the competition rename; drop the seat test, then the roster test, from `name_in_use` (each needs its own name: one that is both seated and on a roster hides either) |
| 61 | Names and moving games | a game with a typed name doesn't move into a competition; a game with a competition's name seated doesn't move out; deleting an unplayed competition on a trip leaves the trip's game holding that name as its own typed name | drop each test in `game_home_guard`; stop `delete_competition` handing over the names |
| 62 | An address is one person, and members can't probe for it (D16) | a member suggests an address that is already invited, and one that is a member's sign-in: neither is refused. The admin approving either is refused and told; declining works. An admin can't add a second entry for a member's sign-in address, or correct an invited person's email onto one. A bad email is refused with the plain code, on add and on correction; a good correction is stored trimmed and lower-cased | make the address index cover suggestions (the member's suggestion is refused); check suggestions against the crew's addresses; ignore members' sign-in addresses; let a bad email reach the CHECK |
| 63 | Sending an invite, and correcting the email | one link however often it is asked for; admins only; no login records a sending; a corrected address ends the old link and reads as not invited | make a link every time; drop the admin check; let a login record one; revoke nothing |
| 64 | Invited by email and came by the crew link: one person | approving fills in the invited person, with the trips of both; the invite works while waiting | don't look for the invitation; drop the trips; count waiting as being in |
| 65 | An invited admin (D47 (2)) | an admin once joined with the invited email, a member with another; doesn't count as the crew's admin before | any email; no email; no role guard; count invited admins |
| 66 | Does an email have an account | yes or no to the service role for a crew's admin, 60 an hour per login across crews; a login can't call it | any member; an admin of anything; no limit; the hour never ends |
| 67 | The last two at the same moment | two admins, two members, two organizers: the second waits and is judged without the first | take away each lock |
| 68 | The last organizer can't go until they name another (D47 (1)) | stepping down, off the trip, out of Who's in, leaving the crew: refused; naming someone who hasn't joined isn't enough; nobody else on it, they may go | ask on neither; don't watch Who's in; accept an invited person; refuse with nobody to name |
| 69 | Taken off by someone else, the longest-standing takes over | trip, its competition and a crew competition each pass on; a draft doesn't run a competition | nobody takes over; the newest does; ignore a draft |
| 70 | What is over holds nobody back; a deleted login leaves nothing unrun | both pass on | hold them anyway; don't watch leaving |
| 71 | What may I do with this (`my_access`) | manage, see, locked or nothing for a crew, trip, competition and game, for an admin in it and not, its organizer, a player, a draft and an outsider | let admins run every trip; call a planned competition open |
| 72 | A player with a score stays (P1-24) | a score, a match with a hole played, a group with skins played: the seat, the match and the group can't be deleted, the match can't be re-paired, nobody joins or leaves the group; one with none can go, and a handicap can change; the whole game can still be deleted | drop each lock; ignore holes; ignore the group; let groups be swapped |
| 73 | How the game scores stays | with a score, not the format, scoring type, course, scorecard or entry mode; the name, the rest of `config` and `modifiers` may change; Glorious holes never revalues a hole already played | no lock; let the course through; lock all of `config`; let Glorious through; look only at the new window |
| 74 | A finished game holds until it is reopened | handicaps, players, groups, matches, settings and stored results refused; the name and the note allowed; reopened, the first ones are allowed; an outsider gets a plain no | ignore finished; leave settings, then results, open; make reopening open nothing; tell anyone |
| 75 | Saving the setup is one save, from a current copy | rows matched by id, so scores stay; an old version is refused; leaving out someone with scores refuses the whole save; a seat doesn't change hands; each part moves the version, a score doesn't | no version check; run as owner; delete every seat; let seats change hands; don't move the version |
| 76 | Turning scoring on needs a game to score | a player, a match with both sides, a group for skins, a game type | let anything on; accept one side |
| 77 | Finishing is one save, of the scores as they are | a score or the setup changed since it was read: refused; a bad result leaves nothing behind; a correction replaces the results | run as owner; ignore scores; ignore a changed value; ignore the setup |
| 78 | A reset clears every score, finished or not | scores, holes, results and match results go; players stay; not a player's to do | let anyone; run as the caller; forget the holes |
| 79 | Taken off, or gone (D49) | a seat with a score stays with its score, one without goes, in that trip, that competition or the whole crew; removal is never refused because of a score | vacate nothing; vacate scored seats; vacate everywhere; ignore leaving; keep an invited person's seats |
| 80 | Two phones at the same moment | the same cell: one score, the later one; the setup, the finish and a removal each against a score on its way in; two setups from one copy | don't hold the game in each of the three |
| 81 | Deleting an account leaves a crew as leaving does (P1-12) | one leaves, one is deleted, from the same jobs: the same rows are left, the score among them; a request to join leaves nothing; no login runs `person_leaves` | only take the login off; keep the request as `former`; grant it |
| 82 | A crew's only admin is held (D16, D50) | refused with others in it, archived too; accepted once the crew is deleted, which stays deleted with its one purge | no check; let archived go; hold on a deleted crew |
| 83 | A no-crew game another account is in stays (D50) | the one only they were in goes; a shared one passes to whoever was in it longest, with its players, scores and Home row, and passes on again | let every game go; the newest gets it; don't tell Home |
| 84 | What stands in the way of deleting, and what goes with it (`my_deletion`) | the crews that need another admin, the crews nobody else joined, the count of no-crew games; and the delete then does that | ignore the other admin; count the invited; list deleted crews; count shared games; answer about everyone |
| 85 | A deleted login makes and joins nothing | its token still works for up to an hour: `create_crew` and `request_to_join` refuse it | ask only for a token, in each |
| 86 | Everything the standings are worked out from queues a compute (P1-18) | a match result by hand, a match's points, a handicap, a team in the game, a trade, a pick, a new team, the game's, stage's and competition's rules: one each; a game that moves stage counts in both. The order on the board, a game in no competition, and writing the standings queue none | drop each trigger; only the first stage |
| 87 | No change is lost, and no older compute overwrites a newer one | an event isn't claimed while a score that counts on it is being saved, and a second scorer doesn't wait; a score after the claim queues another, which waits its turn; a write or a finish without its claim does nothing | don't hold the event; claim two at once; write without the claim; accept any attempt |
| 88 | A failed event goes again (P1-21) | after 30 seconds, then 1, 2 and 4 minutes; the fifth failure is the last; with a newer one waiting, that one does the work | go again at once; never give up; let the collision out |
| 89 | Home tells the people whose Home changed, once (P1-19) | 60 into Who's in, 60 onto a trip, 16 players at once: one message each; one more tells only them; a change that isn't on Home tells nobody | a message per row; tell everyone in it |
| 90 | What is on Home | a trip and its competition are one row; a draft sees nothing until invited; canceled, taken out, or gone from the crew: the row goes, and nobody else's does; a detached competition gets its own row and its trip is a trip again | tell drafts; keep what is gone; forget the trip; don't watch leaving |
| 91 | A deleted crew's things leave Home, and come back with it | gone for everyone, told once each; a change meanwhile brings nothing back; restored, the same list | don't watch it; count them anyway |
| 92 | Joining while it changes | someone joins a competition while it is renamed: their row has the new name | don't lock the competition |
| 93 | The database calls the worker only when something is due (P1-21) | something due, or a claim left five minutes: one call, with the secret, and the bypass when there is one; being worked on, waiting on that, not due yet, or nowhere to call: none. Done events go after a week; dead ones stay | always call; count a waiting one; forget a left claim; prune everything |
| 94 | Live, end to end (P1-33) | with a real connection and the screens' own code: another person's scores reach an open game and match a fresh read; the crew's, Home's and a competition's topics arrive; an outsider's join is refused and says so; after a dropped connection it joins again and catches up (`src/server/lib/live.api.test.ts`) | (none: the topic and event names are written in SQL and in the app, and this fails if they part) |
| 95 | Who may have an invite emailed (P1-37) | our server, for an admin of that crew while it is open, and for its invited people only; not a browser, a member or an outsider. The queue holds no address | let a browser ask; any member; an admin of anything; anybody; another crew's people; an archived crew |
| 96 | How often | once a day per address per crew, 50 a day per admin across crews, and two asks at once are counted one after the other. A corrected address is another one, and changing it back, or removing and adding them, isn't; a failed one doesn't count | count by person; forget the old address; count across crews; ignore one on its way; count failures; a shorter day; no limit; per crew; between admins; don't hold the count |
| 97 | The note is plain text with no web link | `https://`, `www.`, a bare `evil.com`, a wide dot and an email address are refused, naming the bit; times, prices and "..." aren't | only `http`; don't normalize; any dot; check nothing |
| 98 | What goes in the email, and when it doesn't go | what it says, read as it is sent; recorded by whoever holds the event; one already sent isn't sent twice; joined, removed, corrected, archived, or its inviter no longer an admin: not sent, and it doesn't count | any claim; record nothing; send twice; send in each of those cases |
| 99 | One that fails says so, and one that must wait does | refused, five tries, or a worker that stopped each time: failed, and open screens hear; a wait doesn't use up a try and is a day at most; what ended goes after two days | show nothing; tell nobody; miss the last try; keep it after a correction; use up the try; any attempt; no cap; prune what waits |
| 100 | The admin's list in pages (P1-13) | every trip and competition once, undated first and then the latest, with how many are in it; 100 a page at most; the names when one is opened, for admins only, and one that isn't there is refused like somebody else's | start over; skip ties; no limit; give anyone the names; answer for a missing one |
| 101 | Two people with one name (#1559) | which of some names more than one current person has, whatever the capitals; nothing to an outsider; someone who left doesn't count | compare capitals; read as its owner; count former people |
| 102 | An open crew still asks its admins (D14) | no login sets `join_policy`; with it `open`, someone on the crew link waits for an admin and sees nothing | let an admin set it; count someone waiting as in |
| 103 | An older entry never replaces a newer one (P1-28) | scores, hole winners and skins: the older one arrives last, or both at once, and the newer stays, with no live message and nothing queued; the same entry twice is accepted twice; the stored one wins a tie; a save that sends no time counts as made now | drop the order, on each table; the last wins a tie; write the old row again; let a timeless save keep the old time |
| 104 | A cleared cell is empty, and stays cleared | one score, cleared: the game hasn't started, its player and match can go, and the scores key is an empty game's; a late older score doesn't bring it back; an older clear leaves a newer score | forget clears, for each table; clear whatever is there; count a clear as played; let it hold the player |
| 105 | A clear or a reset at the same moment as a score | whichever lands first, the newer one holds | no lock on the cell; no hold on the game |
| 106 | A reset removes what came before it, once (#1795) | late older scores are refused; sent twice, it removes nothing new and leaves a later result; one asked for before the game was finished is refused | take everything; don't remember it; run it again; undo the finish |
| 107 | An entry's time, and who may clear | more than a minute ahead is refused; a few seconds isn't; an outsider learns only no, and sees no clears; a player clears only their own | any time; anyone; tell an outsider; show everyone |
| 108 | Taking a player out of a game that has scores (P2-04) | whoever runs the game; the seat, its scores and its clears go together and nobody else's do; asked twice, the second does nothing; a player of another game isn't touched; a late score is refused | anyone in it; anyone at all; everyone's scores; leave the seat; any game's player; any game's seat |
| 109 | Only before it is finished, and only what is theirs alone | refused once finished, open for corrections or not, and for a match with a hole in it or a group that has played; a score or a finish at the same moment | finished or not; allow a correction; break up a match; don't hold the game |
| 110 | The sheet a game was started from | set when the game is made, read by whoever sees it, never changed | let it change |
| 111 | No login deletes a score row (#1799) | `score_entries`, `match_hole_outcomes`, `skins_hole_outcomes`: a clear, a reset or taking the player out is the only way | grant it back, on each table |
| 112 | Asking for a finish (P2-10) | someone playing who can't finish it themselves: not an outsider, a member who only watches, the organizer or an admin; asked again it stays as it was; not a change to the setup | anyone who sees it; whoever runs it; a login writes it; count it as setup; queue nothing; start over |
| 113 | Once nobody has scored for three days | a score or a clear counts from when it arrived, however old its own time is | any time; by when it was typed; clears don't count |
| 114 | Only a game that is on and has a score | no score yet, finished, and a competition's are refused | with no score; a competition's |
| 115 | What calls an ask off | a new score, a correction, a clear, a hole, a reset, a finish; not a dropped old score, nor another game's | nothing does; each one doesn't; every game's |
| 116 | Finishing three days after the ask | woken early it waits, however long; only the worker that holds the event; a result from other scores is refused; told twice it does nothing | don't wait; a day at most; use up a try; let a login; any claim |
| 117 | A score at the last moment, or the same one | it calls the finish off; a later ask starts from its own time, and brings a later event forward, never back | don't look again; two events; leave it later; put it back; don't hold the game |
| 118 | Golf is looked at seven days after a score (P2-09) | the first score queues it, later ones write nothing; one that found holes missing is done, and the next score or clear queues another; not a score sheet's, a competition's, or a correction | queue nothing; every game; a competition's; a finished one |
| 119 | It finishes when the round is in | not before seven days, with holes missing, or if they went missing since; no login does it | don't wait; holes missing or not; don't ask again; let a login; a score sheet too |
| 120 | A score at the last moment, or an ask first | the score puts it off seven days; with an ask, the earlier of the two | don't look again; the later of the two |
| 121 | A name is a guess until someone chooses it (P2-08) | `accounts.named_at` is empty at sign-up, whatever Google or the email gave; changing the name sets it, keeping the same one too; a new face doesn't; a login can't write it | set at sign-up; any change counts; a login writes it; never set |
| 122 | The free sheet is saved once | under the phone's own game id: its players in order, which is me, its scores, on my Home; sent again, or twice at once, it's done and nothing changes, a crew since then or not; another login is refused and sees nothing; signed out is refused | refuse it again; tell anyone it's done; a crew hides it; forget which is me; touch the scores |
| 123 | A free sheet is small, whole, and not from the future | 1 to 4 players and 2,000 scores at most, me one of them, a score for nobody saves nothing; a time ahead of the server's becomes the server's | each limit; take any player as me; keep the phone's time |
| 124 | The name you pick is a new account's only | the player you are, or the name you type if you aren't playing; new with no name is refused and saves nothing; an account with a chosen name keeps it | don't take it; save without one; rename everyone |
| 125 | A game into a crew: what was played stays | stroke play, a 2v2 match and skins, on and finished: scores, holes, groups, matches, strokes and results are the same rows; the owner's seat is their person, a matched name is that person, any other stays a name | lose the scores; lose strokes; leave the owner a name; ignore the match |
| 126 | Only its owner, into a crew they're in | not an admin of that crew, a stranger, a crew they aren't in or an archived one; not a person of another crew, one person as two players, or another game's player; refused changes nothing; sent twice it's done; never to another crew | each guard; no organizer; refuse the second; say it moved |
| 127 | A new crew from a game (D46 (10)) | only its owner; each name with an email is invited, an account or not, admin if picked, and sees nothing until they tap Join; no email is sent; a name without one stays a name; one bad email leaves no crew behind; sent twice, one crew | anyone; in at once; drop the role; leave the seats; make another |
| 128 | Which crew a game is suggested for | only crews the caller is a member of now, and only when exactly one has exactly one person for every typed name; capitals and spaces at the ends don't count; another account's crew with the same names is never suggested; nor one they've left, an archived one, or either of two that match; a crew's name is never looked at | each condition; every crew; a crew they left; its name |
| 129 | Not now | said once, by the game's owner, for that game only, and it ends the offer of a new crew on all of theirs (Zach, 29 Dec); not a change to the setup; the game can still go in a crew | ask again; count it as setup |
| 130 | The email check for a crew from a game | yes or no, for the owner of a game with no crew; one sixty an hour with the crew's check; never from a login | anyone's game; don't count it; let a login |
| 131 | Who may sign up while it's being tested | only an address on `private.sign_up_allowlist`, whatever its capitals; an empty list lets nobody in; no login asks or reads it | everyone; open when empty; let a login ask; let it read; the sign-in service can't ask |
| 132 | Stats: games played and won, and rounds of golf (P3-02, migration 016) | score sheets: the first wins, everyone in a tie, both of a pair; a guest isn't listed; someone with no score didn't play; a game with one player's score isn't counted, nor one that isn't finished; the three golf formats are a round and never a win; every other type isn't counted; the most wins first; since the first game | a tie with no winner; a pair that never wins; list a guest; count no score, alone, or unfinished; golf won; a format missing; every type; since the last; by name |
| 133 | Who sees a crew's stats, and of what | its members, one who wasn't in the game too; an outsider, someone who left and a deleted crew are refused, an archived one isn't; a trip's, a competition's and another crew's games stay out; whoever left is still listed; no login picks the games itself | anyone; a trip's; a competition's; every crew's; no crew at all; a login picks; drop whoever left |
| 134 | The crew with everyone in a game but one (P3-13) | the rules of row 128, one short; two of the crew must have played, the owner only if they're playing; a crew with everyone comes first; two that fit suggest nothing; no login asks for two short | one of the crew will do; the owner counts anyway; any number short; one person in two seats; anyone's game; ask again; offer it before the one with everyone; the first that fits; a login picks how many |
| 135 | A crew and its people, with no game (P3-02) | under the phone's own id; the maker is its admin, everyone else is invited, an account or not, and sees nothing until they tap Join; no email is sent; one bad email leaves no crew behind; sent again, or twice at once, one crew and nothing added; another login, one of the invited too, can't take its id | the maker not an admin; refuse it again; tell anyone it's theirs; add more; invite nobody |
| 136 | The email check for a new crew | yes or no, for someone with an account; one sixty an hour with the other two checks, for each login; never from a login | anyone; don't count it; let a login |
| 137 | The Crews tab's list | only crews the caller is a member of now, an archived one marked, a deleted one gone; last played first, then the newest; everyone counted, the invited too, and three others by name; a trip's or a competition's game is never told to the crew | everyone's crews; count the suggested, or whoever left; the caller among the others; a trip's; a competition's; by the day made; ignore a game that's on |
| 138 | The copy a correction keeps (P3-16, migration 017) | made when a finished game is opened, once: opening it again keeps the first; the game says which; not a change to the setup; gone with a Cancel, a Save, a reset or the game; none for pick'em, brackets and the other types until Phase 5 | none; copy again; count it as setup; keep it when the game closes; keep it after a reset; let it outlive the game; every type; not a score sheet |
| 139 | Canceling a correction puts the scores back | scores, holes and skins, changed, cleared and added, by the player and by the organizer: every row as it was, with its id, who entered it and when; the result and the day it finished don't move; phones hear only that it closed; an entry by someone deleted since comes back as nobody's | forget each table; keep what was added; sign them as the canceler; finish again; send each score; send each hole; leave the signal on; keep the deleted name |
| 140 | Who may cancel, and what | whoever runs the game, not a player who typed a fix, a member, an outsider or anyone signed out; only while it's open, and only the correction they were looking at; two at once, one closes it; one with no copy can't be. No role reads or writes a copy, our server's too | anyone; whoever may score; any correction; an old one; a login reads the copy; a login names one |
| 141 | It closes without asking only when nothing is different | nothing typed, or typed and put back; a change, a clear or an addition from another phone answers "changed" and undoes nothing until they're sure | never ask; always ask; count a new time; ignore holes; ignore skins |
| 142 | What is on its way when a game closes never lands in it | a fix, a new score and a clear that waited for a Cancel or a Save are refused; one typed before the Cancel is dropped, even with the game open again; a fix that was first is undone; an outsider can't tell a finished game from an open one | forget the Cancel; an old clear counts; no second look, on each table; only for new rows; not for clears; don't hold the game; tell an outsider |
| 143 | A Cancel is refused when what the result stands on changed | the settings, strokes, a match's worth or its result, a place; put back, it goes through; a new name is no reason | look at nothing; not players; not matches; not results; count the name |
| 144 | A correction nobody comes back to closes (P3-16) | a day after its last change, or after it was opened: with nothing different it just closes, else it is saved; the day it finished stays; one that made no result is looked at again a day after the next change; no login does it | queue nothing; don't wait; never; save when nothing changed; by when it was opened alone; by the last score alone; close over a change; over changed settings; let a login; finish on another day; forget the next change |
| 145 | A change at the same moment as that save | one that landed first puts it off a day; one behind it is refused, as behind a person's Save, so the result and the scores agree | don't look again, on either side; don't wait, saving or closing |
| 146 | Which corrections close by themselves | not a competition's, not a pick'em; one that was open when 017 ran gets its day from then, and is saved, since it has no copy | a competition's, opened, changed or queued; a pick'em; forget the open ones; give them no time |
| 147 | Renaming a finished game | whoever runs it, finished or being corrected; not a player or an outsider | lock the name; anyone, through the function or the policy |
| 148 | Who changes a crew (P3-03, P3-06, migration 018) | any admin renames, recolors, changes the icon, archives, brings back, deletes and restores; a member, an outsider and anyone signed out do none of it | any member; anyone who can name it; no restore |
| 149 | Everyone in a crew is told of a change, once | each member with an account, on their own topic, with the crew as it is now; not the invited, the suggested, an outsider or someone who left; a save that changes nothing tells nobody; gone for good tells all of them (021) | tell nobody; the suggested; ignore the color; ignore archiving; tell of nothing new; say nothing when it's gone; tell only its admins |
| 150 | An archived crew takes nobody new, and starts nothing | a personal invite, approving, a new link, adding, suggesting, a new game, a game put in it: refused, and the preview says so; declining works; brought back, all of it does | each of the first three; a preview that looks fine |
| 151 | What was on in an archived crew is played to the end | a score, and a correction; in a deleted crew neither; restored, it's archived as it was | archiving stops scoring; deleting doesn't |
| 152 | An archived or deleted crew keeps its look, and its dates are the database's | name, color and icon refused; a client's date becomes now, and said twice the first stays; a member learns nothing | archived may; deleted may; only the name; the client's date; the day moves |
| 153 | Delete everything now is for a crew that is deleted already | refused on one that's on or archived, and to a member or an outsider; a Restore a moment before wins; at once its admins neither see it nor bring it back; one purge, due now; then the crew, its games and its people go, and nobody's own games | any crew; anyone; admins still see it; queue nothing; leave the signal on; don't hold it |
| 154 | Every key to a person, a game or a crew has an index (018) | read from the catalogue: an index that starts with the column and covers every row that has one, or a stated reason; none is left out today | a new key to each of the three; an index for some of the rows; one that starts with another column |
| 155 | A large crew goes 200 games at a time (018) | 450 games take three calls, one waiting at a time, and the crew goes with the last; nothing goes within its 30 days | all in one go; stop after the first; a crew on its first day |
| 156 | Nobody brings back a crew once a purge has started on it (018) | past its 30 days, purged yet or not, an admin's Restore changes nothing and our server's is refused; a Restore from the last second is refused if the purge got there first, and if it was first itself every game is still there | admins can for as long as it's there; only the policy says so; as of when the request began; the purge doesn't hold the crew |
| 157 | A purge that is cut off carries on (018) | a stopped call deletes nothing and goes again; a run that ends before it can say so leaves the next call waiting; after five failed tries another is queued; one is always coming until the crew is gone | forget the next call; give up for good |
| 158 | Two runs on one crew take turns (018) | 450 games: 200 each and one call waiting, then the last 50 and the crew, and neither run fails | don't hold the crew |
| 159 | A purge sends nothing about what it deletes (018) | its admins hear that it's gone, then nothing is sent; a delete anywhere else still tells people. Row 154's test also refuses a new delete trigger that sends without asking | it tells of all of it; nothing is ever told |
| 160 | Stop takes them out of every crew that asked, and nothing else (P3-07) | invited or suggested, emailed there or not: with results a past member, without gone, and no crew keeps the address; a crew they joined, and everyone else, untouched; allowing again puts them back in none | the row goes, results or not; only where they were emailed; everyone; allowing does nothing |
| 161 | No key, no email | a missing key, another key, a missing hash, and an address where the hash goes: refused, and the send is still there to try again; the stop functions refuse another key too | a missing key passes; a missing hash passes; any key |
| 162 | A stopped address isn't emailed, however it got there | saved by a direct call: caught when it's asked for, and before the send when it was asked for with no key, and taken out as if they'd pressed it then; stopped while one was on its way; an account with the address lifts it once it's confirmed, the stop page says so once they're invited again, and a later stop counts | the stop page doesn't know; asking doesn't check; sending doesn't; they stay; any account lifts it; always lifted; never lifted |
| 163 | Only a refused address starts the 30 days, and only an invite really on its way ends them | our mistake and five failed tries: no count; over the admin's or the address's limit, or held before it went: it runs on from the same day; queued or corrected: it ends; refused again: a new one | any failure starts it; a refusal doesn't; asking ends it; sending doesn't; one held ends it; a corrected one keeps it |
| 164 | Three a day to one address, from all crews together | a fourth crew is refused, one on its way counts and a failed one doesn't; asked for with no key, the check before the send holds; two admins at once: one of them | no limit; sending doesn't check; nobody takes turns |
| 165 | An invite is answered by whoever has shown the address is theirs | the card, Join and Dismiss go by the confirmed sign-in email: not unconfirmed, not someone else, not a suggestion, not an archived or deleted crew, not one they're in; a copied link is enough for a card and being listed isn't; declined: no card, link or email, and an old link brought back stays over; Admin counts only when confirmed | a crew they're in; unconfirmed; everybody's cards; anyone declines; an archived crew; a suggestion; tell nobody; a new link; an email; the old link; an unconfirmed admin |
| 166 | What the page behind the link says | who asked last, while they are still in the crew, and a login can't sign for someone else; who it is for only to someone signed in; the invited address too, while the invite works, and never all of it; someone in the crew already gets their name there and the crew, unless it's deleted | whoever made the link; someone who left; sign for anyone; a dead link gives the address; a stranger reads the name; the whole address; a short address; a deleted crew |
| 167 | Nobody but our server asks who stopped | no login or signed-out caller runs the four stop functions or reads the list, the key's mark or the sends; an admin can't read the hash; the check shares the sixty email checks an hour, by the number of addresses | a login asks; an admin reads the hash; don't count it; a long list is one check |
| 168 | With no hash, once a day from a crew still holds | asked for with no key: queued; asked again by another admin: refused; the one that was asked for still goes. (Its other half, on the old `invite_to_send`, went with that function in 021; row 176 checks that it's gone) | look only at the address |
| 169 | An admin sees past members, with how many games and when (P3-14) | finished games only, on a trip too, and the day of the last; nobody's games: 0; by whole name whatever its capitals; a page at a time; not a member or an outsider; an archived crew's can be looked at | a game that's on; everyone in the crew; capitals count; no next page; any member |
| 170 | A past member is invited back as the same person | the same row, invited, as a member whatever they were, and joined they have their results and old trips; refused to anyone but an admin, for a bad email, one of someone here, an archived crew and anyone who isn't a past member, and nothing changes | any member; an archived crew too; still marked as gone; anyone |
| 171 | A request is approved as a past member | from the link, the login goes on that person and they're in; a member's suggestion, its email does and they're invited; the request goes, and the trips it was on stay; refused for a past member of another crew, an email of someone here, and someone who is invited already; dismissed, nobody comes back | don't look at them; of any crew; lose the trips; two answers to who they are |
| 172 | An admin sees who is waiting, and their email only while they wait | the first first, who suggested them or that they came by the link, and who they're invited as; an unconfirmed email is neither shown nor matched; in or dismissed, no email; Crews counts them for an admin, 0 for a member and in an archived crew; not a member, the one who waits, an outsider, or a deleted crew's admin | show or match an unconfirmed one; everyone; any member; no next page; a deleted crew's; a number for a member; for an archived crew |
| 173 | A crew has one link, and a reset ends it once | the same for every admin; reset gives another and the old one is over; the same reset again, or two at once, gives that one; one that has run out is replaced; not a member, not an archived crew | any member; a new one each time; a reset that does nothing; nobody takes turns; one that has run out |
| 174 | A crew made from a game has the id the phone made | sent again: the same crew; a game with a crew: that crew, and nobody added; an id that is a crew already: refused, and nobody added; with no id it still works | ignore the id; add people to the crew that's there |
| 175 | The only one who has joined doesn't leave | refused when the others are invited or gone; two at once: the second is refused and the crew stays; a deleted crew holds nobody | anyone leaves; the invited count; nobody takes turns; a deleted crew holds them |
| 176 | A function dropped and made again can be run by whoever could before | read from the catalogue: a login, and nobody else, for each of 021's three, and the old form of each gone; and every migration that drops and makes one states its grants in the same file | forget the grant; signed out; everyone; leave the old form; a file with no REVOKE, no GRANT, or only a comment |

**Two lessons from the review's survivors, for whoever writes these:** a refusal reached through a second guard
proves nothing about the first (rows 13, 36, 44 and 47 each had one: assert from a login, or with arguments,
that only the guard under test can stop); and a check must run with the platform's defaults on (row 35 was
green on plain PostgreSQL and false on Supabase).

**Catalogue guards** (each a loop over `pg_catalog`, so a new table can't be missed):

- every table in `public` has RLS on, and a stated grant (`migrationGrants.guard.test.ts`, carried);
- no policy is `FOR ALL`; every UPDATE policy has a `WITH CHECK`;
- no function in `public` or `private` is executable by `anon` or `PUBLIC`, except `invite_preview`; none of
  the worker's functions (a list in the test: `claim_events`, `finish_event`, `write_standings`, `purge_crew`, `enqueue`, 007's four, 015's
  `email_has_account_for_game` and `may_sign_up`, and 016's `email_has_account_for_new_crew`) is
  executable by `authenticated`; every function `authenticated` can execute is in a list in the test, so a new
  one is a decision; every `SECURITY DEFINER` function sets `search_path = ''`. Run with Supabase's default
  function grants on;
- no client has DELETE on `crews`, `trips`, `competitions` or `games`;
- no function's source reads or writes a `pmdf.` setting, and `private.signals` has no grant to a client role;
- no client has INSERT on `people`, or INSERT or DELETE on `person_contacts` (D46);
- **every function `authenticated` can execute answers about the caller (#28), tested by behaviour, not by its
  text:** for each one that takes an id, an outsider passes the ids of a crew, trip, competition and game they
  have no part in, and gets false, nothing, or a refusal; the same call by a member of that crew gets something
  else. (Trigger functions and `home_refresh` are not executable by a client and are out of scope; a comment
  mentioning `auth.uid()` satisfies nothing.)
- every CHECK over a stored-name set equals its library's array (section 7);
- no `uuid` column named `*_id` lacks a foreign key, outside an allowlist that says why (`events.payload` holds
  ids on purpose: an event may outlive its subject).

**A guard that would be decorative, so isn't written:** "every helper is `STABLE`", "every id is a `uuid`".
The baseline is one file; a reviewer reads it. Ask of each new guard what would have to be true for it to fail.

---

## 17. For Zach

**Ruled (Zach, 20 Dec).** These were open in drafts 2 to 6 and are now built as ruled; they keep their numbers.

1. **Does a crew's admin see a trip they aren't on? No: the Teams model.** A crew is a team; a trip or a
   competition is a private channel. An admin who is not one of its people can't see it, its games, or anything
   in it (D44). What an admin has instead, as a Teams owner has under Manage team: a list of every trip and
   competition in the crew with its name, kind, dates, status, organizers and how many are in it (`crew_events`, a
   page at a time; who, by name, when one is opened: `crew_event_people`), and
   the delete, under the same rule as its organizers' (a played one can't be; Delete crew still removes
   everything, and its confirm can count them from that list). An admin who needs someone off a trip she isn't
   on acts through the crew: removing them from the crew takes them off its upcoming trips (D16).
2. *(Retired by D46.)* Nothing is linked by email at sign-up still holds (D38); the rest of this item was
   about placeholders, which no longer exist in a crew.
3. *(Retired by D46: the admin merge and `leave_game` are gone.)*
9. **Who may add a game.** A crew game: any member. A trip's Just for fun game: **anyone on the trip**, and
   only the trip's people see it. A competition's game: its organizers.
10. **Any crew member can start a crew competition** and becomes its organizer.
14. **A person edits their own name in a crew; admins edit anyone's.** Nothing else on your own row.
27. **Only admins create invites.** A member can't invite someone outside the crew to a trip. A member
    suggests them to the crew with their email, an admin approves, and the organizer adds them to the trip.
    (D46 (3) retired the other way in: nobody is a name on a trip. Someone with no email plays as a name in
    the trip's competition or in one game.)
6. **Detaching a competition from its trip takes its games with it and copies the trip's invited people into
   Who's in** (D45 (8)). After a trip, its cup can stand on its own in Events as the crew's record, while the
   trip keeps its lodging, agenda and receipts.
8. **A person added to a trip is a draft until its organizer invites them** (D45 (4), D27 (5)). Organizers list
   a few names while deciding, and nobody should see a trip they are then taken off.
20. **An invite is to the crew only** (D45 (4), revising D38's trip invite and p-InviteTrip). You join the crew
    first; a trip's organizer then adds and invites you in the app. `accept_invite` writes no trip row.
33. **No invite names a trip or a competition** (D45 (4)): the columns are gone, and with them draft 7's rule
    about which admin could write one. D14's guardrail asked that invites be able to target a competition for
    open crews later; that is now a column to add then, not one to carry now.
13. **A crew that loses its last member is deleted** (D46): the same soft delete, purged 30 days later. The
    last admin still can't leave, or delete their login, while the crew has other members (D16), unless the crew is
    itself deleted (D50).
5. **Someone who left has the state `former`** (Zach, 21 Dec): with `left_at`, off the Members list and the Player
   pool, added to nothing new, and on their old results by name.
47. **A crew made from a finished no-crew game asks for the names' emails** (Zach, 21 Dec, D46 (10)). Everyone but
   its maker was a name on that game. Each name opens the person sheet (name in this crew, email with the account
   check, role: Zach, 22 Dec), and the maker carries the ADMIN chip under their face; each name given an email is
   invited and takes over that name's seat in the game, an address with an account the same as any other: they
   join by tapping Join (Zach, 28 Dec); a name left without one stays a name on the game. One function, `create_crew_from_game(game, name,
   color, mark, people)`, run only by the game's maker, does it in one transaction. It is the one place a name
   becomes a person, because it happens as the crew is made, before the game has any other audience. Adding a
   finished game to an existing crew keeps Who's who as drawn (p-AddToCrew; Zach, 22 Dec; headed Players since 29 Dec). Built in
   migration 015 (Phase 2, Part C). A crew made with no game is `make_crew(crew, name, color, mark, people)`, in 016: the same
   people, invited the same way.

**Open.** Everything below is this design's choice where no D-number or ruling settles it; each is one place
in the SQL. Items 1 to 3 were the places two decisions pulled apart, and are ruled above.

**Decisions this pass made that no D-number settles.** Each is one place in the SQL; say if any is wrong.

4. **Competition kind and stage kind are two sets** (cup, series, bracket; head_to_head, standings, bracket,
   series), replacing draft 1's one set (`cup_head_to_head`, `cup_standings`, …). With stages in the schema,
   "head to head" stored on the competition and again on its stage would be one fact in two places.
7. **In planning applies to a trip's competition too.** D36 (2) doesn't say; D41 says no trip-specific
   competition code.
11. **v1's Owner-only acts** (re-credit) go to the competition's organizers and the crew's admins. D21 has no
    Owner.
12. **A competition with a result can't be deleted**, only canceled (D10's word). Deleting an unplayed trip
    competition leaves its games on the trip as Just for fun; deleting an unplayed crew competition deletes
    its games, because left behind they would show to the whole crew.
15. **A crew game is always Locked** for score entry; D28 (6)'s Open setting exists on trips and competitions.
16. **What is in the Phase 1 baseline.** Appendix B's 33 tables, plus pick'em and brackets by Appendix C's
    rule. Trip planning, receipts and News are **not**: their tables arrive with Phase 6's migration, by the
    same rule, when the itinerary's new shape (D29 (8)) is known. Draft 1's section 10 ("one migration builds
    the whole schema") and Appendix A ("carried in shape") left this open.
17. **Accounts are readable by crew-mates** (display name and face only), so a face can be drawn. Notification
    settings and the app-admin flag are in their own tables.

**Added in draft 3** (safe defaults taken while fixing the review's findings; none is settled by a D-number).

18. **A trip with a played game can't be deleted** (`delete_trip` refuses). What an organizer does with such
    a trip instead (nothing, or an archive) is not ruled; deleting the crew still removes it after 30 days.
19. **Who deletes a played game.** Outside a competition: whoever runs it (J2-a's Delete this game). Inside
    one: the competition's organizers only, since it changes the standings.
21. **Who writes stored results:** whoever runs the game, never a plain player (section 5's table). If Phase 0
    finds v1 recomputing stored match rows when a plain player scores, that becomes the worker's job.
22. **Anyone signed in can add a course**, as today, and a course has no author column (every login reads
    every course, so an author would show account ids to everyone). X8's edit history, Phase 4, is where
    "who" goes.
23. **An archived crew refuses new requests from its crew link**; a personal invite into an archived crew is
    refused too, and works again once the crew is back (Zach, 30 Dec 2026, migration 018; it used to work).
24. **A cup's first stage is head to head or standings; a bracket stage may only follow.** A series is one
    series stage. `create_competition` refuses a bracket competition (Later-26).
25. **A push endpoint follows whoever is signed in on that browser**, so a second login on one phone takes
    the pushes and the first stops getting them there. Moving an endpoint another login holds needs the
    subscription's two keys, which only the subscribing browser has and no policy exposes; naming the
    endpoint alone moves nothing. What is left: someone who has the endpoint **and** both keys (that is,
    that browser's own storage) can move it. That is the same as having the phone, and is accepted.
26. **A Suggested person can be on a trip and nowhere else** (not a player, organizer, captain or team
    member) until approved. D21 puts them on the trip only.
28. **A game emptied back to nothing is un-credited.** If every score and result is deleted from a game that
    is not complete and not being corrected (a full reset), its credited roster is cleared, and finishing it
    later credits through the teams as they stand then. A correction never does this. So a trade, then a full
    reset and replay of a game, credits the new teams; whether a reset should instead keep the first roster is
    not ruled (v1's behaviour on reset is unconfirmed). The reviewer's view: reasonable, since a game wiped to
    nothing and replayed is a new play. Its catch: a game's organizer can reach by hand what section 5 reserves
    to the competition's organizers (re-credit), with no `game_recredits` row, at the cost of destroying and
    retyping the game; that organizer can already write the game's `competition_points_earned`, so it adds no
    real power. To close it: undo the stamp on a once-completed game only when the caller runs the competition.
29. **The first finish with anything in it is the finalize for crediting.** Completing a game that holds even
    one score freezes the roster, so completing early and reopening before teams are made leaves that game
    crediting nobody until the competition's organizers re-credit it. The database can't tell this from a real
    first finalize, so the app's finish button is the guard: it should not finish a competition game whose
    competition has no teams yet.

**Added in draft 7** (choices made while applying the rulings).

30. **An admin who is one of a trip's or competition's people runs it as its organizers do** (D21). The
    ruling covers an admin who is not in it. If an admin on a trip should be a plain trip person unless made
    an organizer, that is one condition in `can_manage_trip` and `can_manage_competition`.
31. *(Retired by D46.)*
32. *(Retired by D46.)*
34. **Re-credit** (item 11) is the competition's organizers', and an admin's only when she is one of its
    people: the Teams model takes the rest of "and the crew's admins" away.
35. **An admin not on a trip can't take one person off that trip**; she removes them from the crew, or
    deletes the trip if it has no result.

**Added in draft 8** (safe defaults taken while fixing the review of draft 7).

36. *(Retired by D46.)*
37. *(Retired by D46.)*

**Added in draft 10** (choices made applying D46).

38. **A competition's name is a row in `competition_names`**, not a person and not a kind of Who's-in
    person row. Seats, team rows, the credited roster and individual standings each take "a person or a
    name". A name is unique in its competition whatever the case.
39. **A name is removed only while it has no seat in any game.** Once it has played it stays, as its seat's
    name; it can be renamed. Removing a name with results (and what happens to them) is not ruled.
40. **A captain is a person.** A name can be on a team but can't be its captain: a captain's job needs a login.
41. **A re-credit can move a name's credit as well as a person's** (`game_recredits` takes a person or a
    name, as seats, teams and the roster do).
42. **A Suggested person needs an email** (or a login, from the crew link), since approving them makes them
    invited and an invited person has one.
43. **An invited person with results who is removed becomes `former`** with their email deleted, so that
    address can be added again as a new person. Their old results stay on the old row; moving them is D46
    (9), Later.
44. **Deleting an unplayed competition on a trip turns its seated names into the games' own typed names**,
    since the trip keeps those games and the names go with the competition.
45. **Later, recorded and not built (D46 (9)):** moving results from a name, or from a wrong entry, onto a
    crew member; trip names for people with no email.

**Added in draft 11.**

46. **An admin can't add a second entry for an address that is already a member's sign-in.** The reviewer
    offered catching it or accepting it under D46 (6); it is caught, because the check was needed anyway for
    approvals. It reads `auth.users` from a definer function and says only "someone in this crew already has
    that email", never who. Unconfirmed until P1-08 runs it on a Supabase stack: that the function's owner
    may read `auth.users` there.

**What draft 1 had wrong** (corrected above):

- "A game with no crew is seen by its players with an account." Under D37 a no-crew game takes names only, so
  the only login on it is the one that made it. It belongs to that login.
- "`member`: in the crew, with an account" as the only state with a login. Someone who asked to join from the
  crew link has a login and is Suggested.
- One `is_organizer_of(thing)` helper. That is the typed target question 3 rejects; there are three helpers.
- "Stored standings, written when a result changes" read as a database job. The engine that computes standings
  is TypeScript and must not be written twice, so the database queues one compute and the worker writes.
- "One topic per person". Home's topic is per login; a person is per crew.
- The table in section 6 gave a competition's games to "its people" with no mention of In planning.

---

## Appendix A. v1 tables, and where each goes

| v1 table | New home |
|---|---|
| `users` | `accounts` and `account_settings` (logins), `people` (one per crew, D46 (8)), `person_contacts` (an invited person's email). BBMI's guests with no email become `former` people, with no `person_contacts` row (section 12) |
| `circles`, `circle_members` | `crews`; membership folds into `people` |
| `circle_events`, `circle_courses` | not carried (stubs) |
| `trips`, `trip_members`, `trip_departures` | `trips`, `trip_people` (travel details on the trip person) |
| `competitions`, `teams`, `team_assignments` | `competitions`, `competition_stages`, `competition_people`, `competition_organizers`, `teams`, `team_members`, `competition_standings`. `scoring_model` becomes the stage's kind; `color` a name, `color_dim` dropped; `team_visible_from` dropped (team chat) |
| `games`, `game_participants`, `game_delegates`, `play_groups`, `game_matches` | `games`, `game_players`, `game_organizers`, `play_groups`, `game_matches` (sides as columns), `game_credited_roster` (was `games.credited_roster`) |
| `score_entries`, `match_hole_outcomes`, `skins_hole_outcomes`, `game_results`, `game_recredits` | carried in shape (#27), pointing at players; typed ids become foreign keys |
| `pickem_*`, `bracket_*` | carried by Appendix C's rule; brackets dormant (Later-26) |
| `courses`, `golf_courses` | global course data, as today |
| `game_type_templates` | not carried; game types live in code (#440) |
| `expenses`, `expense_splits` | carried, pointing at people (Phase 6 builds on them) |
| `date_polls`, `date_windows`, `date_poll_votes`, `ideas`, `idea_votes`, `idea_lodging_options`, `archived_ideas`, `catalog_ideas` | trip planning, carried in shape for Phase 6 |
| `schedule_items`, `logistics_items`, `quick_info_tiles` | trip itinerary and info, Phase 6 |
| `news_posts`, `news_reads` | carried; News's place is decided in Phase 6 (D36 (3)) |
| `messages`, `chat_reads` | not carried (chat retired, D28 (3), D23) |
| `invites` | re-designed: to the crew only (D45 (4)); a personal invite or the crew link; `max_uses`, `expires_at` (guardrails) |
| `push_subscriptions`, `push_send_log` | `push_subscriptions` keyed by account; the log carried under the event queue (`events`) |
| (new) | `home_items`, `events`, `app_admins` |
| `api_usage_daily` | carried |

## Appendix B. The baseline's SQL

`docs/specs/CREWS_FOUNDATION_SCHEMA.md`: B1 schemas, B2 accounts, B3 crews and people, B4 trips, B5
competitions, B6 courses, B7 games, B8 scores and results, B9 invites, Home, the queue and push, B10 helpers,
B11 policies, B12 triggers, B13 live updates, B14 the functions the app calls, B15 what was checked.

## Appendix C. Tables carried by rule

Not written out in Appendix B. Each is built from its v1 definition by these rules, and nothing else changes:

1. Every `text` id becomes `uuid`; every `REFERENCES` is kept and every id column without one gets one.
2. A column that named a user and is about **who played** becomes `player_id`, referencing
   `game_players (id, game_id)`. One that is about **who is on a roster or did the act** becomes `person_id`
   (or keeps its name: `entered_by`, `created_by`), referencing `people (id)`. Nothing references `accounts`.
3. A typed id (`x_id` + `x_type`) becomes one nullable foreign-key column per type and a CHECK that exactly one
   is set. A person, team or group id inside JSON becomes a column or a child table.
4. A stored choice gets a CHECK generated from its library (D42); `cancelled` is stored as `canceled`.
5. `GRANT ALL … TO service_role`, the client grants it needs, RLS on, and the policy class below. No `FOR ALL`.
6. A column that says who played is a seat (`player_id`); it never references `people` directly, so removing a
   person or a name never has to rewrite a score.
7. A table whose rows mean "this game has a result" adds its arm to `mark_started` and `clear_started`.

| Table | In the baseline | Key | Read | Write |
|---|---|---|---|---|
| `pickem_games`, `pickem_slate_games` | yes | `game_id` | `visible_game_ids()` | `can_manage_game(game_id)`; a slate result is a "started" arm |
| `pickem_picks` (`user_id` → `player_id`; `entered_by` → person) | yes | `game_id` | `visible_game_ids()` **and** v1's reveal rule: your own, or everyone's once picks are revealed. `pickem_picks_open` / `pickem_picks_revealed` keep migration 147's membership gate, re-expressed as "the game is in `visible_game_ids()`" | your own while picks are open; a proxy as v1's `_pickem_can_proxy_for`, with "captain" answered by `is_team_captain` |
| `bracket_entrants`, `bracket_entrant_members` (`user_id` → `player_id`), `bracket_matches` | yes, dormant | `game_id` | `visible_game_ids()` | `can_manage_game(game_id)`; a winner is a "started" arm; `game_results.entrant_id` gets its foreign key here |
| `push_send_log` | yes | none | service role only | service role only |
| `api_usage_daily` | yes | none | as v1 | as v1 |
| `expenses`, `expense_splits` | Phase 6 | `trip_id` | `my_trip_ids()` | D28 (6)'s `entry_policy`, as scores |
| `date_polls`, `date_windows`, `date_poll_votes`, `ideas`, `idea_votes`, `idea_lodging_options`, `archived_ideas`, `schedule_items`, `logistics_items`, `quick_info_tiles`, `news_posts`, `news_reads` | Phase 6 | `trip_id` | `my_trip_ids()` | `can_manage_trip(trip_id)`, and the member acts PERMISSIONS.md lists (suggest, vote), each as its own INSERT policy on the caller's own person |
| `catalog_ideas`, `golf_courses` | Phase 6 | none | global reference data, as v1 | none from a client |

**The re-credit function** (v1's migration 204, `recredits.*`) is carried by the same rules, with five
changes that are part of this design: it moves the credit of a person **or of one of the competition's names**
(`game_recredits.person_id` or `competition_name_id`, exactly one), finding the result through the seat; it asks `can_manage_competition` of the game's own competition; it
writes `recredited_by` from the caller; it signals `crediting_game` for its own statement (Appendix B1) so `result_credit` lets
its change to `credited_team_id` through; and it refuses with `55000`, never `40001` (CLAUDE.md Migration
Workflow 6). No client has INSERT on `game_recredits`.

The pick'em reveal rule and proxy rule are carried, not redesigned here: their v1 bodies (migrations 146, 147,
166, 167) are the spec, and `PICKEM-SPEC.md` is their document. Unconfirmed: that nothing in them depends on
the trip role names D21 retired; Phase 0 reads them.


# GAME_LOOP.md: Phase 2, the everyday game loop

*Approved by Zach, 26 Dec 2026 (D51, D52). Each part starts with a Phase 0 report and stops.*

**Models:** Opus for each part's Phase 0 report and for part A; Sonnet for the bounded tasks after it.

## 1. What Phase 2 delivers

Start a game, score it, finish it, look at it later, play it again. On a score sheet or for golf, in a crew or with
typed names, on a phone and on a desktop, with everyone in the game seeing scores as they go in.

**It doesn't deliver:** crew pages (Phase 3), the full Home, Events and You (Phase 4), competitions and series
(Phase 5), or trips (Phase 6).

**Which games (Zach, 26 Dec, D51):** Golf and the Score sheet (named Blank sheet until 29 Dec; the stored id is still `blank_sheet`), nothing else. The score sheet runs on a framework where a
game is a set of properties, so every later game is a definition and not a new screen. The properties are in
`docs/design/GAME_PROPERTIES.md`.

## 2. What Zach ruled for this spec (26 Dec, D51 and D52)

1. **Game Series is built first in Phase 5**, not here: it's a competition (D41). Until then a finished game has no Make
   it a series.
2. **The free sheet's game comes along when someone signs up.** They pick which name is theirs and carry on.
3. **Golf's side bets, and what a skin is worth, wait until after launch.** Their code left `main` with Quick Game (Zach,
   28 Dec, over "kept, not carried onto a screen"). It is on the `v1` branch at `4ff7c3aa`, and Later-44 brings it back
   (section 5c).
4. **No Cancel game:** Delete game does it. This drops D10's Cancel for a single game; a series keeps the word.
5. **Someone who joins late starts at a number you pick**, 0 unless it's changed. It's asked in + Add a player, once the
   game has scores. p-DealIn retires, with its choices of 0, lowest or pick. **A saved starting number counts as a
   score** (Zach, 28 Dec; #1822): anyone with one is ranked by their total, with or without a round. It still isn't a
   round. Someone with nothing saved, including a late joiner at 0, isn't ranked.
6. **Play again goes straight to a new sheet** with the same people, crew and rules. Who's playing can be changed
   behind the gear.
7. **The list of game properties** (`GAME_PROPERTIES.md`) is a good start, added to as games need it.
8. **A tie says so:** "Mom and Dad tied".
9. **A small Home comes with this phase:** Current, Recent, + Keep score before the first game, and a bar of Home, + and
   You (p2-Home, p2-HomeNew). A live score sheet game's card shows the standings: everyone's total, best first by the
   game's own rule, as many people as fit the card, then how many are left ("Mom 54 · Dad 30 · Kate 25 · 2 more").
   The Live badge is at the top right, on the name's line. A card in a crew names it under the game's name (P2-20). Someone with no score yet is only counted. Before the first score it shows the players' names. Golf's line is
   section 5a's. What isn't built yet isn't shown, here or on + Start: each tab, starter and kind of thing
   to start is added by the phase that builds it. Phase 4 finishes Home and You; until then You is a bare page with the
   person's name and Sign out.
10. **The four golf course screens wait for Phase 4**, which builds the course library (X8). Here golf uses today's
    course picker.
11. **The library of games stays out of the database.** It ships with the app and is never fetched, and we add to it as
    people ask for games. `games.sheet` has no CHECK, a departure from D42; a test holds the names.
12. **A new score calls off an asked-for finish** (section 6).

## 3. Rulings this spec follows

Where the plan's older text says otherwise, the later ruling wins:

| Topic | What holds |
|---|---|
| Score sheet | No tabs (6 Dec, over D32's folder tabs). The bar has Special rules once the game has some, for the organizer too (Zach, 29 Dec; P2-22), the gear and the crew dot |
| The gear | Scoring, Special rules, Players, then Finish game (golf: Finish round) just above the Danger zone; it saves as you go (p-NoTabsSoloGear; Zach, 29 Dec, P2-23). Golf's Course and Format are locked once there are scores, and a line under Game management says so. Skins locks Add a player and Remove from game the same way. A player with nothing to change isn't tappable (P2-24) |
| Someone who doesn't run the game | Special rules only, once there are some, and no gear (p-NoTabsSoloMember) |
| Who may score | Anyone playing a score sheet game outside a trip and a competition, for everyone in it. Golf: section 5a. In the crew and not playing: nobody (27 Dec) |
| No account | A public sheet for up to 4 typed names: no settings, no game picker, no Finish (7 Dec, p-ScorePadFirst). p-SaveFirst is retired |
| A finished game | One screen, just finished or opened later: p-FinishedAnatomy. No Share, no hide switch (D13) |
| Picking people | D37 and D40: Crew members, then Add names. No email at game time |
| People's names | The name, never "You", wherever people are listed with others: score sheets, results, players. Several boards still say "You won". A message spoken to the reader says "you": "You asked Zach to finish the game" (CLAUDE.md, rule 6; 27 Dec) |
| Keypad | `SCORE_SHEET_PATTERNS.md`, The keypad. No Rest key: an add-up sheet has no rule to fill by |

## 4. The screens

| Step | Phone | Desktop |
|---|---|---|
| First open, signed out | p2-FirstOpen; with a sheet on the phone, p2-FirstOpenBack | d2-FirstOpen |
| The free sheet | p2-FreeNames, p2-FreeSheet | the same |
| Sign up from it, and in | p2-SignUp, p2-SignUpCode, p2-WhichOne | d2-SignUp |
| Home, the small version | p2-Home, p2-HomeNew | d-Home, d-HomeQuiet |
| + Start: which game, which crew. A layer over the page you're on, never a page (Zach, 27 Dec) | p2-Start; Which crew? is on p-Main | d2-Start |
| Start, when nobody else playing is in the crew | p2-WhichCrewStart | the same |
| Who's playing, the layer's second step | p2-Who, with p-PlayersPick, p-PlayersAdd and p-PlayersOut for names | d2-Who |
| The sheet | p-BlankSheet, p-SheetNoCrew, p-SheetInCrew, p-Sheet10 | d-Score3 |
| Finish on the sheet, and what it asks; Low wins | Phase 2, 16a, 16d; p2-LowWins | the same |
| The end of a round of golf | Phase 2, 16e | the same |
| Behind the gear; tap a player | p-NoTabsSoloGear without Make it a series, p-SoloPlayer, p-SoloPlayerRemove | the same |
| Delete this game | p2-Delete, asked in place | the same |
| + Add a player once there are scores | p2-AddPlayer, with a Starts at row for each person in place of p2-StartingNumber | the same |
| Someone else in the game | p-NoTabsSoloMember, p-NoTabsRules | the same |
| Finished | p-GameOverCrew, p-GameDone, without Make it a series; a tie is p2-Tied | d-GameDone, without its series column |
| Correct scores | p-GameCorrect | the same |
| Your late score lost to a newer one | p2-Newer, p2-NewerMany, p2-NewerCleared | the same, under the table |
| No crew yet | p-NoCrewMatch, p-NoCrewNew, p-AddToCrew, p-CrewFromGame and its person sheets | the same |
| Never finished | p-AskFinish, p-AskedFinish, p-AskFinishOrg, p-GolfAllIn | the same |
| Your games, and All games on Home | p2-YourGames, p2-HomeAll | d2-YourGames |
| Golf: starting stroke play | p2-GolfStart, p2-GolfHow, p2-GolfHowNoCourse, p2-GolfWho, p2-GolfOptions | d2-GolfHow |
| Golf: scoring stroke play | p2-GolfScore, p2-GolfScoreDone, p2-GolfScoreNoCourse; the scorecard is p-Golf3CardStroke | d2-GolfScore |
| Golf: starting match play and skins | p2-MatchOptions, p2-SkinsOptions; the rest is stroke play's | the same |
| Golf: scoring a match | p2-MatchHole, p2-MatchHoleWon, p2-MatchScore, p2-MatchWon | the same, laid out as d2-GolfScore |
| Golf: scoring skins | p2-Skins, p2-SkinsWon, p2-SkinsLastTied | d2-Skins |
| Golf: finished | p2-GolfDone, p2-MatchDone, p2-SkinsDone | d2-GolfDone |

The p2- and d2- boards are on the canvas page "Phase 2 · Play one game" (Zach: OK, Part A's on 26 Dec, Part C's on 28 Dec). Where one differs from
the full drawing (p-Home, p-Main), the p2- board is what this phase builds.

Part C's undrawn states (a wrong or expired code, the email limit, a failed save and the like) are built from today's
parts and looked at on its preview.

## 5. The score sheet

**One shell, one way of scoring for now.** The shell is the bar, the names, the rounds, TOTAL and an entry panel. The
panel is chosen from an exhaustive `Record` keyed by entry pattern, and `count_up` is its only key in this phase. The
shell never mentions count up by name: adding went out later has to mean adding a key, a panel and a result function,
with no change to the shell.

**A game is a definition** (`GAME_PROPERTIES.md`), in `src/lib/sheets/library.ts`. The score sheet is every default: any
number of players, each for themselves, rounds that add up, over when someone finishes it. It's named in place and
opens on Who's playing, with no How to score. Highest or lowest wins is the one thing its gear changes. Lowest says
"Low wins" under TOTAL; highest says nothing, there or on Who's playing or Finish (Zach, 29 Dec; P2-21).

**Finishing** (Zach, 29 Dec; P2-21 to P2-23). The words are **Finish game** on a score sheet and **Finish round** for golf,
everywhere the action appears.
- **On the sheet**, a card above the keypad says who leads, with Finish game beside it: "Dad leads with 52", "After 3 rounds".
  It's for whoever may finish the game, while the round being asked for has no scores and an earlier one has, and goes on
  the first digit typed. A starting number isn't a round. Two tied are named ("Mom and Dad lead with 52"), and more are
  counted ("3 players lead with 52").
- **It asks first**: "Finish Scrabble?", "Dad wins with 52.", Keep playing, Finish game. The gear's row and the button on
  "Lou wants you to finish the game" ask the same, golf included.
- **At the end of a round of golf** it doesn't ask: section 5a.

**The framework is built and tested for more than the score sheet, and only the score sheet is shown.** The ten games
that need properties alone are written as examples in the tests: a definition, some rounds, the expected end and the
expected winner. If one needs a line of code outside its definition, the framework is wrong. None of them appears in
the app.

**On a phone** (Zach, 29 Dec; P2-22)
- The table stops at its rounds, so TOTAL is right under them. When they don't fit, it scrolls, and gives up the height the
  Finish card takes (P2-23).
- The table is one scroller both ways. The names, TOTAL and the round numbers stay put, and the chosen cell is always in
  view beside them, however it was chosen. A sideways swipe works anywhere on it; an up or down one never moves the page.
- The leader's box in TOTAL is as wide as its number, with the same room on both sides, and the number stays in line with
  the scores above it.
- **+ Add a player** takes as many as are picked, up to golf's four seats. Once a score sheet has scores, each has a Starts at.
- **Opening a game** changes the address before the game is drawn, while Home is still on the screen, because the phone keeps
  a picture of the page as its address is left and shows it under a swipe back. Start closes its layer first.
- **Back** never finds the same page twice: ‹ and every way out of Settings go back to the page when it's already behind this
  one (`src/hooks/goUp.ts`). Play again is the exception on
  purpose: back from the new game is the finished one.
- **Delete** goes to where the game was opened from, as ‹ does, and no back or forward reaches the game afterwards. It leaves
  the lists this phone holds at once, and its address says it isn't here, never an old copy first (Zach, 29 Dec).
- **Correct scores** has one empty round after the last, as a live game does, for a round that was missed. Left empty, it
  isn't saved. Next goes on into it from the last score, and no further while it's empty (P2-24). Golf has no such round.
- **Cancel undoes a correction** (P3-16; Zach, 29 and 30 Dec). Outlined, beside Save scoring changes, on score sheets and golf,
  for whoever runs the game. Each fix is saved as it's typed and shows on every phone, so Cancel puts the scores back to how the
  game finished, whoever changed them, and closes. The result, who won and the day it finished stay. With nothing changed it
  closes without asking; the database compares the scores, so one typed and put back is no change, and another phone's fix is
  one. Otherwise it asks, in place of the keypad: "Undo the scoring changes?", "The scores go back to how the game finished.",
  Keep correcting, Undo changes. If it can't reach the server: "Couldn't undo the changes. Try again." A score
  this phone hasn't sent yet is a change too, and Cancel drops it. Another phone correcting the same game goes to the finished
  game with no message, once it has the old scores, so it never shows the wrong winner. A game that was open before migration 017 has no copy, and no Cancel.
- **A forgotten correction closes by itself** a day after its last change (section 6; Zach, 30 Dec).
- **While it's open, the lists say In review in place of the result** (Zach, 30 Dec): Home's Recent and Your games in place of
  the day, a crew's History in place of the day or of every score. Nobody is named as the winner, and a
  row that would have only the game's name has the day under it. Home changes while it's on the screen, from the game's own topic and with no read. Stats count the game as it finished until it's saved.
- **A finished game can be renamed** (Zach, 30 Dec): Settings has its name at the top, editable in place as during play, when
  it's finished and while it's being corrected. The other settings stay hidden. A Cancel keeps the new name.

**How it's stored**
- `games.sheet`: which definition it started from, as `text`. Null for golf. No CHECK (section 2). `game_type_id`
  is the generic card type.
- `games.config.rules`: the game's own copy of its properties, so a later change to the library never changes it.
- A round is a score row whose label is its number, "1", "2", "3". A player's score is on their seat; partners are a
  play group, with the score on the group. The sheet always shows one empty round after the last one scored.
- A late joiner's starting number is a score row too, labeled `start`: it's in their total, they're ranked by
  it, it's fixed like any score, and it isn't a round. Part A's Phase 0 report checks that nothing counts it as one.
- **Someone who sits down late doesn't move where play is** (P2-20, #1830). A round already begun when their seat was
  made goes on without them, and their turn comes in seat order in the next one. Their box in that round can still be
  tapped. It goes by the seat's `created_at` against the round's first score, so nothing new is stored.
- The entry's pieces (10 + 10 + 5) are never stored, only the 25.

**Who won, and whether it's over,** is worked out from the properties by one pure function in `src/lib/sheets/result.ts`,
used by the live sheet, the Finish card and row, and the server's `finish`. A blank counts as 0. Equal totals share a place, and
the next place is skipped (1, 1, 3). A player with nothing saved, no round and no starting number, has no place.

**Saving** goes through `useEntrySaver` (#1798): the time of the tap, kept on the phone until the server answers. Two
things it still needs:
- **Unsaved scores are kept per account as well as per game**, so a shared phone never sends one person's score as
  another's. Signing out with unsaved scores says so first.
- **What waits is sent when the app opens**, for every game and only for the signed-in account, not only when its game is
  opened (#1831). One that is refused, or has lost to a newer one, stays on the phone for its sheet to send again and say.
  Home shows this phone's own entry at once, saved yet or not (#1832).
- **When a score reaches the server late and loses to someone else's newer one, the person who typed it is told**, under the
  table: who changed it, what it was, and Use 12 or Keep 15. A score that was saved and is changed later just updates, with
  no notice (Zach, 27 Dec). The phone asks the server who entered the newer one, once for each. Who cleared a score isn't
  stored, so that says "Mom's score was cleared".

## 5a. Golf

Zach's rulings on Part D's Phase 0 report (27 Dec), and on its drawings (27 and 28 Dec).

**The round**
- With no course, the person picks 9 or 18 holes. Only strokes are shown, never to par. Stableford and handicaps need a
  course.
- 1 to 4 players on screen, in one group. The database rules cover several groups.
- The format and the course can't change after the first score. They're then plain text.
- "Last holes count double" shows only where it works: 18 holes, and in a match only when who won the hole is entered.
- The setup has no "Scramble" line until Phase 5, and no "Skip to hole 1".

**Who may score**, outside a trip and a competition: stroke play, anyone in your own group, or everyone when the game has
no groups. A match, everyone in it, both sides. Skins, your own group. Golf on a trip or in a competition keeps its own
setting.

**The line on Home**, everyone's standing, best first:

| Format | Line |
|---|---|
| Stroke play | "Brandon +3 · Zach +5 · 2 more · thru 7". Each player's current number |
| Stableford | "Brandon 14 · Zach 11 · thru 7". Each player's current number |
| Stroke play, no course | "Brandon 31 · Zach 33 · thru 7". Only the holes everyone has finished, so the numbers compare |
| Match | "Zach & Brandon 2 up thru 13"; level, "All square thru 5"; won but not finished in the app, "Zach won 3&2" |
| Skins | "Zach 3 skins · Mike 2 · hole 8 worth 2". The last part only when a tie has carried over |

- "thru" is how many holes everyone has finished, not which one: 10 to 18 played is "thru 9" (Zach, 28 Dec). When the line is too long, people drop into "2 more", and "thru 7"
  always stays.
- Before there is anything to say, the players' names. With no course that lasts until everyone has finished a hole.
- When the last skin is tied nobody can win its pot, so the line drops it. The finished screen says it wasn't won.
- Home doesn't load the scores of finished golf rounds.

**On the screens**
- A score is sent when you leave the hole, or after 3 seconds. There is no OK step (P0-105).
- Score marks are shapes in Ink, with no color (P0-100).
- A match without teams has no team colors: the side that leads gets the app's chosen tint, the other is plain.
- The newer-score notice is under the player rows, above the keypad. Hole winners and skins get it too.
- Every game has one finished screen, with golf's places and scorecard inside it.

**Stroke play's screens** (Zach, 27 Dec; what the boards in section 4 don't say):

- **No course picked:** 18 holes is chosen to begin with, Round options is skipped, and Who's playing's button is
  "Start the round". From a picked course, Change also lets you go back to no course.
- **The name** starts as "Golf"; the pencil on Who's playing changes it, as on Score sheet.
- **The number beside the box** is to par, points in Stableford, or total strokes with no course. It is each player's
  own, thru the holes under their name.
- **Next** goes to the next player still empty on the hole. Once the last one still to score has a number in the box,
  it says "Next hole" and goes straight to the next hole with its first player ready, so the keypad never leaves
  between holes (Zach, 29 Dec; P2-21, p2-GolfNextHole). While that box is empty, or is cleared, it says "Next" and
  stays there, so a double tap on the player before can't skip them or leave the hole; the arrows still leave with a
  box empty. Someone skipped earlier is gone to first. On a hole that was already full, where an old score is being
  fixed, Next goes back to the hole in play. A gap filled on an earlier hole does the same when the next hole is full.
  **Putting an old score right** (Zach, 29 Dec; P2-24): in a round that's all in, Next goes on through the rest of that hole's
  players and then closes the keypad, so Finish round is back. In a correction it goes on through the holes too, filled or
  not, and closes after the last player on the last one. On a short phone the players scroll, and Save stays in view.
  Once the round is in, Finish round shows. A match played by scores works the same way; where you pick who won the hole,
  nothing changes.
- **A round that starts on 10** (Zach, 28 Dec): on 18, Next hole goes to hole 1 while earlier holes
  are empty. Reopened, it lands on the hole in play: after 18 and then 1, that's hole 2.

**Match play, skins and the finished screens** (Zach, 28 Dec; what the boards in section 4 don't say):

- **Who's playing:** match play takes 2 or 4 ("Pick 2 or 4."), skins 2 to 4. Next stays off until the number fits.
- **Partners:** 1v1 has no partner row. In 2v2 it names the person starting the round, or the first player if they
  aren't playing.
- **Round options:** with no course, match play still has them, for sides and scoring, without Handicap. Skins skips
  them when there's nothing to choose.
- **Last holes count double**, on, has the setting for how many holes.
- **The match card:** whichever side leads gets the tint. Level says AS, with no tint.
- **Tapping the chosen row again clears the hole.** It's sent as stroke play's scores are.
- **Finish round** is on a card where the keypad was, once the round is in, for whoever may finish the game: "That's 18" (or
  9), "Tap a score to change it." It names no winner and finishes without asking; the gear's asks (Zach, 29 Dec; P2-23).
  Where you pick who won the hole it says "Tap who won to change it.", and a match won with holes to spare says "That's the
  match". A match won early keeps the arrows, so they can play on.
- **Stroke play that stopped early** can still be finished, by a person or because someone asked. When nobody has every
  hole, everyone is ranked on the holes every player has a score on, by the same rules, and the result and the Finish
  row say how many: "14 holes · Pine Ridge · Dec 28". With no such hole it can't be finished. Once anyone has every
  hole, only those who do have a place. Finishing by itself after seven days still needs the whole round.
- **A match on its own that was finished undecided** can be corrected and saved undecided. A competition's still says
  "Decide every match to save."
- **The skins line:** "Hole 7 is worth 1 skin". Several ties say "Holes 5 and 6 were tied, so their skins carried
  over." The next arrow is off on the last hole.
- **Finished:** with no course, no course name, and strokes without to par. Stableford shows points. Ties share a place.
  A level match says "Zach and Mom tied Dad and Kate". Scorecard opens the same card as the hole strip.
- **Behind the gear:** p-GolfAllIn, without Side bets.
- **Start on hole 10:** on hole 1 of an 18-hole round with no scores, a text button under the hole strip, for anyone who
  can enter scores. It goes to hole 10. Nothing is stored; the first score still decides.
- **A match in a competition doesn't change.** The match card and the side rows are one part each, with teams or
  without, so Phase 5 uses the same parts with its colors, points and bar.

## 5b. Keeping it

Zach's rulings for Part C (28 Dec), before and on its Phase 0 report.

**The free sheet**
- A score sheet for up to 4 names, with no gear and no Finish. It stays on the phone until sign-up, and survives a
  refresh. Once there is one, First open's button says "Keep scoring" and opens it (Zach, 29 Dec; P2-21), with a quiet
  "Start over".
- Signing up saves it in one call, `save_free_sheet`, under the game id the phone made. So a lost reply, a second tap, or
  Google sending the browser away and back can't make two games. The phone deletes its copy only once the server says
  it's saved.
- First open replaces v1's marketing page. The logo's blank is its own part that takes the words: "game night" for now,
  and P4-16 will rotate them. Quick Game left in Part E, and its address opens Home.

- A sheet that was sent once and is scored again signed out goes on as a game of its own: the first may be saved, and
  its next save would drop the new scores.

**Signing up and in**
- Every sign-in lands on `/welcome`: it saves the free sheet, asks a new account's name, and goes on to where the person
  was going. Home sends back anyone who left before finishing it.
- An email gets a 6-digit code, typed on the same page, never a link: a link can open another browser, where the free
  sheet isn't. A code lasts 15 minutes. Google and passwords stay.
- **Which one is you?** lists the game's names and "I'm not playing", which then asks for your name. Without a free
  sheet, a new account is asked "What's your name?". The name becomes the account's only if nobody has chosen one yet
  (`accounts.named_at`); an existing account keeps its own. "Don't save it" is the way out: it asks, deletes the sheet
  and goes on.
- **The seat you pick shows your account's name and picture**, not what was typed on the sheet, everywhere the game is
  shown (Zach, 28 Dec; #1824). They're read with the game, so a later change of name shows too, and Settings doesn't
  offer to rename that player. Names typed for other people stay as typed.
- **On a computer** these screens have the same header as on a phone, with the way back and the title, over a column that
  stays narrow (Zach, 28 Dec). First open keeps its own look.
- **Email limit:** Supabase's built-in email sends 2 an hour. When the limit is hit, the code screen says so and offers
  Google or a password. Resend takes over once a domain is owned (`DOMAIN_AND_EMAIL.md`). CAPTCHA is a launch task.
- **Who can sign up while it's tested:** only an address in `private.sign_up_allowlist`. Supabase's Before User Created
  hook asks `may_sign_up`, and it is turned on before sign-ups are. Addresses are added in the dashboard only, never in
  the repo, a migration, the seed or a PR. The hook comes off at launch.

**Which crew? at Start** (Zach, 29 Dec; P2-21), for a score sheet and golf
- When a crew is picked and nobody else playing is in it, Start opens Which crew? instead of starting, because a game
  can't leave its crew. No crew is chosen to begin with, then their crews under "Your crews" with who isn't in each, then
  + New crew. Its button starts the game. + Start's own Which crew? list is the same: No crew, "Only you see it.", then
  Your crews.
- If someone else playing is in the crew, it never asks. A name typed as someone in the crew has it counts as them.
  Playing alone isn't asked about either.
- In another crew, a typed name that is one person's there is that person, as when a game is put in a crew later.
- **+ New crew** starts the game with no crew, then opens New crew on it.
- What's chosen is the crew the next game begins with, on that phone, as in + Start's own list (Zach, 29 Dec). After No
  crew the next game has none, so nothing is asked. A crew made from + New crew counts once it's made.

**A game gets a crew**
- Only the person whose game it is can do it, finished or not. It can't be undone, so the button names the crew: "Add to
  Test Crew". A game with no crew shows them a dashed dot in the bar, which opens **Add this game to a crew**: "Your crews",
  who isn't in each, New crew, and **Players** for the crew that's picked ("Pick who they are in Test Crew, or leave them
  as a guest."). The first crew with everyone in it is picked to begin with. The picked crew's line follows what is
  picked under Players. This one sheet replaces p-AddToCrew (Zach, 28 Dec; its words, 29 Dec).
- **Guest** is only a word on screen for a name typed on one game (Zach, 29 Dec; D37, D46). Nothing is stored as a guest,
  and it doesn't bring back v1's guests. "Who is Steve?" says it as "Not in Test Crew. Just playing this game.", over the
  crew's people, and New crew as "Guest on Scrabble · Dec 28".
- Everything played stays as it was, golf too. The owner's seat becomes their person in the crew.
- **Add it to Mom, Dad & me?** shows only when exactly one crew has exactly one person for every typed name. The server
  looks only at crews the person is a member of now, and only at the people in them, never at a crew's name. Capitals
  and spaces at the ends don't count. The card names the crew, and everyone by name: "Zach, Mom and Dad are all in
  that crew.", not p-NoCrewMatch's "You" (Zach, 28 Dec). Not now isn't asked again for that game.
- **A crew with everyone but one** is asked about next, the same way: "Steve stays a guest.", with Make a new crew
  instead under the buttons (Zach, 29 Dec; `CREW_PAGES.md`, section 6).
- **Make a crew with Sam?** is asked in its place when none of their crews has everyone: "It keeps your games
  together. You add their email, and they don't have to sign up." (the page after it needs at least one). When two do,
  nothing is asked. One Not now on any game of theirs ends this offer for every game, on every device (Zach, 29 Dec).
  That's read from `games.crew_declined`, so it goes if that game is deleted. Add it is still asked game by game, and
  the dashed dot and New crew stay.
- **A crew from a game** (changes D46 (10)): every name given an email is invited, and joins by tapping Join. For an
  address with an account the check says "Already on Put Me Down For.", and nothing about asking them until the emails
  go out (Zach, 29 Dec). They wear the mail
  badge until they join. No invite email goes out until the invite page works (P3-07), and the sheet doesn't promise one.
  Someone without an email isn't in the crew, and stays a guest on the game. The page says so while anyone has none, and
  Make the crew is off until somebody has one, so nobody makes a crew of one by accident (Zach, 28 Dec).

**Your games** is finished games, newest first, by month, paged, 30 at a time. Each says who won, from the stored result.
‹ on a game opened from it goes back to where the list was. The filters are hidden when there's only one. All games
shows on Home when there's more than Recent holds. You has a Your games row. Games on trips and in competitions wait
for Phase 5.

## 5c. Bringing side bets back (Later-44)

The code is on the `v1` branch, which can't be deleted, at `4ff7c3aa7320ec0917a57e51c5fd4df54954d5f4`. To read a file:
`git show 4ff7c3aa:src/lib/sideBets.ts`.

| What | From v1 |
|---|---|
| `src/lib/sideBets.ts`, `src/lib/betDraft.ts` and their tests | Copy as they are. One import in `betDraft.test.ts` (`freshBetDraft`) comes from the old form in `bets/betControls.tsx` |
| `src/lib/quickGameBets.ts` and its test | Rewrite. It turns a round into what the bets need, and reads Quick Game's round on the phone. The new one reads a `PlayedGame`: `strokeCard` and its pips for net scores, and each match's decided holes |
| What a skin is worth: `quickSkinsMoney` in `src/lib/quickGame.ts`, and "the money" in `quickSkins.test.ts` | Rewrite on `skinsTallies`. It's one line of arithmetic, below |
| The screens, in `src/components/games/bets/`, `QuickSkinsResult.tsx` and `QuickSkinsStrip.tsx` | Draw new, from `ds.py`. Their words move to `vocabulary.ts` |
| Where a bet is stored | New. v1 kept bets on the phone only |

**Easy to miss:**
- **A round can start on 10 now, and `sideBets.ts` assumes it starts on 1.** It takes the highest hole with a score as how
  far the round has got, and the highest number as the last hole. Started on 10, it offers the last-hole double after 17, with nine holes left. Give
  it each hole's place in `playOrder`, not its number, and decide which nine a Nassau's front is.
- **A bet's amount means two things.** Head to head, it's what each side puts up on a hole. In skins it's what the skin is worth,
  split by everyone in: a $10 skin among four costs each $2.50, and the winner is up $7.50. Read it through `sideStake`.
- **What a skin is worth, for the round:** each player's money is the stake × (skins they won − skins awarded ÷ players). Skins nobody
  won on the last hole cost nobody. Each skins group plays for its own.
- **Glorious holes double the skins, so they double that money. They never change a side bet.**
- **An automatic press is worked out each time and never stored,** so correcting a score can undo one. A press someone agreed to
  is stored. "Down 2" counts holes, not money, and the press starts on the next hole.
- **A hole counts only once everyone on every side has a score.** A side plays its best ball, and splits its money equally.
- **In a match, bets are between the match's two sides only.** A match has no score for each player.
- **The last-hole double is asked once,** when the hole before is settled, and one answer covers every bet it lists.
- **A Nassau needs 18 holes,** and one made partway starts from that hole.
- **Removing a player has to remove their bets** (`betsInvolvingPlayer`).

## 6. What the database needs

One migration per part, each pushed before the code that reads it. Grants and RLS are stated for anything new.

| Part | Change |
|---|---|
| A | `games.sheet`. Take direct DELETE on the three score tables away from logins (#1799) |
| A | Remove a player who has scores: their entries are cleared and the seat goes, in one transaction, before Finish only. Today a seat with scores can't be removed |
| B | A `game_finish` event for the worker, who asked for a finish and when, and when a clear arrived |
| D | Migration 014 (#1814): who may score stroke play, golf's seven days, and hole winners and skins that send the change itself |
| C | Migration 015: everything below, and `save_free_sheet`, `accounts.named_at`, `crew_for_game`, `games.crew_declined` and the sign-up allowlist (section 5b) |
| C | `put_game_in_crew(game, crew, seats)`: a no-crew game joins a crew, with each typed name matched to a crew person or left a name (D32, p-AddToCrew). Only by the person whose game it is, who must be in the crew |
| C | `create_crew_from_game(game, name, color, mark, people)`, as designed in `CREWS_FOUNDATION.md`, item 47 |
| P3-16 | Migration 017: a finished game opened for corrections keeps a copy of its scores, holes and skins where no login reads it (`games.correction_id` names it), and `cancel_correction` puts it back. A score that was on its way when a game was finished, saved or canceled can't land afterwards. The `game_finish` event closes a forgotten correction |

**Finishing on its own** (P0-106, P0-107, both by the worker, neither sends anything when it finishes):
- **Three days after someone asks (Part B).** Someone playing who can't finish the game themselves can ask, once nobody
  has scored for 3 days. An entry, a correction or a clear counts, from when it reaches the database, and calls an ask
  off. Asking again changes nothing. The organizer sees it on the sheet; the push comes with P4-08. When the seventh
  day below comes first, the card names that day. A game that can't be finished as it stands (no hole everyone has
  played) says why in place of the day, with nothing to tap (Zach, 28 Dec, #1818).
- **Seven days after the last score (Part D, with golf)**, a game that reached its end finishes as it stands: golf with
  every hole in, or its match won. The worker works out whether it is (`roundIsIn`), and the database keeps the days. A
  round that stopped short waits for a person. A score sheet has no end to reach, so it waits for a person. Migration 012 left the place for it:
  `private.finish_due` is the one answer to when a game finishes, and `private.queue_finish` queues the look.
- **A correction, a day after its last change (P3-16)**, or after it was opened if nothing was changed. It's saved as Save scoring
  changes would save it, and with nothing different it just closes. Each change starts the day again. One that lands as it's
  being saved puts it off, and one that comes just after is refused, as after a person's Save. With no result to make (every
  score cleared), it stays open until a day after the next change. The day the game finished doesn't move. Not in a
  competition, until Phase 4.

Each is one event per game, never a scan of all games. A score doesn't move the event, which would cost a write per
score: when it comes due, the worker looks at the game again, and puts the event back if it isn't time (Zach, 27 Dec).

## 7. What each screen costs

| Screen | Requests |
|---|---|
| Opening a sheet | drawn from what Home has; `play.get` from the press, one join to the game's topic, one catch-up |
| One score | one save, one message to the game's topic. Nobody refetches |
| Home | three short reads, with the scores of the games on it, and once more after joining. It listens to each game that's on (20 at most): a score there reads nothing. The rows don't ask for a game's page before the tap |
| First open, the free sheet | nothing until someone signs up |
| Your games | one page of 30, by date, without scores; and two small reads for the filters |
| A finished game of yours in no crew | three short reads, once, for what it asks, and one more when no crew of yours has everyone |
| An open sheet where nothing changes | nothing, except the slow backstop |

Before any screen uses live updates, the first join waits for the sign-in token (#1800), and the phone catches up
once Realtime says it's listening (#1801).

## 8. The parts

Each part is one thread, starts with a Phase 0 report and stops. Each ends with screens Zach can use.

**Part A: play one game on a score sheet (P2-02, P2-04, P2-05, P2-11, P2-17).** Signed in, in a crew or with names.
1. The one look: drop the Appearance setting and the second theme (P2-17). Glyphs on tinted tiles (P2-11).
2. The migration.
3. The framework: properties, the result, the entry pattern `Record`, and the ten example games, before any screen.
4. The sheet: table, keypad, prompt line, saving. **STOP: Zach looks on his phone.**
5. Start and Who's playing.
6. Behind the gear: finishing, who wins, special rules, players, reset, delete.
7. Finished, Correct scores, Play again. A finish or a delete sent twice tells the truth (#1794).
8. The small Home. **STOP: the whole loop, start to finish.**

**Part B: everyone sees it (P2-10).** #1800 and #1801 first. Then live scores on the sheet and on Home, what a player who
doesn't run the game sees, the newer-score notice, asking to finish, and finishing three days after someone asks.
Also, since this part changes how the sheet gets its data (Zach, 27 Dec):
- **The sheet draws at once.** Opening a game from Home shows the real frame straight away with what Home already has
  (name, crew, players), TOTAL and the keypad. Only the scores arrive later, and nothing moves when they do. The keypad
  takes no taps until they're in. Loading starts when the finger goes down. After about a second it says Loading. Opened
  by its address, with nothing known yet, it shows the plain frame. No loading screen and no made-up delay.
  Every new screen follows this: its real layout first, then its data.
- **Left from Part A (#1807):** a browser test of the saver on the sheet (offline, slow, reopened, two accounts on one
  phone), and the nine new parts on the style guide page.
**STOP: one game on two phones.**

**Part C: keep it (P2-07, P2-08).** Your games; a no-crew game into a crew, from the crew dot or once it's finished; a new
crew from a game; first open, the free sheet and signing up from it. The rulings are in section 5b. Three PRs (Zach, 28 Dec):
migration 015; signed out to a saved game, ending at the STOP; then Your games, and a game into a crew.
**STOP: signed out to a saved game.**

**Part D: golf (P2-03, P2-09).** How to score, for golf's formats. Stroke play, match play and skins on the new tables,
through today's entry view, keypad, scorecard and course picker. The setup page is redrawn; the scoring screens are carried. No bets.
Finishing on its own seven days after the last score, with every hole in (section 6, p-GolfAllIn).
The rulings are in section 5a. Three PRs (Zach, 27 Dec): migration 014; stroke play, ending at the STOP; then match
play, skins, the gear, finished and Home. All of it is drawn (Zach, 27 and 28 Dec: OK).
**STOP: nine holes, on Zach's phone.**

**Part E: close out (P2-12 to P2-14, P2-16).** Retire Quick Game and its routes, delete v1 code nothing calls,
agent testing, Zach's look on a phone, the phase gate.

A comes first, then B. Part D goes before Part C on everything they share (the + Start layer, the finished screen, Home,
the next migration number), and Part C's build waits for it (Zach, 27 Dec).

**Before Zach's first look:** PMDF has no logins and sign-ups are off, so it needs one login for him and a test crew with
made-up people. Part A's Phase 0 report proposes how.

## 9. Phase 0 report, for each part

Read the code and this spec, change nothing, and answer:
1. What already exists for each screen, and what gets reused, changed or deleted.
2. Where a drawing, a D-number and the code disagree. Don't pick one: list them.
3. Which parts in `ds.py` each screen needs, and any that's missing.
4. What each new query and message costs, against section 7.
5. The task list, with one commit each, and what's risky.

Part A also answers: whether the locks from migration 003 allow reordering players and changing who wins once there
are scores; how `StandardGrid` compares with `ds.score_table`; and which v1 routes stop being reachable.

## 10. Tests

- **The rules in the database** get rows in `CREWS_FOUNDATION.md` section 16, allowed and refused, each with a mutation
  that turns it red: removing a player, putting a game in a crew, a crew from a game, asking to finish, finishing on
  its own.
- **The framework:** the ten example games, plus ties, blanks, negatives, a starting number and a player with no scores.
  A test fails if any code outside the library names a game.
- **The shell doesn't know its pattern:** a second, test-only pattern plugs in without the shell changing.
- **The saver on a real screen:** offline, slow, app closed and reopened, two phones on one cell, two accounts on one
  phone.
- **One browser test** of the loop: start, score, finish, open later, correct, play again.

**Agent testing (P2-14).** Haiku, Sonnet and Opus on phones, one on desktop, none told any screen names:
1. "You're playing Scrabble with your mom and dad. Keep score, and see who won."
2. "You typed 45 and it was 54. That was two rounds ago."
3. "Your cousin just sat down, three rounds in. Deal him in at 50."
4. "You played last week. Find it, and play the same people again."
5. "You don't have an account and don't want one. Keep score for four people."
6. "You're playing nine holes with three friends."
7. "You're playing Hearts, where the lowest score wins." Nothing in the app is made for it: where do they go?

## 11. DO NOT

- Build a series, a competition, a crew page, Events, the full Home, a course library or bets.
- Build any entry pattern but count up, or name count up in the shell.
- Show any game but Golf and the Score sheet, or write code for one game by name.
- Ask for an email, an invite or an account at game time.
- Add a Share button, a hide switch, a Cancel game or a Make it a series.
- Show "You" for a person, a tab that doesn't work, or a line explaining what the app does.
- Write a new save path: scores go through `useEntrySaver`, setup through `play.saveSetup`.
- Work out a winner in a component, or in SQL.
- Let v1's save hooks or `games`, `scores` and `matches` routers into a new screen.
- Invent a part that isn't in `ds.py`, a size outside `TYPOGRAPHY.md`, or a color outside `BRAND_TOKENS.md`.
- Apply a migration to a hosted database, or merge.

## 12. Done

The CLAUDE.md definition of done, plus: every STOP looked at, agent findings on the Board the same day, nothing in the
app links to Quick Game, and the phase gate passed.

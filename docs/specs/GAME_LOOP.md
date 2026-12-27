# GAME_LOOP.md: Phase 2, the everyday game loop

*Draft for Zach, 26 Dec 2026. Nothing here goes to Claude Code until he OKs it. Section 2 is what he still has to
rule on; everything else is already decided, with its D-number or board.*

**Models:** Opus for each part's Phase 0 report and for part A; Sonnet for the bounded tasks after it.

## 1. What Phase 2 delivers

Start a game, score it, finish it, look at it later, play it again. For a card or board game and for golf, in a crew
or with typed names, on a phone and on a desktop, with everyone in the game seeing scores as they go in.

**It doesn't deliver:** crew pages (Phase 3), the full Home, Events and You (Phase 4), competitions and series
(Phase 5), or trips (Phase 6).

**Which games (Zach, 26 Dec, D51):** games where you add up points each round, and golf. They prove the whole loop
and are enough to launch with. The other ways of scoring go near the top of the future list: went out (Uno), a
fixed pool (Hearts), bid and make (Spades), count by kind (Canasta) and fill a box (Yahtzee).

## 2. For Zach

**Assumed, because the question went unanswered.** Say if any is wrong:

1. **Game Series is built first in Phase 5**, not here. It's a competition (D41), so building it here means building
   part of Phase 5 twice. Until then a finished game has no Make it a series.
2. **The free sheet's game comes along when someone signs up.** They pick which name is theirs and carry on.
3. **Golf's side bets, and what a skin is worth, wait until after launch.** The finished game has no money on it
   (7 Dec). Today's code is kept, not carried onto a screen.

**Proposed, where the drawings disagree or stop short:**

4. **No Cancel game.** Behind the gear there's Reset scores and Delete game (9 Dec), and deleting an unfinished game
   does what Cancel did. This drops D10's Cancel for a single game; a series keeps the word. p-CancelGame retires.
5. **Someone who joins late starts with blanks**, which count as 0. If the table gives them a starting score, it's
   typed in round 1. p-DealIn (Starts at: 0, lowest, pick) retires, since + Add a player is behind the gear.
6. **Play again goes straight to a new sheet** with the same people, crew and rules. Who's playing can be changed
   behind the gear.
7. **"First to 500" doesn't stop the game.** Someone passing it shows on the Finish row ("Gina wins with 505"), and
   the round can still be completed. At Finish the highest total wins, whether or not anyone got there.
8. **A tie says so:** "Mom and Dad tied". Every drawn result says "won".
9. **A small Home comes with this phase**, because the loop needs a way in and a way back: Current, Recent, the two
   starters and +, from p-Home and p-HomeFirst. Tabs that don't work yet aren't shown. Phase 4 finishes it.
10. **The four golf course screens are drawn with Phase 4**, which builds the course library (X8). Here golf uses
    today's course picker. This moves them off D43's Phase 2 list.
11. **The + Start page offers** Golf, Blank sheet, Scrabble, Rook, Rummy 500 and Cornhole: the drawn list without Five
    dice and Hearts (section 5).
12. **A new score calls off an asked-for finish** (section 6), since the game is clearly still being played.

## 3. Rulings this spec follows

Where the plan's older text says otherwise, the later ruling wins:

| Topic | What holds |
|---|---|
| Score sheet | No tabs (6 Dec, over D32's folder tabs). The bar has Special rules, the gear and the crew dot |
| The gear | Finish on top, Scoring, Special rules, Players, Danger zone; it saves as you go (p-NoTabsSoloGear) |
| Someone who doesn't run the game | Special rules only, no gear (p-NoTabsSoloMember) |
| No account | A public sheet for up to 4 typed names: no settings, no game picker, no Finish (7 Dec, p-ScorePadFirst). p-SaveFirst is retired |
| A finished game | One screen, just finished or opened later: p-FinishedAnatomy. No Share, no hide switch (D13) |
| Picking people | D37 and D40: Crew members, then Add names. No email at game time |
| People's names | Always the name, never "You" (CLAUDE.md, rule 6). Several boards still say "You won" |
| Keypad | `SCORE_SHEET_PATTERNS.md`, The keypad. No Rest key: an add-up sheet has no rule to fill by |

## 4. The screens

| Step | Phone | Desktop |
|---|---|---|
| First open, signed out | p-Start (to redraw) | to draw |
| The free sheet, and sign up | p-ScorePadFirst, p-SignUp (to redraw) | to draw |
| Home, the small version | p-Home, p-HomeFirst | d-Home, d-HomeQuiet |
| + Start: which game, which crew | p-Main, p-MainFirst | d-AddGameFlow |
| How to score | p-HowScrabble, p-HowScrabbleCrew without its series, p-Pick | the same page, centered |
| Who's playing | p-Players, p-PlayersPick, p-PlayersAdd, p-PlayersOut, p-PlayersRook, p-BlankWho | the same |
| The sheet | p-ScorePadCrew, p-SheetNoCrew, p-ScorePadRook, p-Sheet10, p-BlankSheet | d-Score3 |
| Behind the gear; tap a player | p-NoTabsSoloGear, p-SoloPlayer, p-SoloPlayerRemove | the same |
| Someone else in the game | p-NoTabsSoloMember, p-NoTabsRules | the same |
| Finished | p-GameOverCrew, p-GameDone, without Make it a series | d-GameDone, without its series column |
| Correct scores | p-GameCorrect | the same |
| No crew yet | p-NoCrewMatch, p-NoCrewNew, p-AddToCrew, p-CrewFromGame and its person sheets | the same |
| Never finished | p-AskFinish, p-AskedFinish, p-AskFinishOrg, p-GolfAllIn | the same |
| Your games | p-YourGames (to redraw) | to draw |
| Golf | p-GolfFormat, p-GolfPlayers, p-GolfOptions, p-GolfOptionsStroke, p-GolfOptionsSkins (each without bets), p-NoTabsGolf, p-GolfStrokeDone, p-GolfSetupToday, p-GolfDone | the same |

**To draw before the part that builds it (P2-15):** the screens marked above; Delete this game in the new look; a tied
result; the game list with the launch games; the notice when someone else's newer score replaces yours; "Which one is
you?" after signing up from the free sheet.

## 5. The score sheet

**One shell, one way of scoring for now.** The shell is the bar, the names, the rounds, TOTAL and an entry panel. The
panel is chosen from an exhaustive `Record` keyed by entry pattern, and `count_up` is its only key in this phase. The
shell never mentions count up by name: adding went out later has to mean adding a key, a panel and a result function,
with no change to the shell.

**The games are a list in the code**, one `const` array (D42): `src/lib/sheets/library.ts`. Each has its name, rule line,
player limits, ways to score (each for themselves, partners), who can win and with what target, and its glyph.

| Game | Players | Who wins | Notes |
|---|---|---|---|
| Golf | 1–4 | By format | Stroke play, match play and skins, with today's scorecard and keypad (Part D), not this sheet |
| Blank sheet | 1 or more | Highest or lowest | Named in place; opens on Who's playing, with no How to score |
| Scrabble | 2–4 | Highest, or first to 300 | As drawn |
| Rook | 3–6, or 4 as partners | First to 300 or 500 | One column a side, "Zach & Mom" |
| Rummy 500 | 2–8 | First to 500 | Rounds can be negative |
| Cornhole | 2, or 4 as partners | First to 21 | Type what the round's winner earned |

This is the drawn + Start page (p-Main) without Five dice and Hearts, which aren't add-up games. Any other game is kept
on a blank sheet. Player limits and targets that aren't on a board are common house rules, **not checked against
rulebooks**.

**How it's stored**
- `games.sheet`: which game from the list. A `text` column with a CHECK over the names, null for golf. A new game is one
  name in the array and a migration for the CHECK. `game_type_id` stays the generic card, yard or bar type.
- `games.config.whoWins`: `highest`, `lowest`, or `first_to` with its number.
- A round is a score row whose label is its number, "1", "2", "3". A player's score is on their seat; partners are a
  play group, with the score on the group. The sheet always shows one empty round after the last one scored.
- The entry's pieces (10 + 10 + 5) are never stored, only the 25.

**Who won** is worked out by one pure function in `src/lib/sheets/countUp.ts`, used by the live sheet, the Finish row and
the server's `finish`. A blank counts as 0. Equal totals share a place, and the next place is skipped (1, 1, 3). A
player with no score at all has no place.

**Saving** goes through `useEntrySaver` (#1798): the time of the tap, kept on the phone until the server answers. Two
things it still needs:
- **Unsaved scores are kept per account as well as per game**, so a shared phone never sends one person's score as
  another's. Signing out with unsaved scores says so first.
- **When someone else's newer score wins, the person who typed the older one is told**, in the words drawn for it.

## 6. What the database needs

One migration per part, each pushed before the code that reads it. Grants and RLS are stated for anything new.

| Part | Change |
|---|---|
| A | `games.sheet`. Take direct DELETE on the three score tables away from logins (#1799) |
| A | Remove a player who has scores: their entries are cleared and the seat goes, in one transaction, before Finish only. Today a seat with scores can't be removed |
| B | A `game_finish` event for the worker, and who asked for a finish and when |
| C | `put_game_in_crew(game, crew, seats)`: a no-crew game joins a crew, with each typed name matched to a crew person or left a name (D32, p-AddToCrew). Only by the person whose game it is, who must be in the crew |
| C | `create_crew_from_game(game, name, color, mark, emails)`, as designed in `CREWS_FOUNDATION.md`, item 47 |

**Finishing on its own** (P0-106, P0-107, both by the worker, neither sends anything when it finishes):
- **Seven days after the last score**, a game that reached its end finishes as it stands: every hole in, or a target
  reached. A blank sheet or a highest-total game has no end to reach, so it waits for a person.
- **Three days after someone asks.** A player can ask once nobody has scored for 3 days. The organizer gets one push. A
  new score calls it off. Asking again changes nothing.

Each is one event per game, moved when a score lands, never a scan of all games.

## 7. What each screen costs

| Screen | Requests |
|---|---|
| Opening a sheet | `play.get`, one join to the game's topic, one catch-up |
| One score | one save, one message to the game's topic. Nobody refetches |
| Home | today's three short reads; live scores only for games that are on |
| Your games | one page of 30, by date |
| An open sheet where nothing changes | nothing, except the slow backstop |

Before any screen uses live updates, the first join waits for the sign-in token (#1800), and the phone catches up
once Realtime says it's listening (#1801).

## 8. The parts

Each part is one thread, starts with a Phase 0 report and stops. Each ends with screens Zach can use.

**Part A: play one game (P2-02 to P2-05, P2-11, P2-17).** Signed in, in a crew or with names.
1. The one look: drop the Appearance setting and the second theme (P2-17). Glyphs on tinted tiles (P2-11).
2. The migration.
3. The list of games, the count-up result and the entry pattern `Record`, with tests, before any screen.
4. The sheet: table, keypad, prompt line, saving. **STOP: Zach looks on his phone.**
5. Start, How to score, Who's playing.
6. Behind the gear: Finish, who wins, special rules, players, reset, delete.
7. Finished, Correct scores, Play again. A finish or a delete sent twice tells the truth (#1794).
8. The small Home. **STOP: the whole loop, start to finish.**

**Part B: everyone sees it (P2-10).** #1800 and #1801 first. Then live scores on the sheet and on Home, what a player who
doesn't run the game sees, the newer-score notice, asking to finish, and finishing on its own.
**STOP: one game on two phones.**

**Part C: keep it (P2-07, P2-08).** Your games; a no-crew game into a crew, from the crew dot or once it's finished; a new
crew from a game; first open, the free sheet and signing up from it. **STOP: signed out to a saved game.**

**Part D: golf (P2-09).** Stroke play, match play and skins on the new tables, through today's entry view, keypad,
scorecard and course picker. The setup page is redrawn; the scoring screens are carried. No bets.
**STOP: nine holes.**

**Part E: close out (P2-12 to P2-14, P2-16).** Retire Quick Game and its routes, delete v1 code nothing calls,
agent testing, Zach's look on a phone, the phase gate.

A comes first. B, C and D can follow in any order; two can run at once if they don't share a screen.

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
- **The count-up result:** highest, lowest, first to, ties, blanks, negatives, partners, a player with no scores.
- **The shell doesn't know its pattern:** a second, test-only pattern plugs in without the shell changing.
- **The saver on a real screen:** offline, slow, app closed and reopened, two phones on one cell, two accounts on one
  phone.
- **One browser test** of the loop: start, score, finish, open later, correct, play again.

**Agent testing (P2-14).** Haiku, Sonnet and Opus on phones, one on desktop, none told any screen names:
1. "You're playing Scrabble with your mom and dad. Keep score, and see who won."
2. "You typed 45 and it was 54. That was two rounds ago."
3. "Your cousin just sat down. Deal him in."
4. "You played last week. Find it, and play the same people again."
5. "You don't have an account and don't want one. Keep score for four people."
6. "You're playing nine holes with three friends."
7. "You're playing Hearts." Nothing in the app is made for it: where do they go?

## 11. DO NOT

- Build a series, a competition, a crew page, Events, the full Home, a course library or bets.
- Build any entry pattern but count up, or name count up in the shell.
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

# Score sheet patterns (requirement, not solved yet)

*Captured 2026-11-11. Zach: "the scoresheet needs to be abstractable." Revised 2026-12-01 (the keypad
round): the sign rule reworded, the ways Went out settles a round, Rest, four more patterns, and the
keypad's keys. Revised 2 Dec after Zach's look: "points left in hand" in place of "leftovers", a
sentence under the go-out choice, and how a Went out round is entered. Revised 3 Dec: the keypad is built
on golf's, with a − key (the 2 Dec ± is gone). Not built. The keypad, Went out and Rest are ruled (3 Dec) and drawn on the brand kit's Style guide page,
Score entry board, with Bid and make and Count by kind drawn there for review.*

## The requirement

The everyday score sheet can't be one fixed "count up and add" grid. Card and table games score a
round in different ways, the same way golf already has different cards by format. The default is
a count-up with a TOTAL; other games need their own way to enter a round.

**Nobody has to work out a sign the game already decides.** Where the sheet knows the game, it asks
in the game's own terms (the points left in a hand, the points taken from a pool) and works out the
signs. A blank count-up sheet doesn't know the game, and plenty of games go negative in a round (Canasta,
card-game Golf, Scrabble's leftover tiles), so a negative can be typed: the keypad's − key is always there
(see The keypad). *(This replaces the 11 Nov wording, "nobody should have to type a negative number",
which was right for every pattern but the blank sheet.)*

## It slots into what's already specified

`COMPETITION_ENGINE.md` already splits every format into an **entry schema** (how a unit is
entered) and a **result strategy** (how entries become a result), described per game by
`scorecard_schema` (`units`, `entry`, `scoring`, `participants`). Golf uses `user_holes` /
`group_holes`; non-golf has `winner_only`, `turn_append`, `categories`. The everyday sheet extends
the same schema with **round** units that append as you play, plus a few round entry patterns:

| Entry pattern | How a round is entered | Round math | Examples |
|---|---|---|---|
| **Count up** (default) | Each player's points for the round | Add to each total | Scrabble, Five dice rounds, Rook (each for themselves) |
| **Went out** | Who went out? Then the points left in each other player's hand | One of three, set on Rules (below) | Uno, dominoes, rummy, Rummikub |
| **Bid and make** | Each side's bid, then what they made | Made it: + points; missed: − the bid | Rook partners, Spades, Oh Hell |
| **Split a fixed pool** | Points for each player; must add to the pool | Checked against the pool; the last player can be filled with Rest; "shot the moon" flips it | Hearts (26) |
| **Fill a box** | Pick a box and a value | Box rules, bonuses | Yahtzee / Five dice card |
| **Who won the round** | Tap the winner | Winner +1 (or + value) | Cornhole ends, quick bar games |
| **Count down** | Each player's points for the turn | Subtract from a starting number; a turn that goes past zero (a bust) doesn't count | Darts 301 / 501 |
| **Finish order** | Tap players in the order they finished | Points by place | Racing and party games |
| **Tally** | Tap a player's +1 as each point happens | Add one | Ping pong, a cornhole end point by point |
| **Count by kind** | How many of each kind, plus the card points | Each kind has its own value | Canasta, Hand and Foot |

Finish order reuses what the engine already stores for non-golf placements.

### Went out: three ways to settle the round

Someone goes out by playing their last card. Everyone else then counts the cards still in their hand by
the game's values (in Uno a number card is its number, a Skip 20, a Wild 50) and enters that total: the
**points left in their hand**. The Rules tab says what happens to them, as a choice with a short label and,
under it, one sentence explaining the chosen option, which changes as you tap:

| Choice | The sentence under it |
|---|---|
| **They collect** | Whoever goes out scores the points left in everyone else's hand. Like Uno. |
| **The rest pay** | Everyone else adds the points left in their own hand, and lowest total wins. Like Phase 10. |
| **Both** | Everyone else loses their points and whoever goes out gains them all. Like Rummikub. |

(Zach, 2 Dec: most people never think about how a game settles a round, so a label alone is confusing.)

**The game sets the rule** (Zach, 3 Dec). Choosing Uno, Phase 10 or Rummikub in How to score sets how a
round settles, so most people never see the choice. The chips show only on a sheet someone builds themselves.

**The rest pay counts up, and low wins.** The others' hands are added as positive points, and choosing
The rest pay sets Who wins to Lowest total (it can be changed back). An earlier draft showed everyone
going negative and called it rummy; nobody keeps score that way (Zach, 2 Dec). Minus signs stay allowed
wherever a game writes them: the − key on a count-up sheet, and Both, which Rummikub writes with minuses.

What you type is never the score: Lou's 14 points in hand are an input, and his round's result is 0, 14
or −14 depending on the rule. That is why Went out is its own pattern rather than a gesture on the count-up
sheet (a "sum the rest into this cell" on a plain sheet would count Lou's 14 twice: once as the winner's,
once left in his own cell). The cell shows the result, and a round stays one line wherever it can: a game
can run ten rounds or more, and every extra line is scrolling on a phone (Zach, 2 Dec).

- **Whoever went out has their number in gold** (Won text): going out wins the round, and gold means won.
  Gold, not a second line, is the mark.
- **A round has a second line for every player or for none** (Zach, 2 Dec). Under They collect the others
  read 0, so "12 in hand" sits under each 0 and "out" under whoever went out. Under The rest pay and Both
  the number already says what was counted, so nobody gets a second line and the round stays one line.

### Entering and fixing a Went out round

A round, as the scorekeeper sees it:

1. **Who went out?** is where the entry panel rests between rounds: Next on the last hand of a round lands
   here, with the new row empty.
2. **Tapping who went out is the step; there is no button.** Their cell shows a gold 0 at once, so the sheet
   shows who was chosen before any hand is typed, and the panel turns into the keypad on the first player in
   the table who didn't go out.
3. **Next walks the row**, skipping whoever went out. Each cell shows its result as it is typed, and the gold
   total grows with each hand. Next on the last hand closes the round and goes back to step 1.

**A round nobody goes out of needs nothing new** (Zach, 3 Dec). If the game scores it (a blocked round of
Mexican Train, where everyone counts their tiles), the scorekeeper taps each cell and types the hand, and
nobody turns gold. If it doesn't, nothing is entered and the round is played again, which the sheet doesn't
need to know about.

- **A wrong number:** tap the cell. The keypad opens on what was typed there (the points in that hand),
  not on the result. Typing replaces it, and the round recomputes.
- **The wrong person went out:** tap the gold cell and Who went out? comes back with the answer given.
  Choose someone else and the sheet asks for the one hand it no longer has; the new winner's hand count
  is dropped, because they no longer have a hand.

### Rest: fill a cell from the others

The keypad's **Rest** key gives the selected cell what is left, by the game's rule, and shows the number
it will put in before you tap it ("Rest 3"). Where there's a rule to fill by, it shows from the first
entry of a round, not only on the last:

- **Split a fixed pool:** the pool minus what's already entered (Hearts: 26 − 23 = 3).
- **Count up, when Rules says each round adds to zero:** minus the sum of what's already entered.

**It also writes 0 into every cell of the round still empty** (Zach, 3 Dec), so a round where one player
took everything is one press: Rest on that player's empty round writes the whole pool for them and 0 for
everyone else. Like the other shortcuts it stays on the row; Next moves on. A mistaken press shows at once
as a row of zeros, and each cell is fixed by tapping it.

**Shooting the moon** (Zach, 3 Dec). In Hearts nothing is declared: a player goes for it and takes all 26
or doesn't, so there's no moon key. One player with the whole pool (Rest on their empty round does it in
one press) is the moon, and the sheet flips the round by Hearts' rule. In games where it's declared at the
start of a hand (Rook, Euchre's going alone), a **Moon** shortcut sits under Rest, shown only for those
games, worth what the game's rules say.

On a blank count-up sheet there's no rule, so there's no Rest key. A long press on a cell to do the
same was considered and dropped (Zach, 1 Dec): nobody would find it, and the key already does it.

### Bid and make (drawn 3 Dec, open)

Zach, 3 Dec: this needs its own mode, with a panel that comes **before** the hand, where the bids go.

1. **Bids, before the hand is played.** "Round 3: Gina, your bid?" Next walks the row (or the sides, for
   partners), and the bids show on the sheet as they go in.
2. **What was made, after the hand.** "Round 3: Gina, how many did you take?" Next walks the row again.
3. **The cell shows the result** by the game's rule (made it: plus; missed: minus the bid), with the bid on
   the second line of every cell in the round ("bid 4"), all or none as with "in hand".
4. **Fixing** works like Went out: tap a cell to reopen what was typed (the bid or the take), not the result.

Moon sits under Rest here for Rook's shoot-the-moon. Spades' bags (overtricks that cost 100 at ten) need a
running count per side, which this doesn't cover yet.

### Count by kind (drawn 3 Dec, open): Canasta, Hand and Foot

Scored per hand, per side (partners). Instead of the keypad the panel lists each kind with a count you step
up or down, and one typed row for the card points:

| Kind | Canasta | Hand and Foot |
|---|---|---|
| Natural (clean) canastas, books | × 500 | × 500 |
| Mixed (dirty) canastas, books | × 300 | × 300 |
| Red threes | × 100 (all four: 800) | × 100 |
| Going out | none · 100 · concealed 200 | none · 100 |
| Card points | typed: cards melded minus cards left in hand, can be negative | typed, the same |

The prompt reads "Round 2: Us" (the side's name). The panel shows the side's total for the hand as each row
changes; Next moves to the other side, then closes the hand. The cell shows the hand's total; tapping it
reopens the counts.

The values above are the common rules as far as I know, not checked against a rulebook, and both games have
house variants (a red three can count against a side that has melded nothing, for one), so each game's values
belong in its Rules tab where they can be changed.

## Twenty games people keep score for, and where they fit

Zach, 3 Dec: pick the top 20 card and board games that need a score sheet and see what fits. The list is
family and table games that need pen and paper; games that keep their own score (Skip-Bo, Sequence) are
left out. How each scores is from general knowledge and house rules vary: **unconfirmed against rulebooks.**

| # | Game | Pattern | Who wins | Fits? |
|---|---|---|---|---|
| 1 | Uno | Went out · They collect | First to 500 | Yes |
| 2 | Phase 10 | Went out · The rest pay | Lowest, but only after phase 10 | Needs a phase count per player |
| 3 | Five Crowns | Went out · The rest pay | Lowest after 11 rounds | Yes |
| 4 | Mexican Train | Went out · The rest pay (tiles in hand) | Lowest after 13 rounds | Yes; a blocked round is typed |
| 5 | Rummy, basic | Went out · They collect | First to a target | Yes |
| 6 | Rummy 500 | Count up (melds minus hand, can go negative) | First to 500 | Yes |
| 7 | Gin rummy | Who won the hand, with a value | First to 100 | Yes, if Who won takes a number |
| 8 | Rummikub | Went out · Both | Highest | Yes |
| 9 | Hearts | Split a fixed pool (26), the moon flips | Lowest, game ends at 100 | Yes |
| 10 | Spades | Bid and make, partners | First to 500 | Bags not covered |
| 11 | Euchre | Who won the hand, with a value (1, 2 or 4), partners | First to 10 | Yes; Moon = going alone |
| 12 | Rook | Bid and make, partners; shoot the moon | First to 300 or 500 | Yes |
| 13 | Oh Hell / Wizard | Bid and make, each player | Highest after the last round | Yes |
| 14 | Pinochle | Bid and make, plus meld points, partners | First to 1,000 or 1,500 | Partly: meld is a second count |
| 15 | Canasta | Count by kind, partners | First to 5,000 | Yes, once drawn |
| 16 | Hand and Foot | Count by kind, partners | Highest after the last round | Yes, once drawn |
| 17 | Cribbage | Count up | First to 121 | Yes (pegging stays on the board) |
| 18 | Golf (the card game) | Count up, negatives allowed | Lowest after 9 holes | Yes |
| 19 | Yahtzee | Fill a box | Highest | Yes, once drawn |
| 20 | Scrabble | Count up; at the end, Went out · Both for the tiles left | Highest | The end-of-game step needs a way in |

Also common and outside cards: **Farkle** (count up, first to 10,000), **darts 301/501** (count down), and
**cornhole** (who won the end, with a value; first to 21).

**What this says:** Count up, Went out and Bid and make cover fourteen of the twenty. Who won needs to take a
value, not only +1 (Gin, Euchre, cornhole). Three need something the patterns don't have yet: Phase 10's phase
count, Spades' bags and Pinochle's meld. Scrabble needs a last-round step.

## The keypad

One keypad family, built on today's golf keypad and laid out like Android's number pad (Zach, 3 Dec): three
digit columns of one width, centered, with a side column two thirds as wide on each side that fills only
when it has something to hold. The digits sit in the same place on every sheet.

```
Golf                          Everything else
+1    1   2   3               +1    1   2   3    +
−1    4   5   6               −1    4   5   6    −
      7   8   9               Rest  7   8   9    =
      ⌫  10+ Next                   ⌫   0  Next
```

**Above the keys, the prompt line names the round or hole first, then who** (Zach, 3 Dec): "Round 2: Gina",
"Hole 4: Ann", "Round 3: Who went out?". Its right side shows a sum while one is being typed, and nothing
else: no "3 left of 26", since the Rest key shows that number. Where the number to type isn't a score, the question follows the
name, so the scorekeeper can read it out: Went out asks "Round 3: Gina, what's left in your hand?"
(Zach, 3 Dec).

- **No help key.** The score sheet's Rules tab holds the game's scoring, and every key says what it does on
  its face. A ? key was drawn and dropped (Zach, 3 Dec); if people turn out to miss the arithmetic, a short
  "Using the keypad" section on the Rules tab is the place, not a key.

- **The digits are golf's:** 1–9, then ⌫ · 10+ (golf) or 0 · Next, with Next under the 9. Next is Pen with
  Ink text, the settling key.
- **Golf has +1 and −1 on the left** (the par already in the cell becomes a bogey in one press) and leaves the
  right column empty, kept for golf counters later: putts, an up and down (Zach, 3 Dec; a future feature
  idea, #1724, not designed).
  The value already in the cell shows in the chosen-chip look.
- **Every other sheet fills both side columns**, with narrow keys in the Raised shade, so the digits are the
  only white keys:
  - **Left, the shortcuts: +1 · −1 · Rest.** +1, −1 and Rest are labels in the chip role, smaller than
    the digits, so they read as actions beside the 1 key (Zach, 3 Dec); Rest's label and number sit on two
    even lines. They change the cell's number at once and stay on it: an
    empty cell goes to 1, then 2, then 3, and −1 takes one back. That's for counting along out loud, one
    press per point; Next moves on when the count is done. Mid-sum they add "+ 1" or "− 1" to it. **Rest**
    replaces whatever is typed with what's left and fills the round's empty cells with 0 (above).
  - **Right, the arithmetic: + · − · =.** − works like a calculator's: first, it makes the number negative;
    between two numbers, it subtracts (it replaces the ± key of 2 Dec). + adds a piece, so a hand can be
    counted in parts (10 + 10 + 5), which people do at every card table. The line above the keypad shows the
    sum as it's typed (10 + 10 + 5 = 25). **=** settles the sum into the cell without moving on; Next
    settles it too, so = is never required.
- **⌫ deletes the last character shown, however it got there** (Zach, 27 Dec; replaces the 3 Dec rule, which took back
  one key press): a digit, a +1 or a sum. "10 + 15" → "10 + 1" → "10 +" → "10". On a saved score with nothing typed, it
  deletes that score's last digit too (125 becomes 12), and typing carries on from there. Emptying the cell clears the
  score. A sign with no number after it is ignored by = and Next, so "10 +" enters 10.
- **Next after a score is edited** (Zach, 27 Dec). While the game is on, any score can be edited at any time, and Next
  goes back to where play is. In a finished game's Correct scores, Next goes to the next cell, then the next round, and
  stops at the last one: it never adds a round.
- **Size and width.** Keys are 48px tall, 6px apart, so the panel with its prompt line is about 274px, shorter
  than today's golf keypad (54px keys, about 301px) that was sized so a 2v2 match or four players in stroke play
  fit without scrolling. The keypad and its prompt line keep their phone width (366px), centered, at every
  screen size: on desktop they don't stretch to the window (Zach, 3 Dec).
- **In a normal game the keypad is always showing** (golf swaps it for a Next hole button once every score is
  in; other sheets don't). So the table scrolls above it: the current round scrolls into view, and TOTAL stays
  pinned at the bottom of the table, just above the keypad. On a Pixel 7 that leaves room for about 8 rounds.
  For the wireframes, not the style guide (Zach, 3 Dec).
- **No key is ever disabled.** A key that does nothing when tapped reads as broken, and every key has one
  meaning in every state (Zach, 3 Dec).
- **Only the result is kept:** once Next (or =) is pressed the cell is 25, and the pieces are gone. Fixing
  it means typing the right total (Zach, 2 Dec).
- A negative number is shown with a minus sign, in Ink like any other score. It is not red: red means
  Danger, and a negative round is not an error.

## Numbers in the table

On a sheet of numbers only, scores are tabular figures, right-aligned on one edge in each column, so ones
sit over ones and tens over tens, and a minus sign sits to the left of its digits (Zach, 2 Dec). A sheet with
second lines (They collect) centers its numbers like the notes under them: doing both ruins the effect.

## How it shows up in the design we have

- **How to score** already picks the pattern. Each "way to score" option is one sheet variant
  (layout + entry pattern + who wins), and its preview is drawn in that variant's shape.
- **The score sheet** is one shell: header, rows, TOTAL, and an entry panel at the bottom: a prompt
  line, then whatever the pattern asks with. Count up uses the keypad; Went out asks "Who went out?"
  with a chip per player, then the keypad for the points left in each other player's hand; Bid and make asks bid,
  then made.
- **A finished game** needs nothing new: the sheet slot shows the same grid, read-only.

Layout is a separate choice: **columns per player** or **columns per side** (partners).
Who wins stays as it is today: highest, lowest, first to N.

## Open (later)

- Whether people can build a custom pattern.
- Phase 10's phase count, Spades' bags, Pinochle's meld and Scrabble's last round (above).
- Who won the round taking a value, not only +1.

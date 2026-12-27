# Game properties: what makes one score sheet game different from another

*First pass, 26 Dec 2026 (D51); a good start (Zach, 26 Dec). It answers one question: which settings does a game need so that
adding it is filling in a definition, not building a screen?*

**How it was done.** The twenty games in `SCORE_SHEET_PATTERNS.md`, plus Farkle, darts, cornhole and ping pong, were
each written as a definition. A property is here only because at least two games need different values for it. The
rules are from general knowledge and house rules vary: **not checked against rulebooks.** Check a game's rules when it's
added.

## "First to 500" is three properties

| Game | Ends when | Then | Wins |
|---|---|---|---|
| Rummy 500 | someone reaches 500 | finish the round | highest |
| Hearts | someone reaches 100 | finish the round | **lowest** |
| Cribbage | someone reaches 121 | **at once** | highest |
| Farkle | someone reaches 10,000 | **everyone else gets one more turn** | highest |
| Five Crowns | **11 rounds are played** | | lowest |
| Scrabble | **someone says so** | | highest |

One "first to N" setting can't say what Hearts, Farkle or Five Crowns do.

## The properties

**What it is**

| Property | Values | Default |
|---|---|---|
| `id`, `name`, `rule`, `glyph` | the stored name, the name on screen, one line of rules, the drawn glyph | |
| `players` | least and most | 1, no limit |
| `sides` | each for themselves, partners, or either | each |

**A round**

| Property | Values | Default | Who needs another value |
|---|---|---|---|
| `entry` | which panel takes a round: count up, went out, fixed pool, bid and make, count by kind, fill a box | count up | Uno, Hearts, Spades, Canasta, Yahtzee |
| `roundWord` | Round, Hand, Turn, End | Round | Scrabble (Turn), cornhole (End) |
| `negatives` | allowed or not | allowed | cribbage, Scrabble's turns |
| `step` | scores come in multiples of | 1 | Rook, Rummy 500 and Phase 10 (5), Farkle (50) |

**The total**

| Property | Values | Default | Who needs another value |
|---|---|---|---|
| `startsAt` | a number | 0 | darts 501 |
| `counts` | up or down | up | darts 501 |

**The end**

| Property | Values | Default | Who needs another value |
|---|---|---|---|
| `endsWhen` | someone says so, a total is reached, or a number of rounds are played | someone says so | most games |
| `endsAt` | that total or that number of rounds | | 500, 121, 100, 21; 11 rounds, 9 rounds |
| `endsHow` | finish the round, at once, or one more turn each | finish the round | cribbage, darts, Farkle |
| `landing` | reaching it is enough, or it must be exact | reaching | darts 501 |
| `wins` | highest or lowest | highest | Hearts, Phase 10, Five Crowns, golf (the card game) |
| `winBy` | a margin | 1 | ping pong (2) |
| `ties` | shared, or play another round | shared | Rook and Spades, by house rule |

**What the table may change.** Each definition also lists which of these the players can change, and the choices: Rook
offers 300 or 500. How to score and the gear draw their controls from that list, so no game has its own settings
page.

## Do the games fit?

| Fits with | Games |
|---|---|
| **Properties alone**, on the count-up panel | Blank sheet, Scrabble\*, Rummy 500, cribbage, golf (the card game), Rook\*\*, Farkle, cornhole, ping pong, darts 501 |
| **One new panel each**, then properties | *Went out:* Uno, rummy, Five Crowns, Mexican Train, Rummikub. *Fixed pool:* Hearts. *Bid and make:* Oh Hell. *Who won, with a value:* Euchre, gin rummy. *Count by kind:* Canasta, Hand and Foot. *Fill a box:* Yahtzee |
| **Something no property covers** | Phase 10 (which phase each player is on), Spades (bags), pinochle (meld, a second count) |

\* Its leftover tiles at the end are typed as one more turn. \*\* Adding up each hand, as drawn. Scoring the bid needs bid and
make.

**What that says:**
- **Ten games need no new screen at all.** Each is one definition.
- **A panel is written once and pays for several games.** Went out covers five.
- **Three games need a second number for each player** beside their score. That's one more property when we get
  there (`alsoCount`: phase, bags, meld), not three special cases. Not designed yet.

## Golf is its own thing

Golf shares what every game has: a name, players, Finish, Play again, a finished page, a place in Your games. Its
scoring doesn't go through these properties. Par, stroke index, handicaps, match play and skins are already built and
tested, and forcing them into this list would make both worse. Its formats stay defined in `src/lib/gameTypes.ts`.

## How a definition is used

1. **One file, `src/lib/sheets/library.ts`,** shipped with the app: not a table, and never fetched (Zach, 26 Dec). It grows as
   people ask for games. A definition is data: no functions, no components, nothing game-specific
   anywhere else. The blank sheet is the first one, and it's every default.
2. **The engine reads properties, never an id.** Code that asks "is this Scrabble?" is a bug, and a test looks for it.
3. **A game keeps its own copy** of its values from when it started (`games.config.rules`), so changing the library later
   never changes a game someone already played.
4. **Adding a game** is a definition, a glyph if it needs one, and an example game with its expected winner. No
   migration, no new screen.

## Open

- `alsoCount`, above.
- Whether people can save their own: a blank sheet with its properties set and a name is already a custom game.

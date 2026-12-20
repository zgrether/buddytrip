# BRAND_TOKENS.md: the rebuild's colors, tiles and glyph map, for the build

_P0-23, written 20 Dec 2026 from `docs/design/canvas/ds.py` (the parts the brand kit's Style guide page renders).
**ds.py wins** where this file and it disagree; `docs/design/canvas/check_tokens.py` compares them and fails on any
difference. Type (faces, roles, sizes, the font fallback) lives in `docs/design/TYPOGRAPHY.md`, not here. Why each
value was chosen lives in `docs/design/BRAND.md` and the brand kit; this file is what to type._

## 1. One look

The app ships one look (Zach, 15 Dec, P0-116): **Ink bands top and bottom, a light page between.** There is no
theme setting, no `.dark` class and no second value for any token. The white-band light mode is retired and kept
only as a record in `BRAND.md`, so its values (warm ground `#EDECE6`, raised `#E3E1DA`, line `#D5D2C9`) are not
tokens. Section 9 lists the drawn parts that still use them.

## 2. The tokens, ready to paste

Tailwind v4 reads `@theme`, so each `--color-*` below becomes utilities (`bg-ink`, `text-quiet`, `border-line`).
The names are new and do not collide with v1's `--color-bt-*`, so both can live in `globals.css` while screens move
over one at a time. **A component never types a hex value**; it uses a token, or a part that does.

```css
@theme {
  /* Brand: Ink, Paper, Pen (PALETTE rulings 3-5) */
  --color-ink: #10121F;          /* all text on light; the bands */
  --color-paper: #F4F3EE;        /* text on Ink; the logo; marketing */
  --color-pen: #2DD4BF;          /* every fill you tap (settle button, the +); text and lines inside a band */
  --color-pen-text: #0F766E;     /* Pen as text or a thin line on a light surface (5.5:1 on white) */
  --color-on-pen: #10121F;       /* text on a Pen fill, always Ink */

  /* The page */
  --color-page: #E8EAEF;         /* the ground between the bands */
  --color-card: #FFFFFF;
  --color-raised: #DDE1E8;       /* a grey tile, an empty bar, an inset */
  --color-line: #CDD2DB;
  --color-quiet: #4B4D5C;        /* second-line text */
  --color-faint: #A5AAC0;        /* placeholders and disabled text only, never information */
  --color-float: #E8EAEF;        /* sheets and dialogs (Zach, 18 Dec) */
  --color-float-line: #CDD2DB;   /* a sheet's handle and inset borders */

  /* Inside an Ink band (header, bottom bar, the cup band) */
  --color-band: #10121F;
  --color-band-text: #F4F3EE;
  --color-band-quiet: #A5AAC0;
  --color-band-line: #32374E;
  --color-band-card: #1A1D2E;
  --color-band-raised: #272B40;
  --color-band-pen: #2DD4BF;     /* text actions in a band (Pen on Paper never appears on Ink) */

  /* Pale Pen: a highlight, never a background (the teal review, 10 Dec) */
  --color-chosen: #D5F5F0;       /* the option you picked, with a pen-text outline and a check */
  --color-mine: #DBF8F4;         /* you among others: your game on a cup board, your row in standings */
  --color-mine-line: #87BAB6;

  /* Signals: Live is always its dot and the word; gold only ever means won */
  --color-live: #D42B2E;         /* on the page, white text */
  --color-on-live: #FFFFFF;
  --color-band-live: #FF5247;    /* inside a band, Ink text */
  --color-on-band-live: #10121F;
  --color-won: #E3B341;          /* fill, Ink text */
  --color-on-won: #10121F;
  --color-won-text: #7A5A0C;     /* gold as text on light */
  --color-band-won-text: #F6DC8B;

  /* Status: text, a wash and an outline, never a solid fill */
  --color-waiting-text: #92400E;
  --color-waiting-wash: #FBF1E6;
  --color-waiting-line: #D97706;
  --color-band-waiting-text: #FDBA74;
  --color-band-waiting-wash: #353036;
  --color-band-waiting-line: #FDBA74;
  --color-danger-text: #B91C1C;
  --color-danger-wash: #FCEEEE;
  --color-danger-line: #DC2626;
  --color-band-danger-text: #F87171;
  --color-band-danger-wash: #352736;
  --color-band-danger-line: #F87171;

  /* A halved hole on a match's swing bar */
  --color-halved: #8A8FA3;

  /* Teams: fill, the text on it, and the 26% tint (section 3) */
  --color-team-red: #C8102E;     --color-on-team-red: #FFFFFF;     --color-team-red-tint: #F1C1C9;
  --color-team-orange: #F56A0B;  --color-on-team-orange: #10121F;  --color-team-orange-tint: #FCD8C0;
  --color-team-yellow: #FFD21F;  --color-on-team-yellow: #10121F;  --color-team-yellow-tint: #FFF3C5;
  --color-team-lime: #84CC16;    --color-on-team-lime: #10121F;    --color-team-lime-tint: #DFF2C2;
  --color-team-green: #167F2F;   --color-on-team-green: #FFFFFF;   --color-team-green-tint: #C2DEC9;
  --color-team-blue: #2A62F0;    --color-on-team-blue: #FFFFFF;    --color-team-blue-tint: #C8D6FB;
  --color-team-purple: #8B3DFF;  --color-on-team-purple: #FFFFFF;  --color-team-purple-tint: #E1CDFF;
  --color-team-pink: #F0509B;    --color-on-team-pink: #10121F;    --color-team-pink-tint: #FBD2E5;

  /* Crews: the same eight hues, deep enough for a white icon (section 4) */
  --color-crew-red: #C8102E;
  --color-crew-orange: #C2410C;
  --color-crew-ochre: #A16207;
  --color-crew-lime: #4D7C0F;
  --color-crew-green: #167F2F;
  --color-crew-blue: #2A62F0;
  --color-crew-purple: #8B3DFF;
  --color-crew-pink: #C2185B;
  --color-crew-default: #0F766E; /* a new crew: the PMDF mark on deep teal */

  /* Medals: a locked 1st, 2nd or 3rd (light, mid, deep) */
  --color-medal-1-light: #F7DC8A; --color-medal-1: #D9A62E; --color-medal-1-deep: #7A5410;
  --color-medal-2-light: #F1F4F8; --color-medal-2: #B4BCC8; --color-medal-2-deep: #4F5866;
  --color-medal-3-light: #F2BF92; --color-medal-3: #C27A3C; --color-medal-3-deep: #643512;

  /* Elevation: a card that is one tap target sits a hair above the page (11 Dec) */
  --shadow-card-lift: 0 1px 2px rgba(16,18,31,.08), 0 1px 3px rgba(16,18,31,.06);
  --shadow-dialog: 0 12px 40px rgba(16,18,31,.35);
}
```

## 3. Teams

A team picks one of eight colors, one team per color in a competition (today's migration 223 rule). Every
text-on-fill pair is 4.5:1 or better (PALETTE). Hues from about 150° to 205° belong to Pen alone, which is why cyan
went.

- **A solid color is a team or a crew.** Chrome is Ink and Paper; a status is never a fill.
- **A team shows as a fill, a tint, a dot or a short underline, never as colored text** (Zach, 20 Dec). Text sits
  in Ink beside or on the team's mark: a player in a match row is a name beside the team's dot, a result column is
  the team's short name over a 2px underline, a score on a team fill takes the team's `on-team` color. This answers
  v1's #1703 by not doing it, and retires `teamInk` and `teamInkOverArt` with the screens that call them.
  **Correction (20 Dec):** this line first said no part sets text in a team color. That was wrong: the search
  looked only for one way of writing it. Two ruled parts do, both ported from today's app: `result_cells` (a cup's
  finished-game points in the team color) and `projection_pill` (the projected ▲ in the team color), and the tee
  sheet's team headers do too. On white, yellow measures 1.45:1, lime 1.98, orange 3.0 and pink 3.3, so #1703 is
  already in the drawings for half the colors; they only ever show blue against red. Moving those parts onto Ink
  text on the tint waits on Zach's look at the before and after.
- **Text on a team fill is the team's `on-team` token.** v1 computed it per color (`teamTextColor`); in the
  rebuild the eight are fixed, so it is a lookup.

### v1's colors, mapped

v1 stores a team's color as a hex string (`teams.color`, `src/lib/teamColors.ts`). Every v1 value maps one to one,
so the one-team-per-color rule cannot collide:

| v1 label | v1 value | Rebuild |
|---|---|---|
| Blue | `#3b82f6` | blue `#2A62F0` |
| Green | `#22c55e` | green `#167F2F` |
| Purple | `#a855f7` | purple `#8B3DFF` |
| Cyan | `#06b6d4` | **lime** `#84CC16` (cyan retires; PALETTE) |
| Red | `#ef4444` | red `#C8102E` |
| Amber | `#f59e0b` | yellow `#FFD21F` |
| Pink | `#ec4899` | pink `#F0509B` |
| Orange | `#f97316` | orange `#F56A0B` |

**Store the color's name** (`blue`), not a hex value, and look the token up when drawing (Zach, 20 Dec, D42). A
palette change then needs no data move, and the database holds a CHECK over the eight names. The general rule is in
section 8: every stored choice is a name from one library. It is a DB-value decision (CLAUDE.md's highest-risk
rename tier), so it is in the new schema from the start. The data move (`DATA_MOVE_AUDIT.md`) applies the table above. The default order for seeded teams
(`SEED_TEAM_COLORS`: blue, red, green, purple, then the rest) carries over, with cyan's slot taken by lime.

## 4. Crews

A crew's colors are its own (Zach, 14 Dec, option B of d-CrewColors): the same eight hues, deepened so a white crew
icon reads at 3:1 or better on every one (yellow becomes ochre). The team colors stay bright, because two teams sit
side by side on a cup board. A new crew starts as the PMDF mark on `crew-default` until someone picks its color and
icon. Like teams, store the name.

## 5. Tiles

### The tinted tile (games and itinerary items)

An Ink glyph or icon on a team color's tint (`--color-team-*-tint`), the same tint everywhere because a tile always
sits on a light card. Games and itinerary items share the set, since a trip game is also an itinerary item.

| Tint | Games | Itinerary kinds |
|---|---|---|
| green | Golf (all five golf formats) | Golf |
| red | Cards | |
| orange | Yard | Food |
| yellow | Bar | |
| lime | | The house |
| blue | Any game (the dice) | Water, beach |
| purple | Pick'em | Travel |
| pink | | |

### The stage table (a game's tile and card, `ds.game_row`)

**Grey until scoring is on, full tint after.** Teal is not a status; a live game carries the red Live badge.

| Stage | Tile | Card | Second line |
|---|---|---|---|
| New: something still to decide | dashed `line` outline, no fill, glyph in `quiet` | dashed `line` outline, no fill | the next step, in `pen-text` (chip role) |
| Setting up | `raised`, glyph in `quiet` | white, `shadow-card-lift` | the first thing missing (+N more), in `pen-text` for people who can edit |
| Ready for play | the tint, Ink glyph | white, `shadow-card-lift` | none (the section label says it); pick'em says "Open for pick selection" |
| Live | the tint, Ink glyph | white; `mine` with a `mine-line` border when it's yours among others | the Live badge, then your own standing if you play |
| Final | the tint, Ink glyph | no fill, the whole row at 72% | the result in team score tiles |

### Score tiles

- **`score_tile`** (16 Nov): a score inside a row, on its team's fill in the `on-team` color, radius 8. Gold
  (`won`) marks the winner; the style guide's sample shows grey (`raised`, Ink) beside them for a side with no color.
- **`flip_tile` / `team_score`** (9-10 Dec): every scoreboard view (the cup band, a series' standings, the share
  card). Archivo 62/800 with tabular figures on a 6px-radius tile, with a 1px seam across the middle like a flip
  board: `rgba(0,0,0,.28)` on a color, `rgba(255,255,255,.18)` on Ink. A team's score is on its fill; a person has
  no color, so Ink with Paper figures. Gold stays for a win, never a lead.

## 6. The game glyph map

Ten drawn glyphs in `docs/design/glyphs/` (one path, 24 x 24, `fill="currentColor"`, `fill-rule="evenodd"`). The
build makes one module holding them as components and an **exhaustive `Record` keyed by game type id**, so a new
game type without a glyph is a compile error. An id the map doesn't know (data from elsewhere) falls back to the
dice. Games only: the tab bar and every utility icon stay lucide.

| Game type id | Glyph file | Tint |
|---|---|---|
| `gtt_stroke_play` | `stroke-play.svg` | green |
| `gtt_scramble` | `scramble.svg` | green |
| `gtt_skins` | `skins.svg` | green |
| `gtt_match_play` | `match-play.svg` | green |
| `gtt_rack_n_stack` | `rack-n-stack.svg` | green |
| `gtt_generic_card` | `card-game.svg` | red |
| `gtt_generic_yard` | `yard-game.svg` | orange |
| `gtt_generic_bar` | `bar-game.svg` | yellow |
| `gtt_pickem` | `pickem.svg` | purple |
| `gtt_manual` | `any-game.svg` | blue |

These are the ten ids in today's `src/lib/gameTypes.ts` (checked 20 Dec). Category tabs keep today's five (Golf,
Card, Yard, Bar, Other): Golf shows stroke play and Other the dice. The `Record` replaces the five places that pick a
game icon today (`GameRow.tsx`, `StartingPointReview.tsx`, `SetupPlaceholder.tsx`, `DashboardClient.tsx`'s
`QUICK_TILE_ICON`, `CompetitionGamesPanel.tsx`'s `CATEGORY_ICONS`) and with them `categoryIcon` /
`gameCategoryIcon.ts`.

## 7. Fonts

Archivo (variable, `wdth` 62-125, `wght` 100-900) through `next/font` with `display: 'swap'` and its generated
metric-matched fallback, so scores don't jump when the font arrives; Caveat Brush only in the logo component. Roles,
sizes and the source guard: `TYPOGRAPHY.md` sections 2 and 4.

## 8. Keeping them honest

**Stored choices are names from one library** (Zach, 20 Dec, D42: "enumerations stored in a library as much as we
can; not just for colors"). A team or crew color, a crew mark, a game type, a role, a person's state, a game's
stage: the database stores the name, a CHECK holds it to the library's set, and code looks up what to draw or say.
The library is the one TypeScript module per set (this file's tokens, `ds.CREW_MARKS`, `gameTypes.ts`,
`vocabulary.ts`), exported as a `const` array so the type, the CHECK and any `Record` keyed by it come from one list.

**A new color comes with its checks** (Zach, 20 Dec). Before a color enters ds.py it gets its job and the surfaces
it sits on, as rows in `check_tokens.py`'s `PAIRS`: text 4.5:1, large text and any mark a person must see to use
the part (a dot, a ring, an outline) 3:1. The 70 pairs there now all pass; a value that fails, or a pair that names a
token that doesn't exist, fails the check.

Three checks, each proved able to fail before it is trusted (CLAUDE.md, "prove the instrument can produce a red"):

1. **This file against ds.py, and every pair against its minimum:** `python3 docs/design/canvas/check_tokens.py`
   reads the `@theme` block above, compares every value with the ds.py constant it names, and measures every row of
   `PAIRS`. Run it after any change to either file. Both halves were proved to fail on a bad value.
2. **The app against this file (to build):** a test that reads `globals.css`'s `@theme` block and asserts it
   equals the block above, so the drawings and the app can't drift apart unnoticed.
3. **No hex outside the token file (to build):** a source guard, modeled on `vocabulary.guard.test.ts`, failing on
   a hex or `rgb(` color literal in a component. Its allowlist holds art: the glyph SVGs, the logo, the cup trophy's
   engraving (`CupTrophy.tsx`) and the medal rosette's gradients.

v1's four color and type issues (#946 the type scale, #1343 and #1353 light-mode values nobody checked, #1703
team-colored text) were closed as wontfix for v1; checks 2 and 3, the one look and section 3's team rule are the
rebuild's answers to them.

## 9. Open, for Zach

Settled 20 Dec: the warm holdovers moved to the page's cool values (ds.py's parts read `PAGE`, and 150 boards on the
Workflow Wireframes canvas were swept; the six dated itinerary look studies keep theirs as records); color names are
stored (D42); the two small tags are art exceptions in TYPOGRAPHY; new colors come with their checks.

1. **Team-colored text** (section 3): move `result_cells`, `projection_pill` and the tee sheet's team headers to
   Ink text on the team's tint, as drawn in the before and after.
2. **The ring around a crew dot** (`ds.dot`, `#474D69`). Why it was retired: `#474D69` was the dark float's line,
   retired on 1 Dec with the dark float, because sheets turned light when the all-dark page went. It was never
   checked or ruled as a ring; the dot was drawn before ds.py existed and the value came along when ds.py collected
   the parts the same day. Nothing in the brand docs, the plan or past chats records a ring design. It does two jobs,
   measured:
   - **A crew dot in a band** (the game bar, competition setup): every crew color already clears 3:1 against Ink
     (3.16 to 3.78) on its own, and the ring is 2.25:1 against Ink, so it does no job there. Proposed: no ring.
   - **The chosen swatch** in the crew color and icon pickers: the ring is the only thing saying which one is
     chosen, so it needs 3:1 against the page; `#474D69` has 6.9. But a chosen thing is the person's, and chosen is
     drawn in Pen everywhere else (the chip's `pen-text` outline). Proposed: the chosen swatch rings in `pen-text`
     (4.55:1 on the page), with the page's own gap inside it.

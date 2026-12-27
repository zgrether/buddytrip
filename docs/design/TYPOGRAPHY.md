# Typography: the ruleset for look D

**Ruled by Zach, 1 Dec 2026.** He adopted two weights in the text face and one reading size,
and screen titles show as typed. **The text face is Archivo at normal width (Zach, 11 Dec)**, replacing
the system fonts. Team names keep the 16 Nov rule for now. How a team name looks
next to a person's name is carried to the competition design (section 7).

**The specimen:** board `Pmdf-Type` on the brand kit canvas. It shows every role in the real
faces, and one card before and after.

**What this covers.** The redesign (look D, `BRAND.md` "The app look"): every canvas drawing and
every surface built from one. Today's code keeps `STYLE_GUIDE.md` section 2 until a surface is
rebuilt in look D. From then on, that surface follows this doc.

**Authority.**
- When this doc and a drawing disagree, this doc wins and the drawing gets fixed.
- When this doc and a ruling in `BRAND.md` or `REDESIGN_PLAN.md` disagree, stop and ask Zach. Do
  not resolve it silently.

**The one rule behind all the others: use a role, never a size.** Every piece of text is one of
the roles in section 2. If no role fits, that is a question for Zach, not a new size. Drift starts
when a surface picks its own size. Section 6 shows how far it has already gone on the canvas.

---

## 1. Three typefaces, one job each

| Face | Set as | Its job | Never |
|---|---|---|---|
| **Archivo, condensed** | width 62, weight 800 | The logo lettering, section labels, scores, times, day names | Anything a person named (people, teams, crews, trips, games, sheets), body text, buttons |
| **Archivo, normal width** (the text face) | width 100, weights 400 and 700 | Everything people read or tap: screen titles, names, body, buttons, chips, inputs, meta | Scores in tiles, section labels |
| **Caveat Brush** | weight 400 | Only the handwritten answer in the logo lockup ("a game", "the trip") | Any UI text, user content, emphasis |

**Ruled 11 Dec (Zach): the text face is Archivo at normal width.** Until then text was in the system
fonts (SF Pro, Roboto, Segoe UI by device), but nobody chose that: it was the app's existing setting
(`globals.css` `--font-sans`, the old "system fonts only" rule), carried over here on 1 Dec, and the
16 Nov ruling below was about width, not about which face. Zach picked Archivo from a study of three
(the system fonts, Archivo at normal width, Inter; board `Pmdf-TextFace` on the brand kit). One
family everywhere: the condensed cut for scores and labels, the normal width for everything else, and
nothing new to download. The roles, sizes and weights in section 2 did not change.

This follows Zach's ruling of 16 Nov (`BRAND.md`, "Type and the look"): condensed caps are for
scores, headlines and labels only; names and body text stay regular width. On 1 Dec Zach added
that a screen title shows as typed, never in caps, because almost every screen title is a name:
a crew, a trip, a competition, or a score sheet someone named.

**Condensed Archivo is always weight 800.** The condensed face reads as itself only when heavy. Anything that
needs to be lighter belongs in the text face (normal width, 400 or 700).

**Checked against the font file** (`@fontsource-variable/archivo`): the axes are `wght` 100–900 and
`wdth` 62–125. Its digits are tabular by default (advance widths 575–577), and it has `tnum`, so
scores and times line up in columns without extra work.

---

## 2. The roles

### 2a. Archivo roles

All of these are width 62, weight 800.

| Role | Size | Line height | Tracking | Case | Default color | Use for |
|---|---|---|---|---|---|---|
| `display` | 34 | 1.0 | .01em | caps | band text | The logo lockup "PUT ME DOWN FOR" on + Start, and filled in with the crew's name on the crew link's joining screen. Nothing else |
| `day` | 18 | 1.1 | .04em | caps | text | Day names on the itinerary and calendar ("FRI", "TODAY") |
| `step` | 30 | 1.0 | 0 | caps | Ink or band text | The setup-step band's title ("How is it scored?", a game's kind while it is set up). Ruled with the header audit, 17 Dec |
| `section` | 17 | 1.2 | .08em | caps | quiet | Section labels above a group ("PLAYERS", "WAYS TO SCORE", "FINAL"), flush left; the team letters over a cup's result columns. 17 since 17 Dec (Zach: 12 was too small on the board) |
| `label` | 12 | 1.2 | .08em | caps | quiet | Badges (Live, Final, Won), small captions in tiles ("Door", "Wi-fi"), a game's points ("2 PTS"), "TOTAL" on a score sheet |
| `time` | 15 | 1.2 | 0 | as typed | text | Clock times, the countdown, "Thru 9" |
| `score` | 20 | 1.0 | 0 | as typed | text, or by tile | A score in a row tile, a match margin ("2 UP"), the trip-ring number |
| `scoreLg` | 48 | 1.0 | 0 | as typed | text, or by tile | The one big score on a board or hero |

Two notes on these:
- `display` is the logo's lettering set live. The handwritten answer next to it is Caveat Brush
  at 38px, and the two always appear together.

### 2b. Text roles (Archivo, normal width)

| Role | Size | Weight | Line height | Default color | Use for |
|---|---|---|---|---|---|
| `title` | 19 | 700 | 1.2 | band text | The one screen title in the band, as typed: "Mom, Dad & me", "BBMI 2027", "Scrabble", "Blank sheet". One per screen. Two lines, then an ellipsis; never shrinks to fit. 19 since 17 Dec (Zach: 22 was too big on almost every header) |
| `headline` | 22 | 700 | 1.2 | text | A screen's own headline in the page, never in a band: the result on a finished game ("You won game 4") |
| `sheetTitle` | 18 | 700 | 1.25 | text | The title of a bottom sheet or dialog ("Which crew?", "Players") |
| `rowTitle` | 16 | 700 | 1.3 | text | The first line of a list row or card ("Golf · Kiva Dunes", a crew, a game), a person's name in a row |
| `button` | 16 | 700 | 1.2 | by button | Every pill and full-width button, filled or outlined ("Start · 3 playing", "+ Add a player", "Done") |
| `body` | 15 | 400 | 1.45 | text | Sentences, descriptions, input values, header text actions (Cancel) |
| `bodyStrong` | 15 | 700 | 1.45 | text | Emphasis inside body, the header's settling action (Finish, in Pen) |
| `sub` | 13 | 400 | 1.35 | quiet | The second line of a row, helper text, "Suggested by Tony" |
| `chip` | 13 | 700 | 1.2 | by chip | Choice chips (Yes / Maybe / No), small buttons inside a card (Vote, Decline), folder tab labels, the band's step label ("Who's playing") |
| `meta` | 12 | 400 | 1.3 | quiet | Dates beside a title, captions under avatars, row numbers on a score sheet, bottom-bar labels |
| `input` | 16 | 400 | 1.3 | text | Every text field, including its placeholder |
| `subtitle` | 15 | **500** | 1.2 | Ink mixed 72% with the band's color | The page name under a crew's name in a crew page's header ("Members", "Settings"), tight under the `title` (no gap; the title's line height drops to 1.1). Ruled 14 Dec (Zach) |

**Weights in the text face are 400 and 700 only,** with one exception: `subtitle` is 500, Zach's call on the look (14 Dec), because 400 read too light and 700 too heavy on the band's tint. It is the only 500. No 500, 600, 650, 800 or 900. Two weights
are enough to say "this is the thing" and "this is about the thing". Every weight added after
that only makes the difference between them harder to read.

---

## 3. Rules

### Case
- **Write strings in sentence case.** Uppercase comes only from `text-transform: uppercase` on the
  Archivo roles that call for caps (`display`, `day`, `section`, `label`).
- **Never type a word in capitals in source.** A string typed as "PLAYING WITH" reads letter by
  letter on some screen readers and becomes a second spelling of the word for
  `vocabulary.guard.test.ts` to miss. Type "Playing with" and let the role set it in caps. (The
  rule that every score sheet says TOTAL is met by the label "Total" in the `label` role.)
- Buttons, sheet titles and row titles are sentence case: "Start · 3 playing", "Which crew?".
- **A name always shows as its owner typed it**: a person, team, crew, trip, competition or named
  sheet, wherever it appears, the screen title included.

### A chosen state changes color, not weight
Folder tabs, the bottom bar and segmented choices show the chosen one by color, the blank line or
an outline and check. Changing the weight changes the text's width and makes the row shift when
the choice changes.

### Color

Text takes one of these pairs. The contrast ratios were computed with the WCAG formula from the
values in `claude/PALETTE.md`.

| Text | On | Ratio | Use |
|---|---|---|---|
| Ink `#10121F` | page `#E8EAEF` / card `#FFFFFF` / float `#F4F3EE` | 15.5 / 18.6 / 16.8 | text |
| Quiet `#4B4D5C` | page / card / float | 6.9 / 8.4 / 7.5 | `sub`, `meta`, `section`, `label` |
| Pen on light `#0F766E` | card / page / chosen fill `#D5F5F0` | 5.5 / 4.6 / 4.7 | Links and chosen text on a light surface |
| Paper `#F4F3EE` | Ink band | 16.8 | Band text |
| Band quiet `#A5AAC0` | Ink band | 8.1 | Band `sub`, `meta`, step label |
| Pen `#2DD4BF` | Ink band | 10.0 | Text actions in the band (Finish) |
| Ink | Pen fill | 10.0 | Text on a settling button |
| Faint `#A5AAC0` | card / page | 2.3 / 1.9 | **Placeholders and disabled text only. Never information** |

- **Never use bright Pen `#2DD4BF` as text on a light surface (1.55:1).** On light, Pen text is
  `#0F766E`.
- **Never dim text with opacity.** Pick the quieter token. Opacity stacks on top of itself and
  fails in light mode (an existing rule, `STYLE_GUIDE.md` section 2b).
- Text on a team-color fill uses `teamTextColor` (`src/lib/teamTextColor.ts`), and the team takes
  its deeper value wherever a score sits on it (`BRAND.md`).

### Sizes
- **Nothing is smaller than 12px.** That includes the condensed caps: at 62% width, Archivo below
  12px stops reading as letters.
- **Text fields are 16px, value and placeholder alike.** iOS Safari zooms the page when a field
  under 16px gets focus.
- **Exceptions are sized by the object, not the scale:** avatar initials (40% of the avatar's
  diameter, weight 700), the date tile on the Trip card ("MAR 12"), and glyphs and emoji inside a
  tile or avatar; and two tags inside a match row (Zach, 20 Dec): the strokes spread chip beside a
  player ("+2", `label` at 10px, `ds.match_name`) and the format tag in a tee-time row ("1V1" /
  "2V2", `label` at 9px, `ds.tee_match_row`). These count as art, not text. Each one says so in a
  comment where it is set.

### Numbers
- **A value and its unit:** the number takes the text color and the unit the quiet one, at the same
  weight (`STYLE_GUIDE.md` section 2c, `ValueUnit`). This rule carries over unchanged.
- **Numbers in a column line up.** Archivo's digits are tabular at every width, so scores and totals
  line up without extra work.
- Never truncate or wrap a number. If a number doesn't fit its slot, the layout is wrong.

### The bands, ruled 17 Dec (Zach; the header audit, style guide "Every header in use" and "Headers · before and after")
- **One inside-page bar.** Ink, back, the `title`, padding 6 / 8 / 8, a 48px row; on a game screen the crew's 5px strip
  on top (the game bar). The score sheet, the finished game and add or edit an itinerary item all use it.
- **A setup step's band** (Who's playing, Round options, How to score, Pick a game, How is it scored?): the step name in
  `chip`, then the big title in condensed Archivo at 30 beside a 56px tile when there is a game. One size for every step.
- **The trip's band:** the trip name is the `title` with the row to itself, up to two lines; the role, place and dates
  go on the line under it ("ADMIN · Gulf Shores, AL · Apr 15–19").
- **Desktop:** the tabs (Home, Crews, Events, You) have no band, the rail carries the wordmark; every game screen uses
  the one game bar.

### The sweep, ruled 17 Dec (P0-114)

Every look D screen was moved onto the roles, by the mapping on the style guide's "Type in use · before and after"
board, with three calls Zach made that day:

- An item's name in the itinerary is `rowTitle` (16), as in any row; the rows grow a little.
- The desktop rail's labels, crews included, are `body` (15 / 400), chosen by color like the bottom bar.
- A score below 40 is `score` (20); 40 and up is `scoreLg` (48). There is no size between.

Left as they are, on purpose: avatar initials (the avatar part sizes them), glyphs typed as characters (they become
icons), the logo, team names (section 7), and the 9.5px golf diagrams. The Competition setup and Score sheets pages
of the canvas were not in the sweep.

### Long text
- **Names stay on one line and end in an ellipsis.** Never shrink the text to fit, and never
  measure the rendered text to choose a size (`STYLE_GUIDE.md`, "Team names").
- **The names across the top of a score sheet are the exception (Zach, 27 Dec).** They are measured, and keep one
  look for all: Archivo's width goes from 100 down to 75 as the size goes from 16 down to 12, together, until the
  longest fits. If one still doesn't, names wrap at a space, and an ellipsis comes last. Never below 12px.
- A `title` gets two lines and then an ellipsis.
- Prose on a wide screen stops at about 65 characters per line.

### Characters that are really icons
In code, back, close, plus and chevrons are lucide icons, never the characters ‹ × + ›. The canvas
uses characters as stand-ins, and their sizes are not type sizes.

---

## 4. In code (for the build)

- **There is one home for the roles.** Whichever form the build picks (a Tailwind v4 `@utility`
  per role, a typed object like today's `EYEBROW`, or both from one source), the role names are the
  ones in section 2. A component asks for `label` or `rowTitle`, never for `12px` or `font-bold`.
- **Fonts load through `next/font`:**
  - Archivo with the `wdth` axis, `display: 'swap'`, and the metric-matched fallback `next/font`
    generates, so scores don't jump when the font arrives (`BRAND.md`).
  - Caveat Brush loads only in the component that draws the logo lockup.
- **A source guard enforces it:**
  - It fails on a font-size, weight, family or letter-spacing written outside the type module.
  - It also fails on an uppercase literal of three or more letters in copy.
  - Its allowlist holds the art exceptions in section 3.
  - Model it on `vocabulary.guard.test.ts`, and prove it can go red before trusting it green (see
    `CLAUDE.md`).
- **Retire `TYPE_SCALE` and `EYEBROW`** (`src/lib/typeScale.ts`) surface by surface as each one
  moves to look D. Don't delete them while today's surfaces still read them.

---

## 5. For agents: the checklist

Before a drawing or a component ships:

1. Every piece of text names a role from section 2. No bare sizes, no other weights.
2. Archivo appears only in the Archivo roles, always at 800 and width 62.
3. Caps come from the role, never from the string.
4. Text colors are only the pairs in the section 3 color table, with Faint only for placeholders and
   disabled text.
5. Nothing is under 12px, and every text field is 16px.
6. A chosen state differs in color, not weight.
7. Each art exception has a comment saying so.

---

## 6. Where the drawings stand today (measured 1 Dec 2026)

**What was measured.** The 32 look D pages on the Workflow Wireframes canvas: every page with the
Ink band and the slate page. Every styled text node with a font size was read; arrows and other
one-character glyphs were left out.

**What was found.** 54 size/weight combinations:
- **System sans:** 15 sizes (10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5, 16, 16.5, 17
  and 18) at five weights (400, 600, 650, 700, 800).
- **Archivo:** 16 sizes (10 to 50).

The roles in section 2 replace all of this. They were chosen from the most common uses, so most
pages move by half a pixel or one weight step. The mapping:

| Today on the canvas | Becomes |
|---|---|
| Section labels in the system sans, 11.5 / 700, typed in caps ("PLAYING WITH", "WHAT ARE YOU PLAYING?", "TRIP NAME") | `section` |
| Archivo caps at 11 and 11.5 ("Door", "Wi-fi", "Won", "Admin") | `label` |
| Band titles in Archivo caps at 24, 26 and 30 | `title` (22 / 700, as typed) |
| Team names on the cup header in Archivo caps at 16 ("Turkeys ›") | `rowTitle` (as typed) |
| Row and card titles at 14.5, 15, 15.5, 16 and 16.5, weights 650 to 800 | `rowTitle` (16 / 700) |
| Names in sheets and chips at 15 / 800 | `rowTitle` |
| Descriptions at 12.5, 13 and 13.5 / 400 | `sub` (13) |
| Card actions and chips at 13 and 13.5 / 700 (Vote, Decline, Confirm) | `chip` (13 / 700) |
| Main buttons at 16 / 800, add rows at 14.5 / 700 | `button` (16 / 700) |
| Times in Archivo at 14 / 700 | `time` (15 / 800) |
| Day names at 17 | `day` (18) |
| Scores at 19 and 20, the big score at 50 | `score` (20), `scoreLg` (48) |
| Bottom-bar labels at 11.5, chosen at 800 and the rest at 600 | `meta` (12), chosen by color |
| Folder tab labels at 12.5 and 13, chosen at 800 and the rest at 700 | `chip` (13 / 700), chosen by color |
| Text fields at 15 and 16 | `input` (16) |

The canvas is brought into line as the P0-87 pass reaches each page. From then on, Claude's
canvas generators read their recipes from one shared file instead of typing sizes.

---

## 7. Rulings and what is carried

**Ruled 1 Dec 2026 (Zach):**
1. **Team names keep the 16 Nov rule** for now: regular width, as typed (`rowTitle`). The cup
   drawing's team names in Archivo caps come into line with the rest of the canvas.
2. **Two weights in the text face, 400 and 700.** Adopted after the before-and-after on the
   specimen.
3. **One reading size (15) and one secondary size (13).** Adopted with 2.
4. **Screen titles show as typed, never in caps.** `title` moved from condensed Archivo to the text face
   (22 / 700). That covers game names ("Scrabble") as well as names people chose. A blank sheet's
   title is whatever its owner types, so a separate caps style for game names would split one
   slot into two looks.

**Carried to the competition design (open):** how a team name looks next to a person's name. The
drawn cup has two teams because it is modeled on BBMI 2026. A competition has to handle more teams
than that, and in a different layout, for example a points table. Zach likes team names looking
different from a person's name, but whether that needs another face is unknown. A lighter
option to test first is the team's color, already a solid chip or strip, with no change of face.
Unconfirmed.

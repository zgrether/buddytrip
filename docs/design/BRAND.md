# Brand: Put Me Down For

*Consolidated 2026-11-16 from the branding conversation's docs (`claude/POSITIONING.md`,
`claude/PALETTE.md` rev 3, `claude/MARKETING_KIT.md`) and the canvas "CrewCup — brand & launch
kit", pages **PMDF · logo routes**, **PMDF · Infographics** and **PMDF · Social**. Replaces the
naming rounds (CrewCup, Halfpoint, Who's Counting, Big Board, domain-first) as the reference.
The ones worth keeping are in `docs/design/history/`; the earlier rounds were retired.*

## Name and line

- **Put Me Down For**, short form **PMDF**. A working name: no trademark search yet.
- **Line:** Same crew. Every game. Anywhere. (For ads aimed at strangers: Any crew. Any game. Anywhere.)
- **The device:** the name finishes itself. "Put me down for ___" with a handwritten answer on
  the line: anything · the rematch · the cup · a 4 · the trip · Saturday.
- **Address:** `putmedownfor.com` is on every marketing piece and is **not registered yet**.

## Logo (Route A, round 5)

- The blank is a **hand-drawn line in Pen**, and it is the **last character**: `PMDF ___` and
  `PUT ME DOWN FOR ___`, built the same way. Never an underline beneath the letters.
- **Icon:** PM over DF, the blank after the F.
- **Motion:** each letter opens into its word (P→PUT, M→ME, D→DOWN, F→FOR), pushing the blank along.
- **Filled in:** a handwritten answer sits on the blank, which grows to the answer's width.
- Lettering is Archivo (width 62, weight 800); the handwriting is Caveat Brush. Both are SIL Open
  Font License and are the working fonts (no outside designer for now).
- **The files exist** (16 Nov): 13 SVGs (outlined, no font needed), 22 PNGs and `favicon.ico`, in
  `docs/design/logo/` with their README (the project copy is `claude/LOGO_FILES.md`). Wiring them
  into the app (manifest `name` Put Me Down For, `short_name` PMDF, icons, favicon) is part of the
  rename; `public/` still holds the BuddyTrip icons.
- **Favicon (approved 16 Nov):** the single **P** and the blank (`option-favicon-p.svg`) for the
  browser tab, since PM/DF blurs at 16 px; the home-screen icons stay PM/DF. The `favicon.ico` in the
  set is built from the full icon and has to be rebuilt from the P (16, 32 and 48 px PNGs of it are
  already in `png/icons/`).

## Color

| Name | Value | Job |
|---|---|---|
| **Ink** | `#10121F` | Text, scores, the logo's letters; dark mode's header and bar |
| **Ground** | `#EDECE6` light mode · `#E8EAEF` dark mode | The app's page; cards are white on both. Light mode is warm between white bands; dark mode is a cool light slate between Ink bands (30 Nov) |
| **Paper** | `#F4F3EE` | Warm. Light text on Ink, the logo and marketing. Not a surface in the app: sheets and dialogs are the cool page gray (18 Dec) |
| **Pen** | `#2DD4BF` | The one brand color: every button and fill, always with Ink text (10:1) |
| **Pen on Paper** | `#0F766E` | Pen for thin lines and links on light grounds (never on Ink) |
| Live | `#D42B2E` Day · `#FF5247` Night | Always with its dot and the word Live |
| Won | `#E3B341` fill, Ink text | Gold only ever means won |
| Waiting | text `#92400E` / `#FDBA74`, line `#D97706` / `#FDBA74`, faint wash | Something waits on someone (Suggested, Pending, Invited, a vote not cast); dashed when it waits on you. Never a fill |
| Danger | text `#B91C1C` / `#F87171`, line `#DC2626` / `#F87171`, faint wash | Errors, declined, anything that deletes. Never a fill; Delete is an outlined button |

**Two modes, both with a light page** (Zach, 30 Nov; the first attempt at each). **15 Dec: the app ships the dark mode only (Ink bands); light mode is kept here as a record, not built** (see Type and the look). The page stays light
in both because it has to read in sun on a golf course and at any hour, for a glance or for entering
scores; light mode was added late in v1 and worked better on bright days. What changes is the bands and
the page's tone:

| | Light mode | Dark mode |
|---|---|---|
| Header and bottom bar | White, Line border | Ink `#10121F` |
| Inside the bands | Paper `#F4F3EE`, raised `#E3E1DA` | `#1A1D2E`, `#272B40`, line `#32374E`, text Paper, quiet `#A5AAC0` |
| Ground (the page) | `#EDECE6` | `#E8EAEF` |
| Card | `#FFFFFF` | `#FFFFFF` |
| Raised | `#E3E1DA` | `#DDE1E8` |
| Line | `#D5D2C9` | `#CDD2DB` |
| Quiet text | `#4B4D5C` | `#4B4D5C` |

There is no all-dark page any more: the former Night ground `#10121F` and its card, raised and line
values live on only inside dark mode's Ink bands. The Night values of Live, Waiting and Danger apply
there too (a Live badge in an Ink header). Paper stays warm for the logo and marketing; dialogs moved to
the cool page gray on 18 Dec.

Teams and crews pick from eight: Red `#C8102E`, Orange `#F56A0B`, Yellow `#FFD21F`, Lime
`#84CC16` (replaces today's cyan), Green `#167F2F`, Blue `#2A62F0`, Purple `#8B3DFF`, Pink
`#F0509B`. Full contrast table and text-on-fill pairs: `claude/PALETTE.md`.

**Rules:** Pen is for the person (anything you write, tap or fill in), never a team, a score or a
status. A solid color is a team or a crew; chrome is Ink and Paper. Games get a pale tint of one
of the eight with an Ink glyph, never a new hue. A team may be red; Live is told apart by its dot
and word. **A status is never a fill** (29 Nov): Waiting and Danger are text, a faint wash and an
outline, and they are the only two. Today's planning, ready and owner colors retire (roles are Ink
labels); warning becomes Waiting. Values and contrast: `claude/PALETTE.md` revision 6.

## Type and the look (Zach's rulings, 16 Nov 2026, in `claude/BRAND_HANDOFF.md`)

| Part | Status |
|---|---|
| Palette tokens | **Adopted** |
| Paper and Ink neutrals as the app's backgrounds | **Adopted now**, with the redesign (nobody is actively using the app, so no one is affected) |
| Archivo, and scores in tiles (gold for the winner) | **Adopted on the score surfaces** Phase 2 builds. Condensed caps for scores, headlines and labels only (refined 1 Dec: screen titles show as typed, `TYPOGRAPHY.md`); names and body text stay regular width |
| Game glyphs | **Adopted** (16 Nov). Ten drawn glyphs, one per game type, Ink on a tinted tile; lucide for the tab bar and utility icons. Files in `docs/design/glyphs/`; `claude/GAME_GLYPHS.md` (source, stage table, build notes); how it was decided: `claude/GLYPH_STUDY.md` |
| Crests | **Left out** unless the design needs them |
| One look, no theme choice | **Ruled (Zach, 15 Dec):** the app is bright on purpose, so it ships one look and drops today's Appearance setting (light, dark or system). The look is the **Ink bands** (the dark column below), as every look D drawing has it; the white-band version is retired for now. A theme choice may come back later (Later-25) |

Process (Zach, 16 Nov): design first, then work out the cost, then decide; cost is not a reason to skip
the design step.

## The app look (Zach, 30 Nov 2026: look D, in two modes)

**The reference for how it looks is the brand kit's Style guide page** (1 Dec), rendered from
`docs/design/canvas/ds.py`: every color, button, chip, band and sheet, each marked Ruled, Drawn or Open.
This section records the decisions; the guide is what to build from.

Drawn on the Workflow Wireframes canvas, row "Itinerary · how much color?": light mode is
`p-ItinLook-dlight`, dark mode is `p-ItinLook-ds1`. From the itinerary card pass. Zach: a continuing
evolution of the style guide and palette, not a new direction, and a first attempt at both modes.

- **Bands top and bottom on every screen:** white in light mode, Ink in dark mode (header text Paper,
  quiet `#A5AAC0`, panels inside on the dark card and raised values). The page between is light in both.
- **The crew's strip** (Zach, 1 Dec): anything inside a crew carries the crew's color as a 5px strip
  along the top edge of the header band: the crew's own pages, a game or competition in it, a trip and
  everything on the trip. The crew's name and color also sit in the band (a chip on + Start, the ‹ back
  link inside a crew competition; past + Start the chip is the crew's dot alone). A solid color means a
  team or a crew, so the strip needs no label. No crew (Enter names), no strip.
- **Crew colors are their own** (Zach, 14 Dec, `d-CrewColors` option B): the eight team hues made deep
  enough that every crew icon is white (Red `#C8102E`, Orange `#C2410C`, Ochre `#A16207`, Lime `#4D7C0F`,
  Green `#167F2F`, Blue `#2A62F0`, Purple `#8B3DFF`, Pink `#C2185B`). Teams keep the bright team colors on
  cup boards. A new crew starts in the brand: the PMDF icon (the P and its blank) on deep teal `#0F766E`,
  until someone picks a color and icon in its optional second step or in Settings. `ds.CREW_COLORS`,
  `ds.CREW_DEFAULT`.
- **The wordmark names the main pages** (Zach, 14 Dec): Home's band is the PMDF wordmark with its blank
  empty; the Crews tab fills it in, "PMDF *a crew*", and Events "PMDF *an event*", the answer in the hand on
  the Pen blank. You is just "Settings". On desktop the rail's wordmark fills in the same way. Everywhere
  else, no PMDF.
- **Folder tabs.** The chosen tab takes the page's color and rises into the bar with rounded top corners
  and small curved feet, so tab and page read as one piece; the other tabs are quiet text on the bar.
- **The blank line marks the chosen tab:** the logo's hand-drawn line under the label, Pen on Paper
  `#0F766E` on a light page, Pen on a dark one.
- **Archivo** (condensed) for times, the countdown and day names, besides scores, section labels and
  the logo lettering. Screen titles and every name show as typed in the text face, Archivo at normal width (1 Dec; the face ruled 11 Dec). The full
  type rules: `TYPOGRAPHY.md`.
- **Tinted tiles** on Confirmed itinerary items, by kind: a pale tint of one of the eight with an Ink
  icon (food and yard orange, water blue, travel purple, the house lime, golf green, cards red). One set
  of tints for games and itinerary alike, 26% of the team color over white (`claude/PALETTE.md`, Tints).
  Tentative and Needs details stay grey, so a plan takes its color when it is confirmed.
- **Actions and choices look different.** Actions are pill buttons: solid Pen for the one that settles
  something (Confirm, Vote, Score hole 10), outlined for the rest. Choices (Yes / Maybe / No, a house,
  a day) are smaller chips: outlined when not chosen; the chosen one gets a pale Pen fill `#D5F5F0`, a
  `#0F766E` outline and a check, never the solid fill. A two-way switch in the header (the house)
  shows the chosen side by its outline alone.
- **The pale Pen fill is a highlight, never a background** (Zach, 10 Dec). It has two jobs, and both
  pick one thing out of several: **chosen** (the option you picked, above) and **you among others**
  (your game on a cup board, your row in the standings, your match or foursome in a round). The test:
  would this screen look different if the thing weren't yours? Where everything on screen is yours
  (Home, your crews, Recent), nothing takes the fill; the red Live badge says live. There is one pale
  fill, not a second brighter one for live. A list with more than one or two filled rows has failed the
  test. Today's app also uses the faint accent for banners, icon tiles and hover; those move to Raised
  or a status color as their screens are rebuilt. A screen that needs both meanings at once (pick'em's
  match card) gives them two looks: the fill for chosen, the outline for yours.
- **The + is solid Pen with an Ink plus**, the app's main action on every screen.

Everything below the bands is the same in both modes: the cards, tints, chips, blank line (Pen on
Paper, since the page is light in both) and Pen.

People keep today's avatar (the icon each person picks; Google photos as an option later).
`claude/BIG_BOARD_LOOK.md` is the source for tiles; where it says the brand has no hue, or that
today's app is dark-forced, `claude/PALETTE.md` and this doc override it.

## Copy rules

US spelling. "Won", never "takes". "Cancel", never "abandon". No real event names. Points are
"awarded", never "paid". Every score sheet says TOTAL. No golf-only or betting words in a
headline or the line. Money: "it tracks who owes whom; it never touches the money."

## Dialogs and navigation surfaces (approved 16 Nov, `claude/PALETTE.md` rev 5)

| Surface | Light | Dark |
|---|---|---|
| Float (dialogs, bottom sheets, popovers), `--color-bt-card-float` | `#E8EAEF`, the page's cool gray (Zach, 18 Dec; was Paper `#F4F3EE`, ruled 1 Dec while light mode's page was warm) | retired with the all-dark page |
| Line on a float | `#CDD2DB` (18 Dec; was `#D5D2C9`) | retired |
| Chrome (navigation) | `#FFFFFF` with a Line border | Ink `#10121F` header and bottom bar (30 Nov; was `#151726` over an all-dark page) |
| Sticky nav, translucent, `--color-bt-nav-bg` | `rgba(244,243,238,0.85)` | `rgba(16,18,31,0.85)` |

Weak spots to watch on a phone: white cards separate less on the light ground (1.18:1) and white insets in light dialogs (1.11:1), so borders carry the separation; a Red team fill on the dark float relies on its white text.

## What changes in the app (for the specs, not built)

- **Two standing rules change:** "system fonts only" (now Archivo everywhere: condensed for scores, labels, times and the logo lettering, normal width for all other text, ruled 11 Dec; `TYPOGRAPHY.md`) and game
  icons (a drawn glyph per game type on a tinted tile, replacing `categoryIcon` / `CATEGORY_ICONS`). lucide
  stays for the tab bar and every utility icon. An unknown game type falls back to the dice. Category tabs
  are unchanged (Golf, Card, Yard, Bar, Other; Golf shows the stroke play glyph, Other the dice).
- **Stage rule:** the game tile is grey until scoring is on and full tint after (today's "armed" signal,
  moved from the icon to the tile). **Teal is not a status.** Live games carry the red Live badge. Stage
  table in `claude/GAME_GLYPHS.md`. The game list in both modes is the board's **B · Day** list on the
  mode's page; **B · Night** belonged to the retired all-dark page.
- **Neutrals map onto today's tokens** (light mode / dark mode, both with a light page since 30 Nov):
  `--color-bt-base` `#EDECE6` / `#E8EAEF`, `-card` `#FFFFFF` / `#FFFFFF`, `-card-raised` `#E3E1DA` /
  `#DDE1E8`, `-border` `#D5D2C9` / `#CDD2DB`, `-text` Ink in both, `-text-dim` `#4B4D5C` in both. The
  bands need their own tokens: background white / Ink, text Ink / Paper, quiet `#4B4D5C` / `#A5AAC0`,
  line `#D5D2C9` / `#32374E`. (Until 30 Nov this line held the all-dark page's values, `#10121F`
  ground and `#1A1D2E` cards; they now apply only inside the Ink bands.)
- `--color-bt-accent` splits into a fill token and a text token in light mode;
  `--color-bt-on-accent` becomes Ink.
- **Team colors take the deeper values** wherever a score sits on a team fill (white on today's
  green is about 2.3:1). Teams saved as cyan need a mapping; how team color is stored (name or hex)
  decides how.
- Archivo becomes the app's first web font: `font-display: swap` and a metric-matched fallback so
  scores don't jump.
- **The rename from BuddyTrip** (which is taken: an App Store "Buddytrip" and both domains):
  `name` Put Me Down For, `short_name` **PMDF** (never "Put Me Down"), the domain, icon files,
  the email sender (`BuddyTrip <noreply@bbmi.app>` today) and a redirect from `bbmi.app`
  (`DOMAIN_AND_EMAIL.md` section 4).

## Still open

- **The marketing kit still shows crests and the round 1 glyphs.**

- ~~**Dialogs in dark mode:** sheets are warm Paper today; check them against the cool slate page.~~
  Settled 18 Dec (Zach): sheets and dialogs are the cool page gray `#E8EAEF` (ds.FLOAT), with white rows inside.
- **Glorious** (the bronze on glorious holes) is tabled until the game and competition styles are
  reviewed (Zach, 29 Nov); it sits next to Won gold. The other status colors were ruled 29 Nov.
- **Domains:** Zach buys them himself (`putmedownfor.com`, `putmedownfor.app`; `pmdf.app` for
  short links). Nothing with the address on it is posted until then.
- Trademark search (none done for Put Me Down For), App Store / Play names, social handles.
- A say-it-aloud test; a device check in sunlight; a color-blindness check (Pen vs Green).
- **Don't re-propose:** the Board logo with the ME tile lit, a rectangle blank, a pencil or check
  mark, the line as an underline, a single in-between teal, near-black Ink, volt, and the round 1
  abstract game glyphs (two circles for skins, two triangles for match play, three bars for rack).

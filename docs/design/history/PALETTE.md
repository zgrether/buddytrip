> **History, moved from the claude.ai project on 22 Dec 2026.** Why each color is what it is, and Zach's
> palette rulings 1 to 14. The values in use are `docs/design/canvas/ds.py` and `docs/design/BRAND_TOKENS.md`;
> where they differ from this page, they win. `claude/` paths below now live in `docs/design/` or this folder.

# Put Me Down For: palette and logo direction

_Revision 10, 1 Dec 2026. Drawn on the canvas "Put Me Down For — brand kit" (formerly "CrewCup — brand & launch kit"), page "PMDF · Logo and palette" (boards "Palette · Ink, Paper, Pen", "One Pen", "Route A · round 5 · the line as a character" and "Status"). Adopted by Zach for the redesign; not yet built into the app. Since 1 Dec the values in use live in the repo's `docs/design/canvas/ds.py`, rendered on the brand kit's "PMDF · Style guide" page._

- _Revision 2 (16 Nov): Ink is blue-black instead of near-black, and the bright teal is the primary brand color._
- _Revision 3 (16 Nov): one brand color with two tones is settled, and the second tone is named "Pen on Paper"._
- _Revision 4 (16 Nov): the logo is confirmed, the new neutrals are adopted as the app's backgrounds, and the Big Board look is adopted in part. See "Rulings"._
- _Revision 5 (16 Nov): the float and chrome surfaces get values (proposed, not yet reviewed by Zach), and the logo files exist (`claude/LOGO_FILES.md`)._
- _Revision 6 (29 Nov): status colors. Two remain, Waiting (amber) and Danger (red), never a fill; planning, ready and owner retire; Glorious is tabled. From the itinerary card pass (P0-76). See "Status" and ruling 10._
- _Revision 7 (30 Nov): the light ground turns cool (light slate `#E8EAEF`) and light-mode chrome becomes Ink, from look D on the Workflow Wireframes canvas. A continuing evolution, not a new direction (Zach). Dark mode's chrome is still to design. See ruling 11._
- _Revision 8 (30 Nov): two modes, both with a light page. Light mode: white bands, the warm ground `#EDECE6`. Dark mode: Ink bands, the light slate `#E8EAEF`. The all-dark page is retired; its values live inside the Ink bands. A first attempt at each (Zach). No sun test needed: v1 already showed what reads on a course. See ruling 12._
- _Revision 9 (30 Nov): one set of tile tints, written down for the first time. The game glyph tiles (16 Nov) and the itinerary tiles (29 Nov) had been drawn with different values. See "Tints" and ruling 13._
- _Revision 10 (1 Dec): sheets and dialogs are Paper in both modes; the dark float `#30354D` and its line `#474D69` are retired. See "Float and chrome" and ruling 14._

_US spelling throughout, per the copy rules in `claude/PRODUCT_SCOPE.md`. `claude/BRAND_HANDOFF.md` maps these values onto the app's tokens._

## Both themes are live

The app has a light mode and a dark mode today (Zach, 16 Nov 2026). `STYLE_GUIDE.md` agrees: `next-themes`, a `.dark` class toggle, default theme `dark`, and a light and a dark value for every `--color-bt-*` token. So both tones of Pen matter inside the app.

**Correction:** `claude/BIG_BOARD_LOOK.md` describes today's theme as "Dark navy, forced" and lists "dark-forced" as a standing rule. That is wrong and should not be relied on.

## The logo: Route A, "The Blank" (confirmed by Zach, 16 Nov 2026)

- The name finishes itself, "Put me down for ___".
- The blank is **a hand-drawn line in the brand color**, not a rectangle. No pencil, no check mark.
- **The line is the last character, in every form.** The short form is `PMDF ___` and the long form is `PUT ME DOWN FOR ___`, built the same way. The line is never an underline beneath the letters.
- **Motion:** each letter opens into its word (P to PUT, M to ME, D to DOWN, F to FOR) and the blank is pushed along at the end.
- **Icon:** the two-line version: PM over DF, with the blank after the F.
- **Everywhere else:** the one-line version.
- **Filled in:** a handwritten answer sits on the blank ("a 4", "Saturday") and the blank grows to the answer's width. Unfilled, it is 0.8 em wide, a little under two letters.
- **Fonts:** Archivo (width 62, weight 800) for the letters and Caveat Brush for the handwriting. Both are free fonts under the SIL Open Font License. No outside designer is planned for now, so these are the working fonts.
- **The files exist:** SVG and PNG logos, app icons, a maskable icon and a favicon. See `claude/LOGO_FILES.md`.
- Known catch on the icon: with the blank after the F, the top-right corner is empty and the block is not symmetric.
- Retired: the Board logo with the ME tile lit, from a separate chat on 15 Nov.

## The idea: Ink, Paper, Pen

| Name | Value | Job |
|---|---|---|
| **Ink** | `#10121F` | Blue-black, not black. Everything printed: text, scores, the letters of the logo. Also the dark-mode bands. |
| **Paper** | `#F4F3EE` | Slightly warm against the cool ink. The light text color on Ink, sheets and dialogs in both modes, and the brand's light ground in marketing. |
| **Pen** | `#2DD4BF` | The brand color. Every button and fill, in light mode and dark, always with Ink text (10:1). Lines and links on Ink. |
| Pen on Paper | `#0F766E` | The same Pen for light backgrounds: thin strokes and links, including the logo's blank. 4.9:1 on Paper, 4.6:1 on the light ground, 5.5:1 on white. |

**One brand color, two tones.** This is the standard pattern, not two brand colors: Apple's guidelines ask for a light and a dark variant of any custom color, Material maps its primary role to a different tone per theme, and Spotify moved its buttons to black text on its bright brand green for the same reason Pen is bright here. A single in-between teal was tested and rejected ("One Pen" board): `#0A847A` reaches about 4:1 on both grounds but needs white button text at 4.6:1 and looks dull at night.

**The one limit.** Pen on a light ground is 1.7:1, so it is never a thin line or small text there. That is the only job the second tone has.

### What changes in the accent tokens

| Token | Light today | Light new | Dark today | Dark new |
|---|---|---|---|---|
| `--color-bt-accent` as a **fill** (primary buttons, badges) | `#0d9488` | `#2dd4bf` | `#2dd4bf` | `#2dd4bf` |
| `--color-bt-accent` as **text or a thin line** (links, active states) | `#0d9488` (3.7:1 on white) | `#0f766e` | `#2dd4bf` | `#2dd4bf` |
| `--color-bt-on-accent` | `#0d1f1a` | Ink `#10121F` | `#0d1f1a` | Ink `#10121F` |

Today one token serves both fills and text in light mode. They now take different values there, so the token splits in two (a fill token and a text token).

**Why teal.** Eight team colors, red for live and gold for won already use most of the hue wheel. Teal sits on the far side of the wheel from red, orange and gold, so a live game and a win always stand out against it. Its only close neighbors are green and cyan, which the team list below is adjusted for.

## Signals

| Name | Value | Rule |
|---|---|---|
| Live | `#D42B2E` (light, white text) · `#FF5247` (dark, Ink text) | Always shown with its dot and the word "Live". That, not the hue alone, is what tells it from the Red team. |
| Won | `#E3B341` fill with Ink text · `#7A5A0C` text on light · `#F6DC8B` text on Ink | Gold only ever means won. |

## Status (adopted 29 Nov 2026; board "Status" on the brand kit canvas)

**A status is never a solid fill.** A solid color means a team or a crew, so a status is colored text, a faint wash and an outline. Two statuses cover what the app needs:

| Status | Text, light | Wash, light | Line, light | Text, dark | Wash, dark | Line, dark | Jobs |
|---|---|---|---|---|---|---|---|
| **Waiting** (amber) | `#92400E` | `#FBF1E6` | `#D97706` | `#FDBA74` | `#353036` | `#FDBA74` | Something waits on someone: Suggested, Pending, Invited with no answer, a vote not cast. **Dashed** when it waits on you (a suggestion for an organizer to decide). |
| **Danger** (red) | `#B91C1C` | `#FCEEEE` | `#DC2626` | `#F87171` | `#352736` | `#F87171` | Errors, declined and can't-make-it, anything that deletes. Delete is an outlined button with red text, never a red fill. |

Contrast: Waiting text 7.1:1 on a light card and 9.9:1 on a dark card; Danger text 6.5:1 light and 6.0:1 dark; every text value is at least 4.5:1 on its own wash.

**Why these values.** Waiting's dark-mode value leans orange (31°) so it isn't read as Won gold (42°) at night; in light mode its text is a deep amber, and the bright `#D97706` is used only for the line. Live red stays a filled pill with a dot and the word; Danger is never filled, so the two reds keep separate jobs.

**Retired from today's `STYLE_GUIDE.md`:**

| Today | Becomes |
|---|---|
| Warning (amber) | Waiting, with the darker light-mode text above |
| Planning (blue) | Gone. Info frames and samples are Raised with quiet text; the Organizer badge is an Ink label, like ADMIN |
| Ready (orange) | Gone. It colored itinerary categories; the new itinerary has none (P0-76) |
| Owner (amber) | Gone. Roles are Ink labels (ADMIN, ORGANIZER); amber means Waiting only |
| Glorious (bronze) | **Tabled** (Zach, 29 Nov, kept tabled 1 Dec): decided with the game and competition styles, since it sits next to Won gold |

## Neutrals (adopted as the app's backgrounds, Zach, 16 Nov 2026)

| | Bands (header, bottom bar) | Ground | Card | Raised | Line | Quiet text |
|---|---|---|---|---|---|---|
| Light mode | `#FFFFFF`, Line border | `#EDECE6` | `#FFFFFF` | `#E3E1DA` | `#D5D2C9` | `#4B4D5C` |
| Dark mode | Ink `#10121F` | `#E8EAEF` | `#FFFFFF` | `#DDE1E8` | `#CDD2DB` | `#4B4D5C` |
| Inside the Ink bands | — | `#10121F` | `#1A1D2E` | `#272B40` | `#32374E` | `#A5AAC0` |

These replace today's surfaces (light base `#d8e0e8`, dark base `#0a0e1a`). Zach's reason for doing it now: nobody is actively using the app, and changing it with the redesign is the most efficient way to implement the new look.

Quiet text is 6.9:1 or better on every ground and card above.

**Both modes keep a light page** (ruling 12). The app has to read in sun on a golf course and at any hour, for a glance or for entering scores; in v1, light mode was added late and worked better on bright days. So the modes differ in their bands and the page's tone, not in a dark page. Dark mode's page is a cool light slate because a warm ground beside Ink bands read as a second palette (ruling 11). On the light slate: a white card separates at 1.2:1 (borders carry it), Ink 15.5:1, quiet text 6.9:1, Pen on Paper 4.6:1. The former all-dark page (`#10121F` ground) is retired; its values, and the Night values of Live, Waiting and Danger, apply inside the Ink bands. Paper `#F4F3EE` stays warm for sheets, dialogs, the logo and marketing.

### Float and chrome (proposed 16 Nov 2026; the float ruled 1 Dec)

These fill the two levels of `STYLE_GUIDE.md` that the table above left out.

| Surface | Token today | Light | Dark |
|---|---|---|---|
| Float (dialogs, bottom sheets, popovers) | `--color-bt-card-float` | `#F4F3EE` (Paper) | `#F4F3EE` (Paper), **ruled 1 Dec** (ruling 14). `#30354D` is retired with the all-dark page it was made for. |
| Chrome (navigation) | `--color-bt-card` (light), `#111827` (dark) | `#FFFFFF`, with a Line border | Ink `#10121F`: the header and the bottom bar (30 Nov; was `#151726` over an all-dark page) |
| Line on a float surface | | `#D5D2C9` (unchanged) | `#D5D2C9` (the dark float's `#474D69` is retired with it) |
| Sticky nav, translucent | `--color-bt-nav-bg` | `rgba(244,243,238,0.85)` | `rgba(16,18,31,0.85)` |

Why these values:

- **One float in both modes.** Since both modes keep a light page (ruling 12), a sheet rises from a light page either way, so it is Paper either way. A dark float would only have been right over the retired all-dark page.
- **Light float is Paper:** Ink 16.8:1, quiet text 7.5:1, Pen on Paper 4.9:1.
- **Dark chrome `#151726`** (superseded by Ink on 30 Nov): Paper text 16.0:1, quiet text 7.7:1, Pen 9.5:1.

Two weak spots:

- A white inset on the float separates at 1.11:1, against 1.18:1 today. Insets inside sheets and dialogs need the Line border.
- A white card on the light ground separates at 1.18:1, against 1.33:1 today.

## Teams and crews: the eight they pick from

| Name | Fill | Text on it | Hue | In the app today |
|---|---|---|---|---|
| Red | `#C8102E` | white | 350° | red |
| Orange | `#F56A0B` | Ink | 24° | orange |
| Yellow | `#FFD21F` | Ink | 48° | amber |
| Lime | `#84CC16` | Ink | 84° | (new; replaces cyan) |
| Green | `#167F2F` | white | 134° | green |
| Blue | `#2A62F0` | white | 223° | blue |
| Purple | `#8B3DFF` | white | 264° | purple |
| Pink | `#F0509B` | Ink | 332° | pink |

The app's picker today offers blue, green, purple, cyan, red, amber, pink and orange (Zach's screenshot of Edit Team, 15 Nov 2026).

**The one change Pen requires: cyan goes, Lime comes in.** In the current Edit Team sheet the cyan swatch sits right above a teal Save button and the two read as the same family. Hues from about 150° to 205° belong to Pen alone.

**The other values are deeper versions of the same colors**, tuned so score text on a filled tile passes 4.5:1 (white on the current green is about 2.3:1). With score tiles adopted, they are needed wherever a score sits on a team-color fill.

Every text-on-fill pair above is 4.5:1 or better. Every fill is 3:1 or better against the dark ground; Red is 2.8:1 against a dark card, so a Red tile on a card relies on its white text, not its edge. Orange, Yellow, Lime and Pink are below 3:1 against the light ground, so in light mode they are only used as filled tiles with Ink text, never as thin lines or small text.

## Tints

One pale tint per team color: 26% of the team color over white, with an Ink glyph or icon. It is the same tint in both modes, because tiles always sit on a light card. Game tiles and itinerary tiles share the set, since a trip game is also an itinerary item.

| Team color | Tint | Games (glyph tiles) | Itinerary kinds |
|---|---|---|---|
| Green `#167F2F` | `#C2DEC9` | Golf (all five golf formats) | Golf |
| Red `#C8102E` | `#F1C1C9` | Cards | |
| Orange `#F56A0B` | `#FCD8C0` | Yard | Food |
| Yellow `#FFD21F` | `#FFF3C5` | Bar | |
| Lime `#84CC16` | `#DFF2C2` | | The house |
| Blue `#2A62F0` | `#C8D6FB` | Any game (the dice) | Water, beach |
| Purple `#8B3DFF` | `#E1CDFF` | Pick'em | Travel |
| Pink `#F0509B` | `#FBD2E5` | | |

A tile is grey (Raised) until it earns its tint: a game until scoring is on, an itinerary item until it is Confirmed.

## Rules

1. **Pen is for the person.** Anything you write, tap or fill in. Never a team, a score tile or a status.
2. **A solid color is a team or a crew.** Chrome is Ink and Paper.
3. **Live is red with its dot and word. Gold is won.**
4. **Games get a tint, not a new hue.** Each game type's token is its glyph on a pale tint of one of the eight, with an Ink glyph. A solid fill always means a team or crew.
5. **Fills are always Pen. On a light ground, lines and text are Pen on Paper.** Pen on Paper never appears on Ink.
6. **A status is never a fill.** Waiting (amber) and Danger (red) are text, a wash and an outline; nothing else is a status color.

## Rulings (Zach)

1. **There is a Red team** (15 Nov; Ohio State, Cincinnati Reds). This changes the scope line "Red means live. Nothing else on Home is red" to: Live is red **with its dot and word**; a team may be red.
2. **Yellow stays**, next to Won gold (15 Nov).
3. **Ink has a blue-purple tone; pure black is too bleak for night** (16 Nov).
4. **The bright teal is the primary brand color** (16 Nov).
5. **One brand color with two tones, not a single in-between value** (16 Nov).
6. **The logo is the Blank; the Board version is retired** (16 Nov).
7. **The new neutrals are adopted as the app's backgrounds now** (16 Nov).
8. **The Big Board look is adopted in part** (16 Nov): Archivo and scores in tiles on the score surfaces the redesign builds; crests and the 32 custom glyphs deferred, lucide stays; light as the default theme not ruled. _(Glyphs reopened the same day: ten drawn game glyphs adopted, lucide for everything else, crests left out.)_
9. **No outside designer for now** (16 Nov).
10. **Status colors** (29 Nov, on the Status board): Waiting in amber ("definitely", over an Ink-only version), with the board's never-a-fill rule, Danger values and the retirements above. Glorious is tabled until the game and competition styles are reviewed.
11. **The app look: D** (30 Nov, on the Workflow Wireframes canvas): folder tabs, the blank line under the chosen tab, tinted tiles on confirmed items, choice chips apart from action buttons, a teal +; beside Ink bands the page is a cool light slate. Recorded in `BRAND.md`, The app look.
12. **Two modes, both with a light page** (30 Nov): light mode is D with white bands and the warm ground; dark mode is D with Ink bands and the light slate. A first attempt at each. The all-dark page is retired: readability in sun and at any hour matters more than a dark screen at night (Zach).
13. **One set of tints** (30 Nov): the game glyph values win; itinerary tiles use the same tint for the same color.
14. **Sheets and dialogs are Paper in both modes** (1 Dec, the style guide's open items): the dark float `#30354D` and its line are retired.

## To check at build time

- **Existing teams on cyan.** Any team saved with cyan needs a mapping (to Lime or another color) before the swatch is removed. How team color is stored (a name or a hex value) was not checked.
- **Where the accent token is used as text in light mode.** Each of those needs the text value, not the fill value, once the token is split.
- **Where planning, ready and owner are used today.** Each use moves to Ink, Raised or Waiting as above; Glorious stays as it is until it is ruled.
- With a color-blindness simulator. Pen and Green differ by hue more than by lightness, which is the weakest pairing in the set. Waiting amber and the Orange team differ by form (wash and line against a fill), not by hue.

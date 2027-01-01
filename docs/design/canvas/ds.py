"""The PMDF style guide's recipes: the ONE source for look D on the canvases.

Every canvas generator builds from these functions instead of typing values (docs/design/canvas/ds.py). The Style guide page on the
brand kit is rendered from this file, so a drawing and the guide cannot disagree. If a part is not here,
it is not defined: ask Zach, then add it here and to the guide (status Open until he rules).

Sources: claude/PALETTE.md (rev 9), docs/design/TYPOGRAPHY.md (D33), docs/design/BRAND.md "The app look" (D30-D32).
Status of each part: RULED (a ruling names it), DRAWN (in use on approved boards, never ruled on its own), OPEN.
"""

# ---------------------------------------------------------------- color ------------------------------------
INK, PAPER, PEN, PENP = '#10121F', '#F4F3EE', '#2DD4BF', '#0F766E'          # PALETTE: Ink, Paper, Pen, Pen on Paper
CHOSEN_FILL = '#D5F5F0'                                                     # BRAND: the chosen choice's pale Pen fill
MODES = {   # PALETTE "Neutrals" (ruling 12): both modes keep a light page
  'light': dict(band='#FFFFFF', band_text=INK, band_quiet='#4B4D5C', band_line='#D5D2C9', band_card=PAPER, band_raised='#E3E1DA',
                ground='#EDECE6', card='#FFFFFF', raised='#E3E1DA', line='#D5D2C9', quiet='#4B4D5C', pen_text=PENP),
  'dark':  dict(band=INK, band_text=PAPER, band_quiet='#A5AAC0', band_line='#32374E', band_card='#1A1D2E', band_raised='#272B40',
                ground='#E8EAEF', card='#FFFFFF', raised='#DDE1E8', line='#CDD2DB', quiet='#4B4D5C', pen_text=PEN),
}
# The one look (Zach, 15 Dec, P0-116): Ink bands and the cool page. Parts read the page's values from PAGE; MODES['light']
# (white bands, the warm page) is kept only as the record BRAND.md describes. 20 Dec: 27 reads of the warm line, raised and
# ground moved here (BRAND_TOKENS.md, section 9; before and after shown to Zach).
PAGE = MODES['dark']
FAINT = '#A5AAC0'           # TYPOGRAPHY: placeholders and disabled text only, never information
FLOAT, FLOAT_LINE = '#E8EAEF', '#CDD2DB'   # RULED (Zach, 18 Dec): sheets and dialogs are the cool page gray, not Paper. Revises 1 Dec
# (Paper in both modes), which was set while light mode's page was warm; light mode went on 15 Dec (P0-116), so warm Paper
# under a cool page was a holdover. Paper stays for text on Ink, the logo and marketing.
TEAMS = [('Red', '#C8102E', '#FFFFFF', '#F1C1C9'), ('Orange', '#F56A0B', INK, '#FCD8C0'), ('Yellow', '#FFD21F', INK, '#FFF3C5'),
         ('Lime', '#84CC16', INK, '#DFF2C2'), ('Green', '#167F2F', '#FFFFFF', '#C2DEC9'), ('Blue', '#2A62F0', '#FFFFFF', '#C8D6FB'),
         ('Purple', '#8B3DFF', '#FFFFFF', '#E1CDFF'), ('Pink', '#F0509B', INK, '#FBD2E5')]   # name, fill, text on it, tint (26% over white)
# RULED (Zach, 14 Dec, option B of d-CrewColors): a crew's colors are its own. The team colors stay bright for cup
# boards, where two teams sit side by side; four of them (Orange, Yellow, Lime, Pink) are too light for a white icon,
# so crews take the same eight hues deep enough that every crew icon is white (3:1 or better; Yellow becomes Ochre).
CREW_COLORS = [('Red', '#C8102E'), ('Orange', '#C2410C'), ('Ochre', '#A16207'), ('Lime', '#4D7C0F'),
               ('Green', '#167F2F'), ('Blue', '#2A62F0'), ('Purple', '#8B3DFF'), ('Pink', '#C2185B')]
# RULED (Zach, 14 Dec): a new crew starts in the brand, the PMDF icon (the P and its blank) on a deep teal that holds
# white (Pen on Paper, 5.5:1), until someone picks its color and icon.
CREW_DEFAULT = ('#0F766E', 'pmdf')
LIVE = {'light': ('#D42B2E', '#FFFFFF'), 'band': ('#FF5247', INK)}          # PALETTE "Signals": fill, text; always dot + word
WON = dict(fill='#E3B341', text=INK, text_light='#7A5A0C', text_band='#F6DC8B')
STATUS = {  # PALETTE "Status": never a fill. text, wash, line (light page) / (inside an Ink band)
  'waiting': dict(text='#92400E', wash='#FBF1E6', line='#D97706', band_text='#FDBA74', band_wash='#353036', band_line='#FDBA74'),
  'danger':  dict(text='#B91C1C', wash='#FCEEEE', line='#DC2626', band_text='#F87171', band_wash='#352736', band_line='#F87171'),
}

# ---------------------------------------------------------------- type (TYPOGRAPHY.md) ---------------------
# The text face (Zach, 11 Dec): Archivo at normal width, 400 and 700, for everything that isn't a score or a label.
# It replaced the system fonts, which were the app's old setting and never chosen. The name SYS is kept so callers don't change.
SYS = "font-family: 'Archivo', system-ui, sans-serif; font-stretch: 100%"
ARCH = "font-family: 'Archivo', system-ui, sans-serif; font-stretch: 62%; font-weight: 800"
HAND = "font-family: 'Caveat Brush', cursive; font-weight: 400"
FONT_LINK = '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Caveat+Brush&display=swap" rel="stylesheet">'
# section (Zach, 17 Dec): a section label above a group, and the team letters over a cup's result columns, at 17;
# label stays 12 for badges, captions in tiles and a game's points.
# step (17 Dec): the setup-step band's title, condensed 30 caps ("How is it scored?"), as the header audit ruled it.
A_ROLES = {'display': (34, 1.0, '.01em', True), 'day': (18, 1.1, '.04em', True), 'step': (30, 1.0, '0', True), 'section': (17, 1.2, '.08em', True), 'label': (12, 1.2, '.08em', True),
           'time': (15, 1.2, '0', False), 'score': (20, 1.0, '0', False), 'scoreLg': (48, 1.0, '0', False)}
# title is the band's title (Zach, 17 Dec: 22 was too big on almost every header; 19). headline keeps 22 for a
# screen's own headline in the page ("You won game 4"), which is not a band title.
S_ROLES = {'title': (19, 700, 1.2), 'headline': (22, 700, 1.2), 'sheetTitle': (18, 700, 1.25), 'rowTitle': (16, 700, 1.3), 'button': (16, 700, 1.2),
           'body': (15, 400, 1.45), 'bodyStrong': (15, 700, 1.45), 'sub': (13, 400, 1.35), 'chip': (13, 700, 1.2),
           'meta': (12, 400, 1.3), 'input': (16, 400, 1.3),
           # subtitle (Zach, 11-14 Dec): the page name under a crew name in a crew page's header (Members, Settings). The one
           # weight-500 role, by his call on the look; its color is set by crew_header (Ink mixed with the band's color).
           'subtitle': (15, 500, 1.2)}
def t(role, color=INK):
    """CSS for a type role. The only way to set text."""
    if role in A_ROLES:
        z, lh, tr, caps = A_ROLES[role]
        return f"{ARCH}; font-size: {z}px; line-height: {lh}; letter-spacing: {tr}; color: {color}" + ('; text-transform: uppercase' if caps else '')
    z, w, lh = S_ROLES[role]
    return f"{SYS}; font-size: {z}px; font-weight: {w}; line-height: {lh}; color: {color}"

# ---------------------------------------------------------------- icons ------------------------------------
def lu(paths, size=20, sw=2):
    return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{paths}</svg>'
# RULED (Zach, 11 Dec): every utility icon is the app's own lucide icon (lucide-react 1.96.0), read from
# docs/design/icons/lucide. Never a hand-drawn stand-in: the keys below were approximations until 11 Dec.
import os, re as _re
ICONS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'icons', 'lucide') + '/'
def icon(name):
    """The inner markup of a lucide icon, for lu() or any 24-unit svg with stroke currentColor."""
    src = open(ICONS_DIR + name + '.svg').read()
    return ''.join(x.strip() for x in _re.search(r'<svg[^>]*>(.*)</svg>', src, _re.S).group(1).splitlines() if x.strip())
_I_NAMES = {'check': 'check', 'back': 'chevron-left', 'dir': 'navigation', 'house': 'house', 'trash': 'trash-2', 'home': 'house',
            'crews': 'users', 'events': 'calendar', 'you': 'user', 'pencil': 'pencil', 'food': 'utensils', 'delete': 'delete'}
I = {k: icon(v) for k, v in _I_NAMES.items()}

# ---------------------------------------------------------------- actions (BRAND: actions and choices look different) --
_BTN = "box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; text-decoration: none; cursor: pointer; border-radius: 999px"
def btn(label, kind='settle', size='small', mode='dark', on_band=False, locked=False):
    """RULED. kind: settle (solid Pen, Ink text: the one action that settles something) | outline (every other action)
    | danger (outlined, red text: anything that deletes) | add (dashed: adds a row) | pen (outlined in Pen on Paper: a settling
    action where it mustn't compete with the keypad's Next, as Finish game on finish_card; Zach, 29 Dec). size: small (34px, chip role, in cards)
    or full (52px, button role, the page's main action). locked (Zach, 29 Dec): the same look with a lock in front, where scores
    are what stops it, with settings_locked by it."""
    if locked:
        label = f'{lu(icon("lock"), 16)}{label}'
    m = MODES[mode]
    h, role = (34, 'chip') if size == 'small' else (52, 'button')
    pad = '0 12px' if size == 'small' else '0 24px'
    if kind == 'settle':
        look, col = f'border: 0; background: {PEN}', INK
    elif kind == 'outline':
        look, col = (f'border: 1.5px solid {m["band_line"]}; background: transparent', m['band_text']) if on_band else (f'border: 1.5px solid {m["line"]}; background: {m["card"]}', INK)
    elif kind == 'danger':
        look, col = f'border: 1.5px solid {STATUS["danger"]["line"]}; background: {m["card"]}', STATUS['danger']['text']
    elif kind == 'pen':
        look, col = f'border: 1.5px solid {PENP}; background: {m["card"]}', PENP
    else:  # add
        look, col = f'border: 1.5px dashed {FAINT}; background: transparent', INK
    radius = '' if kind != 'add' or size == 'small' else '; border-radius: 12px'
    return f'<span style="{_BTN}; height: {h}px; padding: {pad}; {look}; {t(role, col)}{radius}">{label}</span>'

def link(label, mode='dark', on_band=False):
    """RULED (PALETTE rule 5): a text action. Pen on Paper on a light surface, Pen inside an Ink band."""
    m = MODES[mode]
    col = (PEN if mode == 'dark' else PENP) if on_band else PENP
    return f'<span style="{t("bodyStrong", col)}">{label}</span>'

def plus(size=54):
    """RULED (BRAND): the + is solid Pen with an Ink plus, the app's main action on every screen."""
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; background: {PEN}; color: {INK}; display: inline-flex; align-items: center; justify-content: center; font-size: {int(size * .52)}px; font-weight: 400; line-height: 1">+</span>'

def round_icon(icon, mode='dark'):
    """DRAWN (the trip header dock, D29 (9)): a round icon button inside a band, on the band's raised value."""
    m = MODES[mode]
    return f'<span style="width: 34px; height: 34px; border-radius: 17px; background: {m["band_raised"]}; color: {m["band_text"]}; display: inline-flex; align-items: center; justify-content: center">{lu(I[icon], 17)}</span>'

# ---------------------------------------------------------------- choices ----------------------------------
def choice(label, on=False):
    """RULED (BRAND): a chip. Outlined when not chosen; chosen = pale Pen fill, Pen-on-Paper outline and a check, never solid."""
    look = f'border: 1.5px solid {PENP}; background: {CHOSEN_FILL}' if on else f'border: 1.5px solid {PAGE["line"]}; background: #FFFFFF'
    ck = f'<span style="display: inline-flex">{lu(I["check"], 13, 3)}</span>' if on else ''
    return f'<span style="{_BTN}; height: 32px; padding: 0 12px; gap: 4px; {look}; {t("chip")}">{ck}{label}</span>'

def choice_row(title, sub, on=False, lead=''):
    """DRAWN (Which crew?, D32): a radio row in a sheet. Chosen takes the choice look."""
    look = f'background: {CHOSEN_FILL}; border: 1.5px solid {PENP}' if on else f'background: #FFFFFF; border: 1.5px solid {PAGE["line"]}'
    ck = f'<span style="color: {PENP}">{lu(I["check"], 18, 3)}</span>' if on else ''
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 54px; padding: 0 12px 0 10px; box-sizing: border-box; border-radius: 12px; {look}">{lead}'
            f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{title}</span><span style="{t("sub", MODES["light"]["quiet"])}">{sub}</span></span>{ck}</div>')

import os, re as _re
# ---------------------------------------------------------------- marks (RULED, Zach 11 Dec) ---------------
# A crew's mark is a FILLED Tabler icon; a person's is a LINE one. Different on purpose, so a crew and a face are
# never mistaken for each other. Files: docs/design/marks (see its README). Emoji are retired as crew marks.
MARKS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'marks') + '/'
CREW_MARKS = [('Play', ['cards', 'spade', 'heart', 'diamond', 'dice-5', 'golf', 'flag-2', 'ball-bowling', 'chess-knight', 'puzzle', 'bike', 'barbell']),
              ('Winning', ['trophy', 'crown', 'star', 'bolt', 'flame', 'sparkles']),
              ('Together', ['home', 'beer', 'glass-full', 'mug', 'pizza', 'bowl', 'campfire', 'confetti', 'microphone', 'caravan', 'car', 'paw']),
              ('Outdoors', ['mountain', 'sun', 'moon', 'leaf', 'flower', 'clover', 'cactus', 'butterfly', 'umbrella', 'christmas-tree', 'compass', 'map-pin'])]
# Drawing transition only: older boards still pass the emoji they were drawn with. Each maps to its mark.
_EMOJI_MARK = {'🏠': 'home', '🃏': 'spade', '⛳': 'golf', '🏈': 'trophy', '🍂': 'leaf', '🎲': 'dice-5', '🍺': 'beer', '🏆': 'trophy',
               '🎯': 'flag-2', '🎳': 'ball-bowling', '♠️': 'spade', '🏖️': 'sun', '🏔️': 'mountain', '🎉': 'confetti', '🍕': 'pizza'}
def has_mark(name, style):
    return os.path.exists(f'{MARKS_DIR}{style}/{name}.svg')

def mark_svg(name, style='crew', size=20):
    """The svg for a mark: style 'crew' is filled (currentColor fill), 'person' is line (2px currentColor stroke).
    'pmdf' is the brand icon (the favicon's P and its blank, logo/svg/option-favicon-p.svg), a new crew's default.
    RULED (Zach, 15 Dec): an icon that is no longer in the set never breaks a face. A crew falls back to the default
    (the brand mark); a person falls back to their initial (avatar() checks has_mark first)."""
    if style == 'crew' and name != 'pmdf' and not has_mark(name, 'crew'):
        name = 'pmdf'
    if name == 'pmdf':
        return (f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="90 95 820 820"><g transform="translate(75.8 684.4) scale(0.5917)">'
                '<path fill="currentColor" d="M45 0V-688H283Q350 -688 390 -660Q429 -632 446 -582Q464 -532 464 -465Q464 -396 444 -343Q425 -290 386 -260Q346 -230 283 -230H198V0ZM198 -357H251Q284 -357 297 -386Q310 -414 310 -459Q310 -493 304 -516Q299 -538 286 -549Q272 -560 248 -560H198Z"/>'
                '<path fill="none" stroke="currentColor" stroke-width="85" stroke-linecap="round" d="M757 54C816 37 944 63 1088 50S1344 37 1387 54"/></g></svg>')
    src = open(f'{MARKS_DIR}{style}/{name}.svg').read()
    inner = _re.search(r'<svg[^>]*>(.*)</svg>', src, _re.S).group(1)
    inner = _re.sub(r'<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*/>', '', inner).strip()
    if style == 'crew':
        return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="currentColor">{inner}</svg>'
    return (f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
            f'stroke-linecap="round" stroke-linejoin="round">{inner}</svg>')

def dot(color, mark, size=30, chosen=False):
    """RULED (D32; mark ruled 11 Dec): a crew or team is a solid color. As a dot: the color with its crew mark (a
    filled icon, CREW_MARKS) in the color's own text color, about 55% of the dot. No ring, in a band or anywhere: every
    crew color clears 3:1 against Ink on its own (D42, 20 Dec; the ring was the retired dark float's line #474D69,
    never checked as a ring). chosen=True is the chosen swatch in a color or icon picker: the page's gap, then a 2px
    Pen on Paper ring, because a chosen thing is the person's and chosen is drawn in Pen (D42)."""
    mark = _EMOJI_MARK.get(mark, mark)
    crew_hexes = {c[1].lower() for c in CREW_COLORS} | {CREW_DEFAULT[0].lower()}
    fg = '#FFFFFF' if color.lower() in crew_hexes else next((c[2] for c in TEAMS if c[1].lower() == color.lower()), INK)
    rs = f'box-shadow: 0 0 0 2px {PAGE["ground"]}, 0 0 0 4px {PENP}; ' if chosen else ''
    return (f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {color}; color: {fg}; {rs}'
            f'display: inline-flex; align-items: center; justify-content: center">{mark_svg(mark, "crew", round(size * .55)) if mark else ""}</span>')

def no_crew_dot(size=30, color=FAINT, plus=True):
    """RULED (D32, 1 Dec): no crew is a dashed circle; tap it to pick one. plus=False where it opens nothing: Who's playing's
    band, and beside No crew in What are you playing? (Zach, 30 Dec)."""
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; box-sizing: border-box; border: 2px dashed {color}; color: {color}; display: inline-flex; align-items: center; justify-content: center; font-size: {int(size * .55)}px; line-height: 1">{"+" if plus else ""}</span>'

# ---------------------------------------------------------------- signals and status -----------------------
def live(on_band=False):
    """RULED (PALETTE "Signals"): Live is red with its dot and the word, a filled pill."""
    bg, fg = LIVE['band'] if on_band else LIVE['light']
    return f'<span style="display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 11px; background: {bg}; {t("label", fg)}"><span style="width: 6px; height: 6px; border-radius: 50%; background: {fg}"></span>Live</span>'

def won(label='Won'):
    """RULED: gold only ever means won. A fill with Ink text."""
    return f'<span style="display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 11px; background: {WON["fill"]}; {t("label", INK)}">{label}</span>'

def status(label, kind='waiting', dashed=False, on_band=False):
    """RULED (PALETTE "Status"): never a fill. Text, a faint wash and an outline; dashed when it waits on you."""
    s = STATUS[kind]
    tx, wa, ln = (s['band_text'], s['band_wash'], s['band_line']) if on_band else (s['text'], s['wash'], s['line'])
    return f'<span style="display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 12px; background: {wa}; border: 1.5px {"dashed" if dashed else "solid"} {ln}; {t("chip", tx)}">{label}</span>'

# ---------------------------------------------------------------- tiles --------------------------------------
def tile(inner, tint=None, size=44):
    """RULED (PALETTE "Tints", BRAND stage rule): an Ink glyph or icon on a tint; grey (Raised) until earned."""
    bg = tint or MODES['dark']['raised']
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: {size // 4}px; background: {bg}; color: {INK}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0">{inner}</span>'

def score_tile(value, fill, text, size=40):
    """RULED (16 Nov, scores in tiles): a score on its team's fill, in the score role; gold for the winner."""
    return f'<span style="width: {size}px; height: {int(size * .9)}px; border-radius: 8px; background: {fill}; display: inline-flex; align-items: center; justify-content: center; {t("score", text)}">{value}</span>'

# ---------------------------------------------------------------- bands and navigation ----------------------
BLANK_LINE = lambda color: f'<svg aria-hidden="true" width="58" height="7" viewBox="0 0 58 7" style="position: absolute; left: 50%; bottom: 3px; transform: translateX(-50%)"><path d="M2 4.5C11 2.6 21 5.2 30 3.6S48 2.4 56 3.2" fill="none" stroke="{color}" stroke-width="3" stroke-linecap="round"/></svg>'
def folder_tabs(labels, chosen=0, mode='dark'):
    """RULED (BRAND, D30): the chosen tab takes the page color and rises into the band with curved feet; the logo's
    blank line marks it (Pen on Paper on the light page). Other tabs are quiet text. Chosen by color, not weight.
    The chosen tab casts a small shadow up and to the sides, like a file folder's tab standing off the sheet behind it
    (Zach, 11 Dec: paper and pens). It is today's card shadow (--shadow-card, light or dark), turned to fall upward,
    and clipped at the tab's foot so nothing falls on the page; on the dark band it barely shows, by design.
    The page's whole top edge casts the same shadow up onto the band (Zach, 11 Dec), so tab and page read as one sheet
    of paper: an inset shadow along the foot of the tab row, which the chosen tab covers where it joins the page."""
    m = MODES[mode]; F = 'position: absolute; bottom: 0; width: 13px; height: 13px; pointer-events: none'
    shadow = ('0 -1px 3px rgba(0,0,0,.3), 0 -1px 2px rgba(0,0,0,.2)' if mode == 'dark'
              else '0 -1px 3px rgba(0,0,0,.08), 0 -1px 2px rgba(0,0,0,.06)')
    # the curved feet carry the shadow round their curve too (Zach, 11 Dec), so it runs unbroken from the page's edge
    # up the tab: a soft band of shadow on the band's side of the curve
    foot = 'rgba(0,0,0,.18)' if mode == 'dark' else 'rgba(0,0,0,.08)'
    out = ''
    for i, l in enumerate(labels):
        if i == chosen:
            out += (f'<span style="position: relative; min-height: 44px; display: flex; align-items: center; justify-content: center; {t("chip", INK)}; background: {m["ground"]}; border-radius: 12px 12px 0 0; '
                    f'box-shadow: {shadow}; clip-path: inset(-8px -13px 0 -13px)">'
                    f'<span aria-hidden="true" style="{F}; left: -12px; background: radial-gradient(circle at 0 0, transparent 8px, {foot} 11.5px, {m["ground"]} 12px)"></span>{l}{BLANK_LINE(PENP)}'
                    f'<span aria-hidden="true" style="{F}; right: -12px; background: radial-gradient(circle at 100% 0, transparent 8px, {foot} 11.5px, {m["ground"]} 12px)"></span></span>')
        else:
            out += f'<span style="min-height: 44px; display: flex; align-items: center; justify-content: center; {t("chip", m["band_quiet"])}">{l}</span>'
    edge = 'inset 0 -6px 6px -4px rgba(0,0,0,.3)' if mode == 'dark' else 'inset 0 -6px 6px -4px rgba(0,0,0,.12)'
    return f'<div style="display: grid; grid-template-columns: repeat({len(labels)}, minmax(0, 1fr)); gap: 4px; padding: 0 12px; box-shadow: {edge}">{out}</div>'

def waiting_pill(n):
    """RULED (Zach, 1 Jan): how many people wait for an admin's yes, on Pen: beside a crew on the Crews tab, and beside the
    people icon on its page. Nothing for none, for a member, or in an archived crew."""
    return (f'<span style="min-width: 22px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; '
            f'flex-shrink: 0; background: {PEN}; {t("chip", INK)}">{n}</span>' if n else '')

def crew_header(name, color, emoji, people, tabs=None, chosen=0, desktop=False, back=True, open_list=False, settings_href='p-CrewEdit.dc.html', mode='dark', page=None, right='', waiting=0):
    """RULED (Zach, 11 Dec): a crew page's header. A crew is its own community, so its header stands apart from the
    dark bars, in the crew's own color. Every value is a ruled one: the crew's color at 32% over white with a 55% edge
    (result_cells' team fill, for a crew: D32, a crew is a solid color like a team) and the 5px strip on top; the crew
    dot; the name in the title role, Ink. The crew's settings are the settings gear in the top right corner (game_bar's
    GEAR, Ink here). Under the name, the faces, which are the way to the people: avatars ringed in the tint, the first
    five and "+N" for the rest, with the people icon beside them; tapping them opens the crew's people to see and manage
    (Zach, 11 Dec; the crew list on the page itself is Stats). open_list draws the retired in-place list. tabs: folder_tabs at the foot of the header (the
    crew page's Current · Coming up · Stats · History, Zach 11 Dec), the chosen one rising into the page.
    page: a page inside the crew (Members, Settings: the Crews tab already says crew) keeps the header all the way through the flow (Zach, 11 Dec: "it
    should be more obvious which crew it's in"): the same header, crew name and dot at full size, with the page's
    name as a secondary heading where the faces sit, and that page's own action at the right (an outline button on
    the band, not a white one). RULED (Zach, 14 Dec, option A of d-PageHead): the page name is the `subtitle` role in
    Ink mixed 72% with the crew's color, tight under the title (no gap, title line height 1.1). No faces, gear or tabs. Crew settings is a page too (Zach, 11 Dec), so the crew's pages match; a
    game's settings stay a modal, since a game is reached from everywhere.
    RULED (Zach, 30 Dec): on a phone every page of a crew has the same row, 54px tall with 6px above it, so the arrow and
    the dot don't move from one to the next. The crew's page: the name on a 24px line, 2px, the faces (28px), and 8px
    above the tabs. A page inside: the two names centered on the dot, 6px below the row, and the page's name 2px to the
    right of the crew's, so the crew's stays the leftmost text. Desktop is P4-06's.
    waiting (RULED, Zach 1 Jan): how many people wait for an admin's yes, in waiting_pill, 6px after the people icon and inside
    the same link. On a phone under 360 wide, five faces overlap by 14 to make room for it.
    A game inside the crew keeps only the strip on its band (D32), since the game is the thing being looked at."""
    tint = f'color-mix(in srgb, {color} 32%, #FFFFFF)'
    edge = f'color-mix(in srgb, {color} 55%, transparent)'
    ring = f'box-shadow: 0 0 0 2px {tint}'
    faces = ''.join(f'<span style="display: inline-flex; border-radius: 50%; {ring}; {"margin-left: -6px" if i else ""}">{avatar(n[0], state=n[1]) if isinstance(n, tuple) else avatar(n)}</span>'
                    for i, n in enumerate(people[:5]))
    if len(people) > 5:
        faces += (f'<span style="margin-left: -6px; width: 28px; height: 28px; border-radius: 50%; {ring}; background: #FFFFFF; display: inline-flex; '
                  f'align-items: center; justify-content: center; {t("chip", INK)}; font-size: 11px">+{len(people) - 5}</span>')
    # the faces open the crew's people, to see and manage them (Zach, 11 Dec), with the people icon beside them to say so
    faces = (f'<a href="p-Members.dc.html" aria-label="{len(people)} people{f", {waiting} waiting for your OK" if waiting else ""}, manage" style="display: inline-flex; align-items: center; '
             f'align-self: flex-start; min-height: 44px; margin: -8px 0; text-decoration: none; color: {INK}">{faces}'
             f'<span style="margin-left: 8px; display: inline-flex">{lu(I["crews"], 20)}</span>{f"""<span style="margin-left: 6px; display: inline-flex">{waiting_pill(waiting)}</span>""" if waiting else ""}</a>')
    gear = (f'<a href="{settings_href}" aria-label="Crew settings" style="width: 36px; height: 40px; display: inline-flex; align-items: center; '
            f'justify-content: center; color: {INK}">{lu(GEAR, 20)}</a>')
    title = (f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px">'
             f'<span style="{t("title")}; line-height: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>{faces}</span>')
    box = f'border-top: 5px solid {color}; border-bottom: {"0" if tabs else "1px solid " + edge}; background: {tint}'
    if page:
        bk = f'<span style="width: 32px; height: 44px; display: inline-flex; align-items: center; color: {INK}">{lu(I["back"], 22, 2.4)}</span>' if back else ''
        inset = '' if desktop else '; margin-left: 2px'
        head = (f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0px"><span style="{t("title")}; line-height: {1.1 if desktop else 1.2}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
                f'<span style="{t("subtitle", f"color-mix(in srgb, {INK} 72%, {color})")}{inset}">{page}</span></span>')
        return (f'<div style="{box}; padding: {"14px 40px" if desktop else "6px 12px"}; {"" if desktop else "box-sizing: content-box; min-height: 54px; "}display: flex; align-items: center; gap: {16 if desktop else 10}px">'
                f'{bk}{dot(color, emoji, 48 if desktop else 40)}{head}{right}</div>')
    lst = ''
    if open_list:
        rows = ''.join(f'<div style="{"border-top: 1px solid " + PAGE["line"] + "; " if i else ""}padding: 8px 12px">{person(n)}</div>' for i, n in enumerate(people))
        drop = f'; position: absolute; z-index: 2; top: 100px; left: 108px; width: 320px; box-shadow: 0 0 0 1px {PAGE["line"]}' if desktop else ''
        lst = f'<div style="border-radius: 14px; background: #FFFFFF; overflow: hidden{drop}">{lst}{rows}</div>'
    # the chosen tab takes the page's own ground (mode); the others are Quiet, as on any light band, since the tint is light
    ft = folder_tabs(tabs, chosen, mode).replace(MODES[mode]['band_quiet'], MODES['light']['quiet']) if tabs else ''
    # on desktop the tabs keep a phone's tab width (about 200px each) rather than stretching across the page
    # The page edge's shadow runs the band's full width either way (Zach, 17 Dec): on desktop the cap moves from the
    # wrapper onto the tabs themselves, so the tabs stay narrow and the shadow doesn't stop where they do.
    if tabs and desktop:
        edge = 'inset 0 -6px 6px -4px rgba(0,0,0,.3)' if mode == 'dark' else 'inset 0 -6px 6px -4px rgba(0,0,0,.12)'
        ft = ft.replace(f'; box-shadow: {edge}">', f'; max-width: {200 * len(tabs)}px">', 1)
        tb = f'<div style="margin: 0 -40px; box-shadow: {edge}">{ft}</div>'
    else:
        tb = (f'<div style="margin: 0 -12px">{ft}</div>') if tabs else ''
    if desktop:
        # Zach, 11 Dec (d-Crew): room to breathe, and the faces in one row with the dot, the name and the gear, at the right
        dfaces = faces.replace('align-self: flex-start; min-height: 44px; margin: -8px 0;', 'flex-shrink: 0; min-height: 44px;', 1)
        dtitle = (f'<span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 24px">'
                  f'<span style="flex: 1; min-width: 0; {t("title")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>{dfaces}</span>')
        return (f'<div style="position: relative; {box}; padding: 22px 40px {0 if tabs else 22}px; display: flex; flex-direction: column; gap: 18px">'
                f'<div style="display: flex; align-items: center; gap: 16px">{dot(color, emoji, 48)}{dtitle}{gear}</div>{lst}{tb}</div>')
    bk = f'<span style="width: 32px; height: 44px; display: inline-flex; align-items: center; color: {INK}">{lu(I["back"], 22, 2.4)}</span>' if back else ''
    return (f'<div style="{box}; padding: 6px 12px {0 if tabs else 12}px; display: flex; flex-direction: column; gap: 8px">'
            f'<div style="height: 54px; display: flex; align-items: center; gap: 10px">{bk}{dot(color, emoji, 40)}{title}{gear}</div>{lst}{tb}</div>')
def header_band(mode='dark', title='BBMI 2027', strip=None, right='', back=True, tabs=None, extra=''):
    """RULED (BRAND "The app look", D32): the top band. White (light mode) or Ink (dark mode); the crew's color as a
    5px strip along its top edge when inside a crew; the screen title (title role, as typed)."""
    m = MODES[mode]
    border = f'border-top: 5px solid {strip}; ' if strip else ''
    bb = f'border-bottom: 1px solid {m["band_line"]}; ' if mode == 'light' and not tabs else ''
    bk = f'<span style="width: 40px; height: 44px; display: flex; align-items: center; justify-content: center; color: {m["band_text"]}">{lu(I["back"], 22, 2.4)}</span>' if back else '<span style="width: 8px"></span>'
    tb = folder_tabs(tabs, 0, mode) if tabs else ''
    return (f'<div style="{border}{bb}background: {m["band"]}; padding: 6px 8px {0 if tabs else 8}px; display: flex; flex-direction: column; gap: 6px">'
            f'<div style="height: 48px; display: flex; align-items: center; gap: 4px">{bk}<span style="flex: 1; min-width: 0; {t("title", m["band_text"])}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{right}</div>{extra}'
            + (f'<div style="margin: 0 -8px">{tb}</div>' if tb else '') + '</div>')

def logo_blank(words, size=38):
    """RULED (p2-Start, p2-FirstOpen; Zach 28 Dec: its own part, which takes the words): the blank in "Put me down for ____",
    filled in by the logo's own hand, Caveat Brush. 38 in + Start's band; on First open 50, and 68 on a wide screen."""
    return (f'<span style="position: relative; display: inline-flex; align-items: flex-end; min-width: {round(size * 3.95)}px; height: {round(size * 1.21)}px; padding: 0 {round(size * .16)}px {round(size * .21)}px 0; box-sizing: border-box">'
            f'<span style="font-family: \'Caveat Brush\', cursive; font-size: {size}px; line-height: 1; color: {PEN}; white-space: nowrap">{words}</span>'
            f'<svg aria-hidden="true" viewBox="0 0 100 8" preserveAspectRatio="none" style="position: absolute; left: 0; bottom: 0; width: 100%; height: {round(size * .21)}px">'
            f'<path d="M2 5.2 C 18 3.4, 30 6.4, 48 4.6 S 80 3.2, 98 4.8" fill="none" stroke="{PEN}" stroke-width="{3.2 if size < 50 else 4}" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></span>')

def start_header(crew, color, mark, strip=None, answer='a game'):
    """RULED (p2-Start, Zach 26 Dec; no X and the chip on the left, 27 Dec): + Start's band. The crew chip (tap: Which crew?),
    and the logo's line with its blank filled in, in Caveat Brush, the logo's own hand. crew '': No crew, a dashed circle.
    Someone in no crew has no chip. Cancel, in start_layer's buttons, is the way out."""
    m = MODES['dark']
    lead = dot(color, mark, 30) if crew else no_crew_dot(plus=False)
    chip = (f'<span style="display: inline-flex; align-items: center; gap: 8px; height: 44px; max-width: 250px; padding: 0 12px 0 5px; box-sizing: border-box; border-radius: 22px; '
            f'border: 1.5px solid {m["band_line"]}">{lead}<span style="{t("chip", PAPER)}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{crew or "No crew"}</span>'
            f'<span style="color: {m["band_quiet"]}; display: inline-flex">{lu(icon("chevron-down"), 14, 2.6)}</span></span>')
    top = f'border-top: 5px solid {strip}; ' if strip else ''
    return (f'<div style="{top}background: {m["band"]}; padding: 0 16px 16px">'
            f'<div style="height: 56px; display: flex; align-items: center; justify-content: flex-start">{chip}</div>'
            f'<div style="padding-top: 4px; {t("display", PAPER)}; white-space: nowrap">Put me down for</div>'
            f'{logo_blank(answer)}</div>')

def who_header(name='', sheet_name='Score sheet', strip=None, right='', glyph_name='any-game', tint='#C8D6FB', sees=''):
    """RULED (p-BlankWho, Zach 19 Dec; tile 26 Dec): Who's playing's band. The game's big tile, and its name with a pencil:
    tapping it types over it in place. Until it has a name it shows the sheet's, over "Tap to name it". sees (p3-WhoSees,
    p3-WhoSeesNone, 29 Dec): who can see the game, on a line of its own that wraps. right: the crew's dot, or no_crew_dot(plus=False)."""
    m = MODES['dark']
    top = f'border-top: 5px solid {strip}; ' if strip else ''
    hint = '' if name else f'<span style="{t("sub", m["band_quiet"])}">Tap to name it</span>'
    return (f'<div style="{top}background: {m["band"]}; padding: 6px 8px 18px; display: flex; flex-direction: column; gap: 10px">'
            f'<div style="height: 44px; display: flex; align-items: center; gap: 6px"><span style="width: 40px; display: inline-flex; justify-content: center; color: {PAPER}">{lu(I["back"], 22, 2.4)}</span>'
            f'<span style="flex: 1; {t("rowTitle", m["band_quiet"])}">Who’s playing</span>{right}</div>'
            f'<div style="display: flex; align-items: center; gap: 12px; padding: 0 8px">{tile(glyph(glyph_name, 33), tint, 56)}'
            f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="display: flex; align-items: center; gap: 8px; {t("step", PAPER)}">{name or sheet_name}{lu(I["pencil"], 16)}</span>{hint}</span></div>'
            + (f'<div style="padding: 0 8px; {t("sub", m["band_quiet"])}">{sees}</div>' if sees else '') + '</div>')

def golf_step_header(step, name='Golf', sub='Up to 4 players', pencil=False, strip=None, right=''):
    """RULED (p2-GolfHow, p2-GolfWho, p2-GolfOptions, Zach 27 Dec): the band of golf's steps in + Start. Who's playing's band, with the
    step it is on, and under the name what has been chosen so far ("Stroke play · Pine Ridge · 4 playing"). The pencil only
    on Who's playing."""
    m = MODES['dark']
    top = f'border-top: 5px solid {strip}; ' if strip else ''
    return (f'<div style="{top}background: {m["band"]}; padding: 6px 8px 18px; display: flex; flex-direction: column; gap: 10px">'
            f'<div style="height: 44px; display: flex; align-items: center; gap: 6px"><span style="width: 40px; display: inline-flex; justify-content: center; color: {PAPER}">{lu(I["back"], 22, 2.4)}</span>'
            f'<span style="flex: 1; {t("rowTitle", m["band_quiet"])}">{step}</span>{right}</div>'
            f'<div style="display: flex; align-items: center; gap: 12px; padding: 0 8px">{tile(glyph("stroke-play", 33), "#C2DEC9", 56)}'
            f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="display: flex; align-items: center; gap: 8px; {t("step", PAPER)}">{name}{lu(I["pencil"], 16) if pencil else ""}</span>'
            f'<span style="{t("sub", m["band_quiet"])}">{sub}</span></span></div></div>')

def start_layer(band, body, start='', wide=False):
    """RULED (p2-Start, p2-Who, d2-Start, d2-Who, Zach 27 Dec): + Start is a layer over the page it was opened on, never a page.
    A phone: the whole screen. wide: a dialog 480 wide in the middle of the dimmed page. Cancel along the bottom, to the left of
    Start on Who's playing; when it's too tall the middle scrolls and the buttons stay. A click
    outside does nothing; Cancel and Escape close it. Choosing a game always starts fresh. start: the Start button's label."""
    grow = lambda b: b.replace('display: inline-flex', 'display: flex; flex: 1')
    buttons = grow(btn('Cancel', 'outline', 'full', 'light')) + (grow(btn(start, 'settle', 'full')) if start else '')
    box = 'width: 480px; min-height: 400px; border-radius: 20px; box-shadow: 0 12px 40px rgba(16,18,31,.35)' if wide else 'width: 390px; height: 844px'
    return (f'<div role="dialog" style="{box}; overflow: hidden; background: {FLOAT}; display: flex; flex-direction: column">{band}'
            f'<div style="flex: 1; min-height: 0; padding: 18px 16px 8px; display: flex; flex-direction: column; gap: 8px">{body}</div>'
            f'<div style="flex-shrink: 0; display: flex; gap: 10px; padding: 12px 16px 20px">{buttons}</div></div>')

def result_card(title, sub):
    """RULED (p-GameDone, p2-Tied; names, never You: Zach 27 Dec): a finished game's top card. A Won tile with the trophy, who
    won ("Kate won", "Mom and Dad tied"), and the rounds, which score wins and when."""
    return tile_card(tile(lu(icon("trophy"), 26), WON["fill"], 48), title, sub)

def tile_card(mark, title, sub, action=''):
    """What result_card and done_card are both made of: a 48px tile, a headline and a quiet line. action: what can be done, at the bottom right."""
    foot = f'<div style="display: flex; justify-content: flex-end">{action}</div>' if action else ''
    return (f'<div style="display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}">'
            f'<div style="display: flex; align-items: center; gap: 12px">{mark}<span style="display: flex; flex-direction: column; gap: 2px"><span style="{t("headline")}">{title}</span>'
            f'<span style="{t("sub", MODES["light"]["quiet"])}">{sub}</span></span></div>{foot}</div>')

def done_card(ic, title, sub, action=''):
    """RULED (Zach, 1 Jan): something is done, and there is something to do or read next. It's the only thing on its sheet or page,
    never above fields somebody is still using (there it's email_field's added line). With nothing next it's the toast, and a page that is only a confirmation keeps its centered check. ic: a lucide name, in Pen on Paper on the pale Pen
    fill (gold is for winning only). action: one small outlined button's label. Read out when it appears.
      done_card('user-check', 'Dave is invited', 'Their invite is on its way.', 'Copy their link')"""
    return tile_card(tile(f'<span style="display: inline-flex; color: {PENP}">{lu(icon(ic), 26)}</span>', MINE_FILL, 48), title, sub, btn(action, 'outline', mode='light') if action else '')

def changes_card():
    """RULED (p-GameCorrect): above a finished sheet while its scores are open to change. Save scoring changes closes it."""
    s = STATUS['waiting']
    return (f'<div style="display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; border-radius: 12px; background: {s["wash"]}; box-shadow: inset 0 0 0 1px {s["line"]}">'
            f'<span style="{t("bodyStrong", s["text"])}">Scoring changes permitted</span><span style="{t("sub", s["text"])}">Tap a score to change it.</span></div>')

def correct_buttons(problem=''):
    """RULED (p-GameCorrect; Zach, 29 and 30 Dec): under a sheet while its scores are open to change, the keypad above them.
    Cancel puts the scores back to how the game finished, and Save scoring changes keeps them. When something is different
    Cancel asks first, in place of the keypad and of these:
      confirm_card('Undo the scoring changes?', 'The scores go back to how the game finished.', 'Undo changes', keep='Keep correcting')
    A correction with nothing to go back to has Save alone. problem: Cancel was tried and didn't happen."""
    says = f'<span style="{t("sub", STATUS["danger"]["text"])}; text-align: center">{problem}</span>' if problem else ''
    save = btn('Save scoring changes', 'settle', 'full', 'light').replace('style="', 'style="flex: 1; ', 1)
    return f'<div style="display: flex; flex-direction: column; gap: 8px">{says}<div style="display: flex; gap: 8px">{btn("Cancel", "outline", "full", "light")}{save}</div></div>'

def person_card(name, title, sub, action=''):
    """RULED (p-AskFinish, p-AskedFinish, p-AskFinishOrg; the words, Zach 27 Dec): above a live sheet, a line about someone and
    the one thing to do about it. It speaks to the reader, so it says "you".
      asking         the organizer's face, "No scores since Dec 4", "Gina is the organizer and can finish the game."
      who asked      the organizer's face, "You asked Gina to finish the game", "If nobody does, it finishes by itself on Dec 10."
      the organizer  the asker's face, "Lou wants you to finish the game", "If you don't, it finishes by itself on Dec 10.",
                     Finish game, or Finish round for golf, which asks first (Zach, 29 Dec)
      anyone else    the organizer's face, "Lou asked Gina to finish the game", "If nobody does, ..."; a crew admin also gets
                     that button
    "Someone" when who asked isn't known."""
    foot = f'<div style="display: flex; justify-content: flex-end; padding: 2px 12px 12px">{action}</div>' if action else '<div style="height: 4px"></div>'
    return (f'<div style="border-radius: 14px; background: #FFFFFF; overflow: hidden"><div style="display: flex; align-items: center; gap: 11px; padding: 10px 12px 6px">{avatar(name, size=44)}'
            f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{title}</span><span style="{t("sub", MODES["light"]["quiet"])}">{sub}</span></span></div>{foot}</div>')

def newer_score(title, sub, use, keep, place=''):
    """RULED (p2-Newer, p2-NewerMany, p2-NewerCleared, Zach 27 Dec): under the scores, for someone whose score reached the
    server late and lost to a newer one, never for a saved score that is changed later: "Kate changed Mom's score to 15", "Round 3. It was 12." Use 12 and Keep 15 (or Leave empty) weigh the same.
    Several show one at a time, oldest first, with place ("1 of 3")."""
    q = MODES['light']['quiet']
    choice = lambda w: (f'<span style="box-sizing: border-box; display: flex; flex: 1; align-items: center; justify-content: center; height: 44px; padding: 0 12px; border-radius: 999px; '
                        f'border: 1.5px solid {PAGE["line"]}; background: #FFFFFF; white-space: nowrap; {t("chip")}">{w}</span>')
    n = f'<span style="{t("meta", q)}; white-space: nowrap">{place}</span>' if place else ''
    return (f'<div role="status" style="display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}">'
            f'<div style="display: flex; align-items: flex-start; gap: 10px"><span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="{t("bodyStrong")}">{title}</span>'
            f'<span style="{t("sub", q)}">{sub}</span></span>{n}</div><div style="display: flex; gap: 8px">{choice(use)}{choice(keep)}</div></div>')

def wordmark(size=26):
    """RULED (p2-Home): PMDF and its blank, on the band. 26 at the top of a phone's tab, 30 in the side bar."""
    return (f'<span style="display: inline-flex; align-items: flex-start; font-family: \'Archivo\', system-ui, sans-serif; font-stretch: 62%; font-size: {size}px; font-weight: 800; line-height: 1; letter-spacing: .005em; color: {PAPER}">PMDF'
            f'<svg aria-hidden="true" width="24" height="11" viewBox="0 0 24 11" style="margin: {round(size * .7)}px 0 0 5px"><path d="M2.55 5.68 C4.3 5.17 8.2 5.93 12.5 5.55 S20.2 5.17 21.45 5.68" fill="none" stroke="{PEN}" stroke-width="2.55" stroke-linecap="round"/></svg></span>')

_GOOGLE = '''<path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.8h3.6c2.1-2 3.3-4.8 3.3-8.2z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.6l-3.6-2.8c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.300-1.900-6.200-4.500H2.200v2.800A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.800 14.200a6.600 6.600 0 0 1 0-4.300V7H2.200a11 11 0 0 0 0 9.900z"/><path fill="#EA4335" d="M12 5.400c1.600 0 3.100.600 4.200 1.600l3.200-3.200A11 11 0 0 0 2.200 7l3.600 2.800C6.700 7.200 9.100 5.400 12 5.400z"/>'''
def google_button():
    """RULED (p2-SignUp): an outline button with Google's own mark, whose colors are theirs and never change."""
    return btn(f'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">{_GOOGLE}</svg>Continue with Google', 'outline', 'full', mode='light').replace('display: inline-flex', 'display: flex; width: 100%', 1).replace('gap: 6px', 'gap: 10px', 1)

def action_pair(action='Save', cancel='Cancel', off=False):
    """RULED (Zach, 1 Jan): a small Cancel and a big main button, wherever the two sit along the bottom. Cancel is outlined, on the
    left, and as wide as its word; the main one fills the rest. A sheet that ignores a tap outside always has a Cancel, or Done once
    there is nothing to drop (Add to crew, after someone is added). Both 52px, 10px apart. off: nothing has changed yet, so the main one
    is faded. The small buttons inside a question card are not this."""
    main = btn(action, 'settle', 'full', mode='light').replace('display: inline-flex', 'display: flex; flex: 1', 1)
    return (f'<div style="display: flex; gap: 10px">{btn(cancel, "outline", "full", mode="light")}'
            f'<span style="flex: 1; display: flex{"; opacity: .45" if off else ""}">{main}</span></div>')

def text_button(label, quiet=False, danger=False):
    """RULED (p2-SignUp): an action that is only its words, centered under the main one. 44px high to the finger. danger (Zach, 30 Dec):
    Delete everything now, beside Restore, so the two are told apart. Remove from crew, under Save on a person's sheet (Zach, 1 Jan)."""
    return f'<div style="min-height: 44px; display: flex; align-items: center; justify-content: center; {t("chip", STATUS["danger"]["text"] if danger else MODES["light"]["quiet"] if quiet else PENP)}">{label}</div>'

def code_field(digits='', focus=True):
    """RULED (p2-SignUpCode): six boxes for the code in the email. One real field lies over them, so a paste and the phone's own
    suggestion fill all six. The box that is next wears the choice look."""
    def box(i):
        look = f'background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}' if focus and i == len(digits) else f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}'
        return f'<span style="flex: 1; height: 56px; border-radius: 12px; {look}; display: inline-flex; align-items: center; justify-content: center; {t("score")}">{digits[i:i + 1]}</span>'
    return f'<div style="display: flex; gap: 8px">{"".join(box(i) for i in range(6))}</div>'

def side_bar(chosen='Home', only=('Home', 'Crews', 'You')):
    """RULED (d-Home; Zach 27 Dec: only the tabs that work so far): a wide screen's tabs, 260px, beside every page. + New starts
    a game. From 1280px; narrower than that keeps the bottom bar."""
    m = MODES['dark']
    row = lambda n: (f'<span style="display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 12px; {t("body", PEN if n == chosen else PAPER)}">{lu(I[n.lower()], 19)}{n}</span>')
    return (f'<aside style="width: 260px; flex-shrink: 0; box-sizing: border-box; background: {m["band"]}; padding: 22px 14px 18px; display: flex; flex-direction: column; gap: 6px; box-shadow: inset -1px 0 0 {m["band_line"]}">'
            f'<span style="padding: 0 10px 14px">{wordmark(30)}</span><span style="min-height: 46px; border-radius: 23px; background: {PEN}; {t("bodyStrong", INK)}; display: flex; align-items: center; justify-content: center; margin-bottom: 10px">+ New</span>'
            f'{"".join(row(n) for n in only)}</aside>')

def review_badge():
    """RULED (today's InReviewBadge; Zach, 10 Dec and 30 Dec): a finished game that's open for corrections. It stands where the
    result would, in the Waiting status (text, wash, outline, never a fill): in a competition's row (in_review), and in every list of
    finished games (recent_row, finished_row, result_columns). In a list it has the day's place, and nobody is named as the winner."""
    st = STATUS['waiting']
    return f'<span style="padding: 3px 7px; border-radius: 6px; background: {st["wash"]}; border: 1px solid {st["line"]}; {t("label", st["text"])}; white-space: nowrap">In review</span>'

def recent_row(name, day, crew='', glyph_name='any-game', review=False):
    """RULED (p2-Home): a finished game under Recent on Home: its glyph, its name over its crew's (none without a crew), the day.
    A crew's History has it too, with who won, or a round's holes and players, where the crew is. review (Zach, 30 Dec): it's open
    for corrections, so review_badge has the day's place and nobody is named as the winner. A game that would have only its name
    has the day under it; a round keeps its holes and players."""
    q = MODES['light']['quiet']
    if review: crew = crew or day
    day = review_badge() if review else f'<span style="{t("sub", q)}">{day}</span>'
    under = f'<span style="{t("meta", q)}">{crew}</span>' if crew else ''
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 4px 10px; border-bottom: 1px solid {PAGE["line"]}"><span style="color: {q}; display: inline-flex">{glyph(glyph_name, 18)}</span>'
            f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("body")}">{name}</span>{under}</span>{day}</div>')

def finished_row(name, line, day, glyph_name='any-game', tint='#C8D6FB', last=False, review=False):
    """RULED (p2-YourGames, Zach 28 Dec): a finished game in Your games: its tile, its name over who won and its crew, the
    day. A month's rows share one white card with a line around it. review (Zach, 30 Dec): it's open for corrections, so
    review_badge has the day's place and line is its crew alone."""
    q = MODES['light']['quiet']
    day = review_badge() if review else f'<span style="{t("sub", q)}">{day}</span>'
    return (f'<div style="display: flex; align-items: center; gap: 11px; min-height: 64px; padding: 8px 11px; box-sizing: border-box; {"" if last else "border-bottom: 1px solid " + PAGE["line"]}">{tile(glyph(glyph_name, 20), tint, 38)}'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="{t("rowTitle")}">{name}</span><span style="{t("sub", q)}">{line}</span></span>'
            f'{day}</div>')

def signed_out_card():
    """RULED (Zach, 31 Dec; #1868): the session ended while they were in the middle of something. It is in the page, never over it:
    right above the button they pressed; in a sheet, inside it above Done; on a page with no button at the bottom, such as a
    game's Settings, at the bottom of the screen. No way to put it away: it goes when they sign in or leave the page."""
    s = STATUS['waiting']
    return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: {s["wash"]}; box-shadow: inset 0 0 0 1.5px {s["line"]}">'
            f'<span style="flex: 1; {t("bodyStrong", s["text"])}">You\u2019re signed out. Sign in again to save this.</span>{btn("Sign in", "settle", "full", "light").replace("height: 52px; padding: 0 24px", "height: 44px; flex-shrink: 0; padding: 0 18px")}</div>')

def offer_card(title, line, yes, no='Not now', more=''):
    """RULED (p-NoCrewMatch, p-NoCrewNew): under a finished game with no crew, what the app offers to do. A white card with a
    line around it, the Pen button twice as wide as Not now. more (p3-AddToExisting, 29 Dec): another way, in words under them."""
    grow = lambda b, n: b.replace('display: inline-flex', f'display: flex; flex: {n}', 1)
    return (f'<div style="display: flex; flex-direction: column; gap: 8px; padding: 14px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}">'
            f'<span style="{t("rowTitle")}">{title}</span><span style="{t("sub", MODES["light"]["quiet"])}">{line}</span>'
            f'<div style="display: flex; gap: 8px">{grow(btn(yes, "settle", "full"), 2)}{grow(btn(no, "outline", "full"), 1)}</div>'
            + (f'<div style="min-height: 36px; display: flex; align-items: center; justify-content: center; {t("chip", MODES["light"]["pen_text"])}">{more}</div>' if more else '') + '</div>')

def whos_who(rows):
    """RULED (p-AddToCrew): each typed name, and the crew person it is. Tap one to change it; '' is a Guest, which is only a word
    on screen for a name typed on this game (Zach, 29 Dec; D37, D46). Under its own heading, Players, with a line naming the crew."""
    q = MODES['light']['quiet']
    out = ''
    for i, (name, person) in enumerate(rows):
        who = (f'{avatar(person, size=26)}<span style="{t("rowTitle")}">{person}</span>' if person else f'<span style="{t("body", q)}">Guest</span>')
        out += (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 12px; {"border-top: 1px solid " + PAGE["ground"] if i else ""}">'
                f'<span style="width: 25%; min-width: 56px; {t("body")}">{name}</span><span style="color: {q}">\u2192</span>'
                f'<span style="flex: 1; display: flex; align-items: center; gap: 8px">{who}</span>{chevron("down")}</div>')
    return f'<div style="border-radius: 14px; background: #FFFFFF; overflow: hidden">{out}</div>'

def color_row(chosen=0):
    """RULED (p-CrewFromGame, p-NameCrew): a crew's color, the nine in one row, the default first. The chosen one has a ring
    of its own color."""
    colors = [CREW_DEFAULT[0]] + [c for _, c in CREW_COLORS]
    ring = lambda c: f'; box-shadow: 0 0 0 2px {PAGE["ground"]}, 0 0 0 4px {c}'
    return ('<div style="display: flex; justify-content: space-between">'
            + ''.join(f'<span style="width: 34px; height: 34px; border-radius: 50%; background: {c}{ring(c) if i == chosen else ""}"></span>' for i, c in enumerate(colors)) + '</div>')

def mark_picker(color, chosen='spade'):
    """RULED (p-CrewIcon): a crew's icon, in its color: the brand's own, then CREW_MARKS in its four groups."""
    ring = f'border-radius: 50%; box-shadow: 0 0 0 2px {PAGE["ground"]}, 0 0 0 4px {color}'
    row = lambda ns: ('<div style="display: grid; grid-template-columns: repeat(6, 1fr); justify-items: center; gap: 12px 0">'
                      + ''.join(f'<span style="display: inline-flex; {ring if n == chosen else ""}">{dot(color, n, 40)}</span>' for n in ns) + '</div>')
    return ('<div style="display: flex; flex-direction: column; gap: 12px">'
            + ''.join(f'<div style="display: flex; flex-direction: column; gap: 6px">{section_label(g, "light")}{row(ns)}</div>' for g, ns in CREW_MARKS) + '</div>')

def crew_row(name, color, mark, line, waiting=0):
    """RULED (p3-Crews, Zach 29 Dec): one of your crews on the Crews tab: its dot at 44, its name over who's in it and when it last
    played ("Mom, Dad, Kate \u00b7 played today", "28 people \u00b7 played Oct 18"; nothing about playing until it has). waiting:
    how many people wait for an admin's yes (P3-04), on Pen before the chevron; nothing for a member, or for none."""
    n = waiting_pill(waiting)
    return (f'<div style="display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: 14px; border: 1.5px solid #FFFFFF; background: #FFFFFF">{dot(color, mark, 44)}'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="{t("rowTitle")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
            f'<span style="margin-top: 2px; {t("sub", MODES["light"]["quiet"])}">{line}</span></span>{n}{chevron()}</div>')

def quiet_card(title='All quiet', line='Nobody\u2019s keeping score right now.'):
    """RULED (p3-CrewEmpty, Zach 29 Dec): nothing is on in a crew. A dashed card, the dice at rest a little askew."""
    q = MODES['light']['quiet']
    return (f'<div style="display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: 14px; border: 1.5px dashed {PAGE["line"]}">'
            f'<span style="width: 44px; height: 44px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: {MODES["dark"]["raised"]}; color: {q}; transform: rotate(-12deg)">{glyph("any-game", 22)}</span>'
            f'<span style="display: flex; flex-direction: column"><span style="{t("rowTitle")}">{title}</span><span style="margin-top: 2px; {t("sub", q)}">{line}</span></span></div>')

def people_table(heads, rows):
    """RULED (p3-CrewStats, Zach 29 Dec): a crew's people and their counts, in columns of 64. The last column is what they're
    ordered by, in bodyStrong. Games is Played and Wins; Golf is Rounds, and nobody wins one."""
    grid = f'display: grid; grid-template-columns: minmax(0, 1fr) {"64px " * len(heads)}; align-items: center; padding: 0 12px'
    top = ''.join(f'<span style="text-align: center; {t("label", MODES["light"]["quiet"])}">{h}</span>' for h in heads)
    out = ''.join(f'<div style="{grid}; min-height: 48px; {"border-top: 1px solid " + PAGE["ground"] if i else ""}">{person(n)}'
                  + ''.join(f'<span style="text-align: center; {t("bodyStrong" if j == len(v) - 1 else "body")}">{x}</span>' for j, x in enumerate(v)) + '</div>' for i, (n, v) in enumerate(rows))
    return f'<div style="border-radius: 14px; background: #FFFFFF; overflow: hidden"><div style="{grid}; min-height: 32px"><span></span>{top}</div>{out}</div>'

def result_columns(people, rows):
    """RULED (p3-CrewHistory, Zach 29 Dec): a small crew's finished games, a column of 58 for each person. rows: (game, day, [score or
    None, ...], who won, by place in the row). Gold is only ever the winner, so a round of stroke play has none. Empty: they
    didn't play. When somebody with no column won, the line under the game's name says who, before the day: "Guest Antonio won" for a
    name that was only on that game, and "Steve won" for someone who has left the crew (30 Dec). A match has no scores: the
    winner's says "3&2" and the loser's is a dash. scores None (Zach, 30 Dec): it's open for corrections, so review_badge is
    centered across the people's columns, and the line is only the day."""
    grid = f'display: grid; grid-template-columns: minmax(0, 1fr) repeat({len(people)}, 58px); padding: 0 12px'
    top = ''.join(f'<span style="text-align: center; {t("label", INK)}">{n}</span>' for n in people)
    def cell(v, won):
        if v is None: return '<span></span>'
        if won: return f'<span style="justify-self: center; min-width: 40px; padding: 3px 6px; box-sizing: border-box; border-radius: 8px; text-align: center; background: {WON["fill"]}; {t("bodyStrong")}; font-variant-numeric: tabular-nums">{num(v)}</span>'
        return f'<span style="text-align: center; {t("body")}; font-variant-numeric: tabular-nums">{num(v)}</span>'
    cells = lambda scores, won: ''.join(cell(v, j in won) for j, v in enumerate(scores)) if scores else f'<span style="grid-column: 2 / -1; justify-self: center">{review_badge()}</span>'
    out = ''.join(f'<div style="{"border-top: 1px solid " + PAGE["ground"] + "; " if i else ""}{grid}; align-items: center; min-height: 50px"><span style="display: flex; flex-direction: column; min-width: 0">'
                  f'<span style="{t("rowTitle")}">{game}</span><span style="{t("meta", MODES["light"]["quiet"])}">{day}</span></span>{cells(scores, won)}</div>' for i, (game, day, scores, won) in enumerate(rows))
    return f'<div style="border-radius: 14px; background: #FFFFFF; overflow: hidden"><div style="{grid}; align-items: end; padding-top: 10px; padding-bottom: 6px; border-bottom: 1.5px solid {INK}"><span></span>{top}</div>{out}</div>'

def crew_sheet(name, color, mark):
    """RULED (p3-CrewDot, Zach 29 Dec): what the crew's dot on a game opens: who can see the game, and the way to the crew. The same line
    is on Who's playing, under the game's name."""
    return (f'<div style="display: flex; align-items: center; gap: 12px">{dot(color, mark, 48)}<span style="display: flex; flex-direction: column; gap: 2px"><span style="{t("sheetTitle")}">{name}</span>'
            f'<span style="{t("sub", MODES["light"]["quiet"])}">Everyone in {name} can see this game.</span></span></div>'
            + btn(f'Go to {name}', 'outline', 'full').replace('display: inline-flex', 'display: flex; width: 100%', 1))

def bottom_bar(mode='dark', chosen='Home', only=None):
    """RULED (D5, D30): Home · Crews · + · Events · You on the band; the chosen item in Pen (Pen on Paper in light mode).
    only: the tabs that work so far (GAME_LOOP.md, D52: a tab that doesn't work yet isn't shown), e.g. ('Home', 'You')."""
    m = MODES[mode]
    def item(name, icon):
        col = m['pen_text'] if name == chosen else m['band_quiet']
        return f'<span style="display: flex; flex-direction: column; align-items: center; gap: 3px; color: {col}">{lu(I[icon], 22)}<span style="{t("meta", col)}">{name}</span></span>'
    left, right = ([n for n in side if not only or n in only] for side in (('Home', 'Crews'), ('Events', 'You')))
    top = f'border-top: 1px solid {m["band_line"]}; '
    # RULED (Zach, 15 Dec): the bar carries a fade above it, the page's ground from clear, 44px tall and ending on the
    # bar's top line, so anything scrolling under the bar shows that there's more. Part of the bar, so every screen has it.
    g = m['ground'].lstrip('#'); clear = 'rgba(' + ','.join(str(int(g[i:i + 2], 16)) for i in (0, 2, 4)) + ',0)'
    fade = (f'<div aria-hidden="true" style="position: absolute; left: 0; right: 0; top: -45px; height: 44px; pointer-events: none; '
            f'background: linear-gradient(to bottom, {clear}, {m["ground"]})"></div>')
    return (f'<div style="position: relative; height: 76px; {top}background: {m["band"]}; display: grid; grid-template-columns: repeat({len(left) + 1 + len(right)}, minmax(0, 1fr)); align-items: center; padding-bottom: 6px">'
            f'{fade}{"".join(item(n, n.lower()) for n in left)}<span style="justify-self: center">{plus()}</span>{"".join(item(n, n.lower()) for n in right)}</div>')

# ---------------------------------------------------------------- sheets and lists ---------------------------
def sheet(title, body, done='Done'):
    """RULED (Zach, 1 Dec; color 18 Dec: FLOAT, the cool page gray). A bottom sheet: handle, sheetTitle, rows, at most one full button."""
    return (f'<div style="border-radius: 18px 18px 0 0; background: {FLOAT}; padding: 8px 16px 20px; display: flex; flex-direction: column; gap: 8px">'
            f'<span aria-hidden="true" style="align-self: center; width: 36px; height: 4px; border-radius: 2px; background: {FLOAT_LINE}; margin-bottom: 6px"></span>'
            f'<span style="{t("sheetTitle")}; margin-bottom: 4px">{title}</span>{body}'
            + (f'<span style="display: flex; margin-top: 6px">{btn(done, "settle", "full").replace("display: inline-flex", "display: flex; flex: 1")}</span>' if done else '') + '</div>')

def section_label(label, mode='light'):
    """RULED (TYPOGRAPHY section role, 17 since Zach, 17 Dec): a section label above a group. Typed in sentence case;
    the role sets caps."""
    return f'<span style="{t("section", MODES[mode]["quiet"])}">{label}</span>'

# RULED (Zach, 10 Dec, the teal review): the pale Pen fill is a highlight, never a background. It has three jobs. Two
# pick one thing out of several: CHOSEN (the option you picked, CHOSEN_FILL) and YOU AMONG OTHERS (your game on
# a cup board, your row in standings, your match or foursome in a round). The test: would this screen look different
# if the thing weren't yours? Where everything is yours (Home, your crews, Recent), no fill: the red Live badge says
# live. The third (Zach, 1 Jan) is the icon tile of done_card, and only the tile. No second teal (the brighter "live" fill of 10 Dec, option A, is retired the same day).
MINE_FILL, MINE_LINE = '#DBF8F4', '#87BAB6'
# Elevation says "tap me" (Zach, 11 Dec, after Material Design): a card that is one tap target (a game row, an event or
# series card) sits a hair above the page. Today's --shadow-card, Ink-tinted, and always fainter than the folder tab's.
# Lists of rows inside one card, tables and read-only blocks (Stats) stay flat: they are not one thing to tap.
CARD_LIFT = '0 1px 2px rgba(16,18,31,.08), 0 1px 3px rgba(16,18,31,.06)'

def game_row(name, sub, stage='setup', glyph_name='any-game', tint=None, right='', action=False, mine=False, strip=None, home=False, crew=''):
    """RULED (Zach, 16 Nov: the brand kit's "Game list · stage by stage", option B; used by the trip Cup side and
    the crew cup). One row, five stages. Sections above them, with section_label, in today's order (Zach, 6 Dec):
    Final (finished games, as done_row, on top), Live, Ready for play, Setting up, Side games.
    The second line follows today's rule (GameRow.tsx), never invented copy (Zach, 6 Dec):
      live   a score sheet game on Home: the standings, best first by the game's own rule, "Mom 54 · Dad 30 · Kate 25 ·
             2 more" (Zach, 27 Dec). As many whole people as fit the card's real width, then how many are left, counting
             anyone with no score yet. Only a leader too long alone has their name cut, never the score. Numbers as num.
             Before the first score, the players' names.
             Any other game: your own standing if you play in it ("2 UP thru 13"), nothing otherwise (Zach, 10 Dec: one line; the
             ▲ pills already say projected, so "Projected results" is retired). A head-to-head cup that can't project
             gives no reason (Zach, 10 Dec). If something needs fixing (matches to re-pair or draw), an organizer
             sees one line, "Game settings need attention", whatever the fault (Zach, 11 Dec)
      ready  none (the section label says it); pick'em says "Open for pick selection"
      setup  the first thing still missing (+N more), or "Mark ready for play"
    new    a shell with something still to decide: a dashed card and a dashed tile
    setup  being set up: a white card, the tile grey (the stage rule: grey until scoring is on)
    ready  ready for play: a white card, the tile on its tint
    live   the Live pill before the sub line (on Home it's at the top right: see home); your own game takes the pale Pen card where other people's games
           sit beside it (a cup board), never where every game is yours (Home): see MINE_FILL
    final  the card falls away and fades; the result sits on the right
    action=True: the sub line is the next step someone can take (Pick the kind, Turn on scoring), in Pen, bold.
    mine: you among others only (MINE_FILL's rule). Home passes mine=False.
    strip: a crew's color, as a 5px strip along the card's top, for a row shown outside its crew (Home's Live now,
    Zach 10 Dec); the row is otherwise unchanged. In a cup the band already says the crew, so the cup board passes none.
    home=True (p-Home, p2-Home; Zach, 27 Dec): the Live pill at the top right, on the name's line, and the sub line under the
    name with the full width. A long name ends in an ellipsis before the pill. Home only: a cup's own list keeps the pill
    before the sub line.
    crew (P2-20): on Home, the crew's name under the game's, as recent_row has it; none for a game in no crew."""
    line = PAGE['line']; quiet = MODES['light']['quiet']
    if stage == 'new':
        card = f'border: 1.5px dashed {line}; background: transparent'; tl = f'background: transparent; border: 1.5px dashed {line}; color: {quiet}'
    elif stage == 'setup':
        card = f'box-shadow: {CARD_LIFT}; border: 1.5px solid #FFFFFF; background: #FFFFFF'; tl = f'background: {PAGE["raised"]}; color: {quiet}'
    elif stage == 'final':
        card = 'border: 1.5px solid transparent; background: transparent; opacity: 0.72'; tl = f'background: {tint}; color: {INK}'
    else:
        card = f'box-shadow: {CARD_LIFT}; ' + (f'border: 1.5px solid {MINE_LINE}; background: {MINE_FILL}' if mine else 'border: 1.5px solid #FFFFFF; background: #FFFFFF')
        tl = f'background: {tint}; color: {INK}'
    ln2 = t('chip', PENP) if action else t('sub', quiet)   # a next step is chip in Pen (17 Dec: was sub at 650)
    pill = live() + ' ' if stage == 'live' and not home else ''
    title = f'<span style="{t("rowTitle")}">{name}</span>'
    if home:
        cut = 'min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap'
        title = (f'<span style="display: flex; align-items: center; justify-content: space-between; gap: 8px"><span style="{t("rowTitle")}; {cut}">{name}</span>'
                 f'{live() if stage == "live" else ""}</span>')
        if crew:
            title += f'<span style="{t("meta", quiet)}; {cut}">{crew}</span>'
    line2 = (f'<span style="display: flex; align-items: center; gap: 6px; margin-top: 2px; {ln2}">{pill}{sub}</span>' if (sub or pill) else '')
    row = (f'<div style="display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: 14px; box-sizing: border-box; {card}">'
            f'<span style="width: 44px; height: 44px; box-sizing: border-box; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; {tl}">{glyph(glyph_name, 25)}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column">{title}'
            f'{line2}</span>{right}</div>')
    if not strip:
        return row
    # the card's own border and fill move to a wrapper, so the strip sits flush along the top inside the rounding
    row = row.replace(f'border-radius: 14px; box-sizing: border-box; {card}', 'box-sizing: border-box', 1)
    return (f'<div style="border-radius: 14px; overflow: hidden; {card}; border-top: 0"><div style="height: 5px; background: {strip}"></div>{row}</div>')

def input_field(placeholder):
    """RULED (TYPOGRAPHY input role): 16px, value and placeholder alike; placeholder in Faint."""
    return f'<span style="display: flex; align-items: center; height: 50px; padding: 0 14px; box-sizing: border-box; border-radius: 12px; background: #FFFFFF; border: 1.5px solid {PAGE["line"]}; {t("input", FAINT)}">{placeholder}</span>'

def starts_at_rows(people):
    """RULED (Zach, 29 Dec): + Add a player on a score sheet with scores: a row each, as golf's handicaps are, with the
    face, the name and the number they start at in a 96px field, right-aligned, 0 to begin with. people: (name, number)."""
    field = lambda v: input_field(v).replace(f'color: {FAINT}', f'color: {INK}').replace('display: flex;', 'display: flex; width: 96px; justify-content: flex-end;', 1)
    rows = ''.join(f'<div style="display: flex; align-items: center; gap: 10px; min-height: 60px; padding: 6px 12px; box-sizing: border-box; border-bottom: 1px solid {PAGE["ground"]}">{avatar(p)}<span style="flex: 1; {t("rowTitle")}">{p}</span>{field(num(v))}</div>' for p, v in people)
    return f'<div style="border: 1.5px solid {PAGE["line"]}; border-radius: 12px; background: #FFFFFF; overflow: hidden">{rows}</div>'

# ---------------------------------------------------------------- game glyphs (RULED, GAME_GLYPHS.md) -------
import os, re as _re
GLYPHS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'glyphs') + '/'
GAME_GLYPHS = [('stroke-play', 'Stroke play', '#C2DEC9'), ('match-play', 'Match play', '#C2DEC9'), ('skins', 'Skins', '#C2DEC9'),
               ('scramble', 'Scramble', '#C2DEC9'), ('rack-n-stack', 'Rack-n-stack', '#C2DEC9'), ('card-game', 'Cards', '#F1C1C9'),
               ('yard-game', 'Yard', '#FCD8C0'), ('bar-game', 'Bar', '#FFF3C5'), ('any-game', 'Any game', '#C8D6FB'), ('pickem', "Pick'em", '#E1CDFF')]
def glyph(name, size=24):
    """RULED: the ten drawn game glyphs, from the repo's docs/design/glyphs. Never a stand-in icon for a game."""
    d = _re.search(r'd="([^"]+)"', open(GLYPHS_DIR + name + '.svg').read()).group(1)
    return f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="{d}"/></svg>'

# ---------------------------------------------------------------- score entry (SCORE_SHEET_PATTERNS.md) ----
# The table is RULED (1 Dec). The keypad, its prompt line and the Went out panels are RULED (Zach, 3 Dec), after
# the looks of 1-3 Dec on the Style guide's Score entry board.

def num(v):
    """A score as shown: a real minus sign (U+2212), in Ink like any other score. Never red: red means Danger. No comma:
    1240, on the sheet and on Home (Zach, 27 Dec)."""
    return ('−' + str(-v)) if isinstance(v, int) and v < 0 else str(v)

def score_table(players, rows, sel=None, leader=None, totals=None, mode='dark', row_h=40, scroll=None, low_wins=False):
    """RULED (Zach, 1 Dec: adopted as drawn, the score pad in look D). players: names; rows: (label, [cell, ...]) where
    a cell is a value, '' or (value, 'out') for whoever went out in a Went out round, whose number is in Won text
    (RULED 3 Dec: going out wins the round), or (value, note) where the number hides what was entered: under
    They collect a 0 with '12 in hand' beneath it, and then (value, 'out', True) for whoever went out, gold with "out"
    beneath. A round has the second line for every player or for none (Zach, 2 Dec): They collect has it, The rest
    pay and Both don't.
    On a sheet of numbers only (Zach, 2 Dec), numbers are tabular and right-aligned in a 36px box centered in the
    column (40px until 29 Dec, which left a leader no room in a 48px column); on a sheet with second lines they are centered like their notes, since doing both ruins the effect. Right-aligned, ones sit over ones and
    tens over tens, with a minus to the left of its digits (Zach, 2 Dec).
    scroll=(visible px, px scrolled): the rounds scroll between the names and TOTAL, which stay pinned, so a long game
    keeps its standings in view just above the keypad (RULED, Zach 3 Dec, for the wireframes). A short one stops at its rounds,
    with TOTAL right under them (Zach, 29 Dec). sel: (row, col) = the chosen cell, tinted
    like a chosen chip, in a box at most 76px wide centered in its column, which its name's underline matches (Zach, 27 Dec: wide
    columns share the whole width, and the box doesn't grow with them). totals: one per column; leader: the column index in the Ink pill, or several when
    they're tied: as wide as its number, with 6px on both sides, 4px from 6 players and 1px past 4 characters, so the number stays in line with
    the scores above (Zach, 29 Dec). On a phone the round numbers are pinned as well, and the table scrolls sideways under them. low_wins (Zach, 29 Dec): "Low wins" under TOTAL, only when that is the setting, with the
    first column 68px wide to hold it clear of the table's edge. Nothing shows for highest."""
    m = MODES[mode]; n = len(players)
    grid = f'display: grid; grid-template-columns: {68 if low_wins else 44}px repeat({n}, minmax(0, 1fr))'
    tnum = 'font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1'
    edge = lambda inset: 'display: flex; flex-direction: column; justify-content: center; align-items: center'
    lined = any(isinstance(v, tuple) and (v[1] != 'out' or len(v) == 3) for _, cells in rows for v in cells)
    # Numbers only: right-aligned on one edge per column. A sheet with second lines: centered, numbers and notes alike.
    box = lambda inner, style: f'<span style="min-width: 36px; display: flex; justify-content: {"center" if lined else "flex-end"}; white-space: nowrap; {style}; {tnum}">{inner}</span>'
    sc = sel[1] if sel else None
    # Names, never "You" (_me), with nothing under them (Zach, 27 Dec: no Pending at game time); one look for all,
    # narrowed and shrunk until the longest fits; a partner pair too long for one line
    # wraps after its "&" first (Zach, 19 Dec: fit_names, as on Who's playing).
    players = [_me(p) for p in players]
    plain = [p.replace('&amp;', '&') for p in players]
    two = any('&' in p for p in plain) and any(len(p) * 9.3 > 314 / max(n, 1) - 12 for p in plain)
    if two:
        parts = [p.split(' & ') for p in plain]
        fs, fw = fit_names([x for a, b in parts for x in (f'{a} &', b)], 314 * 2)
        labels = [f'<span>{a} &amp;</span><span>{b}</span>' for a, b in parts]
    else:
        fs, fw = fit_names(plain)
        labels = players
    head = ''.join(f'<span style="display: flex; flex-direction: {"column" if two else "row"}; align-items: center; justify-content: center; min-width: 0; white-space: nowrap; line-height: 1.2; {t("rowTitle")}; font-size: {fs}px; font-stretch: {fw}%' + (f'; background: linear-gradient({PENP}, {PENP}) center bottom / min(76px, calc(100% - 4px)) 4px no-repeat' if i == sc else '') + f'">{p}</span>' for i, p in enumerate(labels))
    body = ''
    for r, (label, cells) in enumerate(rows):
        cs = ''
        noted = any(isinstance(v, tuple) and (v[1] != 'out' or len(v) == 3) for v in cells)
        for c, v in enumerate(cells):
            val, mark = (v[:2] if isinstance(v, tuple) else (v, None))
            gold = isinstance(v, tuple) and (mark == 'out' or len(v) == 3)
            note = (mark if (mark != 'out' or len(v) == 3) else None) if isinstance(v, tuple) else None
            note = note or ('\u00a0' if noted else None)
            on = sel == (r, c)
            look = f'background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}; border-radius: 6px; margin: 2px auto; width: calc(100% - 4px); max-width: 76px; {edge(2)}' if on else edge(0)
            color = WON['text_light'] if gold else INK
            nt = f'<span style="{t("meta", m["quiet"])}; white-space: nowrap">{note}</span>' if note else ''
            cs += f'<span style="{look}">{box(num(val), t("score", color))}{nt}</span>'
        body += f'<div style="{grid}; height: {max(row_h, 50) if noted else row_h}px; border-bottom: 1px solid {m["ground"]}"><span style="display: flex; align-items: center; justify-content: center; {t("meta", m["quiet"])}">{label}</span>{cs}</div>'
    tot = ''
    if totals:
        room = lambda s: 1 if len(s) > 4 else 4 if n > 5 else 6
        pill = lambda s: f'<span style="display: flex; align-items: center; height: 36px; margin: 0 -{room(s)}px; padding: 0 {room(s)}px; border-radius: 8px; background: {INK}">{s}</span>'
        leaders = leader if isinstance(leader, (tuple, list)) else (leader,)
        tc = ''.join((f'<span style="{edge(0)}">{box(pill(num(v)), t("score", PAPER))}</span>' if i in leaders
                      else f'<span style="{edge(0)}">{box(num(v), t("score"))}</span>') for i, v in enumerate(totals))
        low = f'<span style="color: {PENP}">Low wins</span>' if low_wins else ''
        tot = f'<div style="{grid}; height: 48px; border-top: 2px solid {INK}"><span style="display: flex; flex-direction: column; align-items: center; justify-content: center; white-space: nowrap; {t("label", m["quiet"])}"><span>Total</span>{low}</span>{tc}</div>'
    if scroll:
        vis, off = scroll
        fade = f'<span aria-hidden="true" style="position: absolute; left: 0; right: 0; top: 0; height: 18px; background: linear-gradient(#FFFFFF, rgba(255,255,255,0))"></span>'
        body = f'<div style="position: relative; height: {vis}px; overflow: hidden"><div style="margin-top: -{off}px">{body}</div>{fade}</div>'
    return (f'<div style="display: flex; flex-direction: column; border: 1.5px solid {m["line"]}; border-radius: 12px; background: #FFFFFF; overflow: hidden">'
            f'<div style="{grid}; {"min-height: 60px; padding: 6px 0; box-sizing: border-box" if two else "height: 48px"}; border-bottom: 2px solid {INK}"><span></span>{head}</div>{body}{tot}</div>')

def entry_line(left, right=''):
    """RULED (3 Dec): the prompt line between the table and the entry panel. Left says who or what is being
    asked (sub role, or rowTitle for a question); right shows the sum as it is typed."""
    return f'<div style="min-height: 30px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 4px; width: 100%; max-width: {KEYPAD_W}px; margin: 0 auto; box-sizing: border-box">{left}{right}</div>'

def finish_card(title, sub):
    """RULED (Phase 2, 16a; Zach 29 Dec): above a score sheet's keypad between rounds, for whoever may finish the game: while
    the round being asked for has no scores and an earlier one has. "Dad leads with 52", "After 3 rounds", and Finish game,
    which asks first. Two tied: "Mom and Dad lead with 52"; more: "3 players lead with 52"."""
    m = MODES['light']
    go = (f'<span style="box-sizing: border-box; display: inline-flex; align-items: center; height: 44px; padding: 0 18px; border-radius: 999px; border: 1.5px solid {PENP}; '
          f'background: #FFFFFF; white-space: nowrap; {t("button", PENP)}">Finish game</span>')
    return (f'<div style="padding: 10px 10px 10px 14px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}; display: flex; align-items: center; gap: 10px">'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{title}</span><span style="{t("sub", m["quiet"])}">{sub}</span></span>{go}</div>')

def round_in_card(title='That\u2019s 18', sub='Tap a score to change it.'):
    """RULED (Phase 2, 16e; Zach 29 Dec): where golf's keypad was, once the last score is in, for whoever may finish it. It names
    no winner and doesn't ask again. "That's 9"; "That's the match" for one won with holes to spare; "Tap who won to
    change it." where you pick who won the hole."""
    return (f'<div style="padding: 18px 16px 16px; border-radius: 16px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}; display: flex; flex-direction: column; gap: 14px">'
            f'<span style="display: flex; flex-direction: column; gap: 2px"><span style="{t("headline")}">{title}</span><span style="{t("sub", MODES["light"]["quiet"])}">{sub}</span></span>{btn("Finish round", size="full")}</div>')

def ask(unit, who, question=None):
    """RULED (Zach, 3 Dec): the prompt line's left side, the round or hole first, then who or what is being asked:
    "Round 2: Gina", "Hole 4: Ann", "Round 3: Who went out?". The unit in the sub role, the name in bodyStrong.
    Where the number to type isn't a score, the question follows the name in the body role, so the scorekeeper can
    read it out: "Round 3: Gina, what's left in your hand?" (Went out)."""
    q = f'<span style="{t("body")}">, {question}</span>' if question else ''
    return f'<span style="display: inline-flex; gap: 6px; align-items: baseline"><span style="{t("sub", MODES["dark"]["quiet"])}">{unit}:</span><span><span style="{t("bodyStrong")}">{who}</span>{q}</span></span>'

def sum_shown(parts, total):
    """RULED (3 Dec): '10 + 10 + 5 = 25' on the prompt line: the pieces quiet, the result in Ink."""
    q = MODES['dark']['quiet']
    return f'<span style="{t("score", q)}">{" + ".join(num(p) for p in parts)} = <span style="color: {INK}">{num(total)}</span></span>'

KEYPAD_W = 366   # the keypad's width on a 390px phone; it never stretches wider (Zach, 3 Dec)
_KEY = 'min-height: 48px; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box'
def keypad(rest=None, golf=False, chosen=None, moon=False, mode='dark', next_hole=False):
    """RULED (Zach, 3 Dec; layout after Android's number pad). Five columns: three digit columns of one width,
    centered, with a side column two thirds as wide on each side, so the digits sit in the same place on every
    sheet. The digits are golf's: 1-9, then ⌫ · (10+ or 0) · Next, with Next under the 9. Next is Pen with Ink
    text, the settling key, and says Next on golf too (it moves to the next cell; a check reads as done; Zach, 3 Dec).
    next_hole=True (golf; Zach, 29 Dec): the last player still to score on the hole has a number in the box, so the key
    says Next hole, in the chip role to fit, and goes straight there. While the box is empty it says Next and stays. The keypad never leaves between holes. Side keys are narrow and in the Raised shade, so the digits are the only white keys.
    Golf (golf=True): 10+ in the middle; chosen = the value already in the cell, in the chosen-chip look. The left
    column has +1 and −1 (5 → 6 in one press, for a bogey on a par 5); the right column is empty, kept for golf
    counters later (putts, an up and down), not designed yet (Zach, 3 Dec).
    Everything else:
      Left, the shortcuts: +1 · −1 · Rest. +1 and −1 change the cell's number at once and stay on it (an empty cell
      goes to 1, then 2, then back to 1), for counting along point by point; mid-sum they add "+ 1" or "− 1" to it.
      Rest (with the number it will put in) replaces whatever is typed with what is left of the pool, writes 0 into
      every cell of the round still empty, and stays on the row like the other shortcuts; Next moves on. It shows on
      any sheet with a rule to fill by, from the first entry of a round. +1 and −1 are labels in the chip role, not
      numbers in the score role, so they read as actions beside the 1 key; Rest is the same, its label and number on
      two lines of the chip role, centered like the other keys (Zach, 3 Dec).
      Moon (moon=True), under Rest: a declared shoot-the-moon, for games where a player or side announces it at the
      start of the hand (Rook, Euchre's going alone); the game's rules say what it's worth. Shown only for those
      games (Zach, 3 Dec). Hearts has no key: nothing is declared, and one player taking the whole pool (Rest on an
      empty round) is the moon, which the sheet flips by Hearts' rule.
      Right, the arithmetic: + · − · =. − first makes the number negative, between two numbers it subtracts; + adds
      a piece, to count a hand in parts; = settles the sum into the cell without moving on. Next also settles it.
    No help key: the score sheet's Rules tab holds the game's scoring, and every key says what it does on its face
    (a ? key was drawn and dropped, Zach, 3 Dec).
    ⌫ deletes the last character shown, however it got there: a digit, a +1 or a sum ("10 + 15" → "10 + 1" → "10 +" →
    "10"). On a saved score with nothing typed it deletes the last digit too (125 → 12) and typing carries on from
    there; emptying the cell clears the score (Zach, 27 Dec; replaces 3 Dec's undo of key presses). A sign with no
    number after it is ignored by = and Next, so "10 +" enters 10 (Zach, 3 Dec).
    Size: keys 48px tall, 6px apart, so the panel is about 274px with its prompt line, shorter than today's golf
    keypad (54px keys, about 301px). The keypad and its prompt line keep their phone width, 366px, centered, at every
    screen size: on desktop they do not stretch to the container (Zach, 3 Dec).
    Nothing on the keypad is ever disabled."""
    m = MODES[mode]
    k = lambda inner, bg='#FFFFFF', extra='': f'<span style="{_KEY}; border: 1.5px solid {m["line"]}; background: {bg}; color: {INK}{extra}">{inner}</span>'
    d = lambda v: (f'<span style="{_KEY}; background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}"><span style="{t("score")}">{v}</span></span>'
                   if chosen is not None and v == chosen else k(f'<span style="{t("score")}">{v}</span>'))
    side = lambda inner: k(inner, m['raised'], '; flex-direction: column; gap: 0')
    sym = lambda v: side(f'<span style="{t("score")}">{v}</span>')
    back = k(lu(I['delete'], 22))
    nxt = f'<span style="{_KEY}; border: 0; white-space: nowrap; background: {PEN}; {t("chip" if next_hole else "button", INK)}">{"Next hole" if next_hole else "Next"}</span>'
    e = '<span></span>'
    act = lambda v: side(f'<span style="{t("chip")}">{v}</span>')
    if golf:
        left = [act('+1'), act('\u22121'), e, e]
        right = [e, e, e, e]
        mid0 = k(f'<span style="{t("chip")}">10+</span>')
    else:
        restk = side(f'<span style="{t("chip")}; line-height: 1.15">Rest</span><span style="{t("chip")}; line-height: 1.15">{num(rest)}</span>') if rest is not None else e
        left = [act('+1'), act('\u22121'), restk, act('Moon') if moon else e]
        right = [sym('+'), sym('\u2212'), sym('='), e]
        mid0 = d(0)
    rows = [[d(1), d(2), d(3)], [d(4), d(5), d(6)], [d(7), d(8), d(9)], [back, mid0, nxt]]
    keys = ''.join(left[n] + ''.join(r) + right[n] for n, r in enumerate(rows))
    return f'<div style="display: grid; grid-template-columns: 2fr 3fr 3fr 3fr 2fr; gap: 6px; width: 100%; max-width: {KEYPAD_W}px; margin: 0 auto">{keys}</div>'

def who_went_out(players, chosen=None):
    """RULED (3 Dec): Went out's first step, in place of the keypad. A choice row per player, two across."""
    return ('<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px">'
            + ''.join(choice_row(p, '', p == chosen) for p in players) + '</div>')

# ---------------------------------------------------------------- people ---------------------------------
ME = 'Zach'   # the signed-in person in every drawing
def _me(name):
    """RULED (Zach, 15 Dec; corrected 1 Jan): the signed-in person's face and name are always their own, never a "Y" and "You".
    The word is fine in a sentence ("You lead 3-2", "Assigned to you"), and as "(you)" beside the name in a list of people
    (member_row's mine). Score sheets and results show the name alone."""
    return ME if name == 'You' else name

def avatar(name, photo=None, size=28, icon=None, state=None, ring='#FFFFFF'):
    """RULED (Zach, 1 Dec): a person is shown as their avatar with their name. No photo: their first initial, by
    default, Paper on an Ink circle. The face carries no state (playing, sitting out); a row's choice look does.
    icon (RULED 11 Dec): a person who picked an avatar icon gets it as a LINE icon, Paper on Ink, about 55% of the
    circle. Line, never filled: filled is a crew's mark, so a face and a crew never look alike.
    state (RULED, Zach 15 Dec: today's three states, CrewTab's legend and Avatar.tsx, one word each):
      None           Active (on screen Confirmed): on the app.
      'pending'      has an email, hasn't joined yet: the avatar with an amber envelope badge at its lower right
                     (today's InvitedAvatar; amber is Waiting, "needs your attention"). ring: the surface it sits on.
      'placeholder'  no email: a muted face, Quiet initial on a Raised circle (today's PlaceholderAvatar).
    Never dashed: a dashed face means someone not on a team (team_avatar)."""
    name = _me(name)
    if state == 'placeholder':
        role = 'chip' if size < 36 else 'rowTitle'
        return (f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {MODES["dark"]["raised"]}; '
                f'display: inline-flex; align-items: center; justify-content: center; {t(role, MODES["light"]["quiet"])}">{name[:1].upper()}</span>')
    if state == 'pending':
        b = max(14, round(size * .4))
        return (f'<span style="position: relative; display: inline-flex; flex-shrink: 0">{avatar(name, photo, size, icon)}'
                f'<span aria-label="Invited" style="position: absolute; right: -2px; bottom: -2px; width: {b}px; height: {b}px; box-sizing: border-box; border-radius: 50%; '
                f'background: {STATUS["waiting"]["line"]}; color: #FFFFFF; border: 2px solid {ring}; display: inline-flex; align-items: center; justify-content: center">'
                f'{lu(globals()['icon']('mail'), round(b * .55), 2.6)}</span></span>')
    if icon and not has_mark(icon, 'person'):
        icon = None   # an icon no longer in the set falls back to the initial (Zach, 15 Dec)
    if icon and not photo:
        return (f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {INK}; color: {PAPER}; '
                f'display: inline-flex; align-items: center; justify-content: center">{mark_svg(icon, "person", round(size * .55))}</span>')
    if photo:
        return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: center / cover url({photo})"></span>'
    role = 'chip' if size < 36 else 'rowTitle'
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {INK}; display: inline-flex; align-items: center; justify-content: center; {t(role, PAPER)}">{name[:1].upper()}</span>'

def team_avatar(name, team, photo=None, size=28):
    """RULED (Zach, 6 Dec, P0-98 option A): inside a competition a person's team shows on their avatar, as today's trip
    competitions already do. No photo: the initial on the team's fill, in the team's own text color. A photo takes a
    3px ring in the team color. The name beside it stays Ink, as typed, so a name reads the same everywhere. Where
    nothing else on the row says the team and space is tight (a match row), the avatar shrinks to the team dot."""
    name = _me(name)
    if photo:
        return (f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; box-sizing: border-box; '
                f'border: 3px solid {team[1]}; background: center / cover url({photo})"></span>')
    role = 'chip' if size < 36 else 'rowTitle'
    return (f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {team[1]}; display: inline-flex; '
            f'align-items: center; justify-content: center; {t(role, team[2])}">{name[:1].upper()}</span>')

def person(name, photo=None, size=28):
    """RULED: avatar + name (rowTitle), as typed. The signed-in person shows as themselves (_me)."""
    name = _me(name)
    return f'<span style="display: inline-flex; align-items: center; gap: 8px">{avatar(name, photo, size)}<span style="{t("rowTitle")}">{name}</span></span>'

# ---------------------------------------------------------------- Count by kind (drawn 3 Dec, RULED 6 Dec) ----------
def stepper(count, mode='dark', down='', up=''):
    """RULED (Zach, 6 Dec; drawn 3 Dec): − count +, for a count of one kind. The two keys are the keypad's side keys (Raised, narrow);
    the count sits between them in the score role. A count never goes below 0. down / up: extra attributes for the keys
    (a clickable board's handlers)."""
    m = MODES[mode]
    key = lambda s, a: f'<span{(" " + a) if a else ""} style="width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; border: 1.5px solid {m["line"]}; background: {m["raised"]}; box-sizing: border-box; cursor: pointer; {t("score")}">{s}</span>'
    return f'<span style="display: inline-flex; align-items: center; gap: 4px">{key(chr(0x2212), down)}<span style="width: 30px; text-align: center; {t("score")}; font-variant-numeric: tabular-nums">{count}</span>{key("+", up)}</span>'

# RULED (Zach, 18 Dec, P0-110): a series' length. Three choices, each a button with its own line; the chosen one opens
# in place to show its numbers. Replaces Keep going / Play a set number / First to a number of wins (9 Dec).
# Best of and First to are one setting (first to k wins is best of 2k − 1), so the third choice is "Best of / First to"
# with both numbers side by side, each following the other: first to 2 is best of 3; first to 3 makes best of 5; best of
# goes up and down by 2 (Zach, 18 Dec). Best of only holds for two sides: with three or more, first to 2 can take more
# than 3 games, so the choice is plain First to (Zach, 18 Dec). A new series asks the length FIRST (Zach, 19 Dec: New
# series -> Series length -> How to score -> Who's playing), before the sides are known, so it shows Best of / First to
# (sides=2); three or more picked later drops Best of and leaves First to. Where the sides are known (the Make it a
# series sheet, the series' settings) pass sides. Who's playing's Start button names the length.
SERIES_LENGTHS = (('open', 'Open ended', 'We track who wins each game until someone finally says mercy.'),
                  ('count', 'Game count', 'A set number of games, and we track who wins each one.'),
                  ('first', 'Best of / First to', 'Whoever wins enough games first takes the series.'))
def series_length(pick='open', n=None, taps=None, live=None, sides=None):
    """The rows only (put section_label('Series length') above them where the page has labels). n: Game count's games
    (default 10) or First to's wins (default 2, so best of 3). taps: {key: extra attributes for that row}. live: for a
    clickable board, template values in place of the numbers and handlers for the keys:
    {'games', 'firstTo', 'bestOf', 'gDown', 'gUp', 'fDown', 'fUp', 'bDown', 'bUp'}. sides: how many play (2 by default);
    three or more makes the third choice plain First to."""
    line = MODES['dark']['line']; q = MODES['dark']['quiet']; rows = ''
    L = live or {}
    def num(label, value, down, up):
        return (f'<span style="flex: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 6px">'
                f'<span style="{t("bodyStrong")}">{label}</span>{stepper(value, "dark", down, up)}</span>')
    many = sides is not None and sides > 2
    for key, title, sub in SERIES_LENGTHS:
        if key == 'first' and many: title, sub = 'First to', 'Whoever wins that many games first takes the series.'
        attr = (' ' + taps[key]) if taps and key in taps else ''
        if key != pick:
            rows += (f'<div{attr} style="display: flex; flex-direction: column; gap: 2px; padding: 12px; box-sizing: border-box; border-radius: 12px; '
                     f'background: #FFFFFF; border: 1.5px solid {line}; cursor: pointer"><span style="{t("rowTitle")}">{title}</span>'
                     f'<span style="{t("sub", q)}">{sub}</span></div>')
            continue
        if key == 'count':
            g = L.get('games', n if n is not None else 10)
            nums = f'<div style="display: flex; margin-top: 6px">{num("Games", g, L.get("gDown", ""), L.get("gUp", ""))}</div>'
        elif key == 'first':
            k = n if n is not None else 2
            if many:
                nums = f'<div style="display: flex; margin-top: 6px">{num("Wins", L.get("firstTo", k), L.get("fDown", ""), L.get("fUp", ""))}</div>'
            else:
                nums = (f'<div style="display: flex; gap: 12px; margin-top: 6px">'
                        f'{num("Best of", L.get("bestOf", 2 * k - 1), L.get("bDown", ""), L.get("bUp", ""))}'
                        f'{num("First to", L.get("firstTo", k), L.get("fDown", ""), L.get("fUp", ""))}</div>')
        else:
            nums = ''
        rows += (f'<div{attr} style="display: flex; flex-direction: column; gap: 2px; padding: 12px; box-sizing: border-box; border-radius: 12px; '
                 f'background: {CHOSEN_FILL}; border: 1.5px solid {PENP}; cursor: pointer">'
                 f'<span style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; {t("rowTitle")}">{title}</span>'
                 f'<span style="color: {PENP}; display: inline-flex">{lu(I["check"], 18, 3)}</span></span>'
                 f'<span style="{t("sub", q)}">{sub}</span>{nums}</div>')
    return f'<div style="display: flex; flex-direction: column; gap: 8px">{rows}</div>'

def series_length_value(pick='open', n=None, sides=2):
    """The one-line answer for a settings row: Open ended · 10 games · Best of 3, first to 2 · First to 2 wins (3+ sides)."""
    if pick == 'open': return 'Open ended'
    if pick == 'count': return f'{n if n is not None else 10} games'
    k = n if n is not None else 2
    return f'First to {k} wins' if sides and sides > 2 else f'Best of {2 * k - 1}, first to {k}'

# RULED (Zach, 18 Dec, P0-125; brought up to date 20 Dec with the 18 and 19 Dec rulings below it): ONE WAY TO PICK
# PEOPLE. Who's playing (games, series, golf, score sheets), a competition's Who's in and Who helps decide all pick
# people with this part, so they can't drift apart:
#   1. the crew's people first, as faces (person_face) you tap to put in or leave out; nothing sits above them but a
#      search box. Picking is opt in: only you start picked.
#   2. adding someone. At game time it's the Add names section: add_tile, which opens name_dialog (a name only,
#      19 Dec). Everywhere else the faces are the PLAYER POOL, with Manage right-justified on its header: someone new
#      is added only on the crew's Members page (+ Add someone, the Add someone sheet), never straight to a trip, a
#      competition or Who helps decide (Zach, 20 Dec; adding there directly is Later). A competition's Who's in and a
#      trip (its Crew tab's sheet, pool_sheet) also keep Add names, as at game time: a name only, a placeholder in that
#      event. Who helps decide doesn't: a name can't see the trip. Later: the crew's Members page lists placeholders
#      from its events and asks, for each, one of these members, or invite as new.
#   3. a face says three things, each with one mark (FACES): fill for who (member, pending, a name), the ring for
#      picked, a badge for a role (captain). There is no Asked and no Helping word: picked on Who helps decide IS
#      helping. A pending person can be picked anywhere and takes part once they join, so nobody has to come back
#      and pick them later (Zach, 20 Dec); away from game time their invite line sits under the name (person_face
#      sent: "pending invite", then "invited Dec 17").
#   4. whatever the page adds (standings, teams, the sheet preview) goes below the picker, never inside it
#   5. a big crew (20 or more) gets a search box above the faces; fewer get none
# Not pickers, so they don't use the ring: a new crew's people ('listed'), a team board (team_avatar, a dashed face is
# someone on no team), and a members list (avatar rows with invite_state).
MAIL_SVG = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>'
# FACES (Zach, 18 Dec): three things on a face, each carried by one thing and nothing else.
#   FILL says who they are, from today's Crew tab avatars: member (Ink, or a team color), pending (Ink with the amber
#        mail badge: an email with no account yet, waiting on them to sign up), name (white, grey letter, a thin line:
#        a placeholder, nothing to wait on).
#   RING says whether they're picked on this page, and only on the picker: a thick, bright Pen ring with a soft
#        Pen halo is picked (playing; on other pickers,
#        in the competition or helping); no ring is sitting out. Nothing else changes: the face keeps its fill, so
#        who they are reads the same either way (Zach, 18 Dec). App or crew status is the fill.
#   BADGE adds a role: the gold star is captain; the mail badge is pending. The check badge is retired: the ring
#        says it.
# There is no "asked" state: today nobody accepts anything (an organizer is made one at once; an account added by
# email is in at once), so the only wait is pending, an email with no account (Zach, 18 Dec). 'invited' reads as
# pending. state: 'in', 'out', 'pending', 'name', 'helping', 'captain'; add '-out' to take the ring off any of them.
# Picking is opt in (Zach, 18 Dec): only you start picked; everyone else is tapped in, which teaches the two
# states. People you just added come in picked.
# 'listed' is a face where nothing is being picked (a new crew's people: there's no pool to pick them from, Zach
# 18 Dec): no ring, and no sit-out.
PICK_STATES = {}  # a word under a face; none in use since Asked went (18 Dec)
def person_face(name, state='in', letter=None, fill=None, attrs='', sent=None, chip=''):
    """One face (FACES above): fill for who, ring for picked, badge for a role. fill: a team color, else Ink.
    sent (Zach, 20 Dec): a pending face away from game time carries its invite line under the name, the words
    Members uses (invite_state): "pending invite" in Waiting until the invite goes, then "invited Dec 17" in Pen. Pass
    the date, or '' for not sent yet. At game time leave it out: nothing there asks you to act on it.
    chip (Zach, 22 Dec): a role under the name, the same ink pill member_row puts after it (ADMIN), so a face grid
    says who runs the crew the way the Members list does, not in a sentence."""
    q = MODES['dark']['quiet']; letter = letter or name[0]; ground = MODES['dark']['ground']
    off = state in ('out', 'listed') or state.endswith('-out'); base = state.replace('-out', '')
    if base == 'invited': base = 'pending'
    if base == 'name':
        look = f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {FLOAT_LINE}; color: {q}'
    else:
        look = f'background: {fill or INK}; color: #F4F3EE'
    ring = 'transparent' if off else PEN
    style = 'solid'
    badge = ''
    if base == 'captain':
        badge += (f'<span style="position: absolute; right: -1px; bottom: -1px; width: 20px; height: 20px; border-radius: 50%; background: #E3B341; color: {INK}; '
                  f'border: 2px solid {ground}; display: flex; align-items: center; justify-content: center; font-size: 11px">★</span>')
    if base == 'pending':
        badge += (f'<span style="position: absolute; right: -1px; top: -1px; width: 18px; height: 18px; border-radius: 50%; background: {STATUS["waiting"]["line"]}; color: #FFFFFF; '
                  f'border: 2px solid {ground}; display: flex; align-items: center; justify-content: center">{MAIL_SVG}</span>')
    word = PICK_STATES.get(base) if not off else None
    face = (f'<span style="position: relative; width: 66px; height: 66px; box-sizing: border-box; border-radius: 50%; border: 5px {style} {ring}; padding: 2px; display: flex{"" if off else "; box-shadow: 0 0 0 5px rgba(45,212,191,.28)"}">'
            f'<span style="{t("rowTitle")}; width: 52px; height: 52px; border-radius: 50%; box-sizing: border-box; display: flex; align-items: center; justify-content: center; {look}">{letter}</span>{badge}</span>')
    return (f'<button{(" " + attrs) if attrs else ""} style="border: 0; background: none; padding: 0; font: inherit; color: {INK}; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer">'
            f'{face}<span style="{t("chip")}">{name}</span>'
            + (f'<span style="{t("meta", q)}; margin-top: -2px">{word}</span>' if word else '')
            + (f'<span style="{t("meta", PENP if sent else STATUS["waiting"]["text"])}; margin-top: -2px; white-space: nowrap">{("invited " + sent) if sent else "pending invite"}</span>' if sent is not None and base == 'pending' else '')
            + (f'<span style="{t("label", "#F4F3EE")}; box-sizing: border-box; display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; background: {INK}; margin-top: 1px">{chip}</span>' if chip else '')
            + '</button>')

PICK_GRID = 'display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px 4px; padding: 6px 0 2px'

def pick_head(label, hint='', right=''):
    """A picker section's header (Zach, 19 Dec): a short section label with one line right under it, never under the
    faces. right: an action on the label's line, right-justified (Manage, 20 Dec)."""
    q = MODES['dark']['quiet']
    lab = section_label(label, 'dark') if label else ''
    if right:
        lab = f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 34px">{lab}{right}</div>'
    return lab + (f'<span style="{t("sub", q)}; margin-top: -6px">{hint}</span>' if hint else '')

def manage_btn(href='p-Members.dc.html'):
    """Manage (Zach, 20 Dec): on a Player pool's header, right-justified; it goes to the crew's Members page, the one
    place someone new is added."""
    return f'<a href="{href}" style="text-decoration: none">{btn("Manage", "outline", "small")}</a>'

def people_picker(people, label='Player pool', hint='Pick who is going to play.', more=None, search=False, manage='', names=(), add=None):
    """The picker away from game time (a competition's Who's in, Who helps decide, adding to a trip). people:
    [(name, state)], [(name, state, fill)] or [(name, state, fill, sent)], sent as person_face takes it.
    manage: where the header's Manage goes (the crew's Members page; Zach, 20 Dec: someone new is added only there).
    more: + Add someone under the faces, only where the crew itself is being made (a new crew). search: a big crew's
    (20 or more) search box above the faces. At game time use game_picker.
    add: where Add names' + goes; given (even ''), an Add names section follows the pool. Only a competition's Who's in
    has one (D46, 21 Dec): its organizers add a name there, any time, play included, and the name lives in that
    competition only, usable in any of its games and on a team. A trip takes crew people only. names: the names added
    there, [(name, 'name')]. Moving a name's results to a crew member is Later."""
    faces = ''.join(person_face(p[0], p[1], fill=p[2] if len(p) > 2 else None, sent=p[3] if len(p) > 3 else None) for p in people)
    box = (f'<span style="display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px; border-radius: 12px; background: #FFFFFF; '
           f'box-shadow: inset 0 0 0 1.5px {MODES["dark"]["line"]}; {t("input", "#A5AAC0")}">{lu(I["search"] if "search" in I else icon("search"), 18)}Find someone</span>') if search else ''
    someone = (f'<a href="{more}" style="display: flex; text-decoration: none">' + btn('+ Add someone', 'add', 'full').replace('display: inline-flex', 'display: flex; flex: 1', 1) + '</a>') if more else ''
    nm = ''
    if add is not None:
        nm = (f'<div style="height: 8px"></div>{pick_head("Add names", "If you need more names, add them here and invite them to sign up later.")}'
              f'<div style="{PICK_GRID}">{"".join(person_face(*p) for p in names)}{add_tile("Add", add)}</div>')
    return (f'<section style="display: flex; flex-direction: column; gap: 10px">{pick_head(label, hint, manage_btn(manage) if manage else "")}{box}'
            f'<div style="{PICK_GRID}">{faces}</div>' + nm + someone + '</section>')

def pool_sheet(where='trip', people=(), manage='p-Members.dc.html', done='', names=(), add=None):
    """Add someone to a trip (Zach, 20 Dec): the crew's people not on it yet, as a Player pool to tap in, with Manage
    for anyone new. No Add names (D46, 21 Dec): a trip is crew people only, everyone on it has an email. Adding someone
    new to the crew straight from a trip is Later."""
    body = people_picker(list(people), label='Player pool', hint='Tap who’s coming.', manage=manage, names=names, add=add)
    out = sheet(f'Add someone to the {where}', body, 'Done')
    if done:
        k = out.rindex('<span style="box-sizing: border-box'); e = out.index('</span>', k)
        out = out[:k] + f'<a href="{done}"' + out[k + 5:e] + '</a>' + out[e + 7:]
    return out

def game_picker(people, names=(), crew=True, add=''):
    """Who's playing at game time (Zach, 19 Dec): Crew members (the crew's faces) then Add names (names for this game
    only, ending in add_tile, which opens name_dialog). With no crew, Add names alone holds you, the names and the +.
    people / names: [(name, state)]. add: where the + goes. Only for a game outside a competition (D46, 21 Dec): a
    competition's games seat people from its Who's in, never a typed-in name. With nobody left to pick, the Crew
    members part is left out (P2-20)."""
    tile = add_tile('Add', add)
    nm = ''.join(person_face(*p) for p in names)
    if not crew:
        return (f'<section style="display: flex; flex-direction: column; gap: 10px">{pick_head("Add names", "Add everyone who’s playing.")}'
                f'<div style="{PICK_GRID}">{"".join(person_face(*p) for p in people)}{nm}{tile}</div></section>')
    members = (f'{pick_head("Crew members", "Pick who is going to play.")}<div style="{PICK_GRID}">{"".join(person_face(*p) for p in people)}</div>'
               f'<div style="height: 8px"></div>') if people else ''
    return (f'<section style="display: flex; flex-direction: column; gap: 10px">{members}'
            f'{pick_head("Add names", "If you need more names for the scoresheet, add them here and invite them to sign up later.")}'
            f'<div style="{PICK_GRID}">{nm}{tile}</div></section>')

# The Add someone sheet (Zach, 18 Dec; D37). Name first: a name and one tap is the whole job. It reuses today's Crew tab
# add and its email check (tripMembers.checkEmail via useEmailValidation / ValidationFeedback): the check answers only
# whether the email has an account, never whose, in the same states (EMAIL_CHECK) and with the same border colors
# (validationBorder). No one is found by name. Where it opens decides the rest:
#   crew_game   - a name only (Zach, 19 Dec): game time is no time to sign anyone up, so no email, no account check,
#                 and since 19 Dec no sheet either: Who's playing has an Add names section ending in add_tile,
#                 which opens name_dialog (one field, Cancel / Add). The rows below stay for the record:
#                 no invite. They play as a name on this game (a white face) and the game never carries over. Crew
#                 people keep their own face (a pending one keeps the mail badge) but nothing asks you to act on it.
#                 Inviting happens ahead of time, on the crew's Members page (invite_nudge), a trip or a competition.
#   no_crew     - a name only, as in a crew game (Enter names retired, 18 Dec)
#   competition / trip / new_crew / members - someone new joins the crew (a trip: the trip too); Members and a trip
#                 also offer the crew's link to ask to join, in share_link_sheet (Zach, 1 Jan)
#   helpers     - an email, required: it's how they see the trip to help decide. Someone without an account is
#                 invited and starts helping when they join (Zach, 20 Dec)
# THE TITLE SAYS WHERE THEY'RE ADDED, AND NOTHING EXPLAINS THE EMAIL (Zach, 20 Dec): "Add to crew" since 1 Jan. Since
# D46 (21 Dec) THE EMAIL IS REQUIRED: the crew is people with an email (members, and invited people who haven't
# signed up), so the field is always open and Add needs both. The account check answers whether they have an
# account, and if not, that we'll invite them (EMAIL_CHECK). No line about what an email lets them see: it confused more than it said. Since 20 Dec the sheet
# opens only from the crew (Members, a new crew); a trip, a competition and Who helps decide have a Player pool with
# Manage instead, so the competition / trip / helpers rows below are Later.
# You've played with (people from your other crews and games) is Later.
ADD_SOMEONE = {
    'crew_game':   dict(email=False, hint='A name on this game. Invites happen on the crew’s page.'),
    'no_crew':     dict(email=False, hint='A name on this game.'),
    'new_crew':    dict(email=True, hint=''),
    'members':     dict(email=True, hint=''),
}
# today's ValidationFeedback states, titles only (its body sentences explained the mechanism)
EMAIL_CHECK = {'checking': ('Checking…', 'waiting'), 'match': ('Already on Put Me Down For. We’ll ask them to join.', 'accent'),
               'invite': ('No account yet. We’ll email them an invite.', 'waiting'), 'link': ('No account yet. You can send them their link.', 'waiting'), 'invalid': ('That email doesn’t look right', 'danger')}

def added_line(name, same=False, sent=True):
    """RULED (Zach, 1 Jan): who was just added, in the space under the email, two lines high so nothing moves. It goes as soon as
    anything is typed. A long name wraps, and the link stays at the right, 44px to the finger. same: someone else has that name.
    sent: False when it can't be emailed now (Zach, 1 Jan)."""
    says = f'{name} is added. ' + ('Someone else has that name too. ' if same else '') + ('Their invite is on its way.' if sent else 'Send them their link.')
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 36px"><span style="flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; {t("sub", PENP)}">'
            f'{lu(I["check"], 14, 3)}<span>{says}</span></span><span style="flex: none; {t("chip", PENP)}">Copy their link</span></div>')

def email_field(email='', check=None, action=''):
    """An email being typed. check: an EMAIL_CHECK state, which colors the border and is said under it. 'link' is for an address that
    can't be emailed. action: a small outlined button inside, at the right (Send again, on an invited person's sheet)."""
    tone = {'accent': ('#0F766E', '#0F766E'), 'waiting': (STATUS['waiting']['text'], STATUS['waiting']['line']), 'danger': (STATUS['danger']['text'], STATUS['danger']['line'])}
    out = input_field(email).replace(f'color: {FAINT}', f'color: {INK}') if email else input_field('Email')
    if action: out = f'<div style="position: relative">{out}<span style="position: absolute; right: 8px; top: 8px">{btn(action, "outline", mode="light")}</span></div>'
    if not check: return out
    words, tn = EMAIL_CHECK[check]
    return (out.replace(f'border: 1.5px solid {PAGE["line"]}', f'border: 1.5px solid {tone[tn][1]}')
            + f'<span style="display: flex; align-items: center; gap: 6px; margin-top: -2px; {t("sub", tone[tn][0])}">'
            + (lu(I['check'], 14, 3) if check == 'match' else '') + words + '</span>')

def add_someone_sheet(where='members', crew='the crew', name='', email=None, check=None, member=False, done='', added=''):
    """The Add someone sheet, from the crew (Members, a new crew). name: the typed name. email: the typed email; the
    field is always open and required (D46, 21 Dec). check: an EMAIL_CHECK state under it. done: where Cancel or Done goes. added: the name of whoever was just added, until something is typed."""
    w = ADD_SOMEONE[where]; q = MODES['dark']['quiet']
    body = input_field(name).replace(f'color: {FAINT}', f'color: {INK}') if name else input_field('Name')
    if w['email']: body += email_field(email or '', check)
    if added and not name and not email: body += added_line(added)
    if w['hint']: body += f'<span style="{t("sub", q)}">{w["hint"]}</span>'
    # RULED (Zach, 1 Jan): the shared pair. Once somebody is added and both fields are empty, Cancel says Done.
    foot = action_pair('Add', 'Done' if added and not name and not email else 'Cancel', off=not (name and (email or not w['email'])))
    if done: foot = foot.replace('<span style="box-sizing: border-box', f'<a href="{done}" style="box-sizing: border-box', 1).replace('</span>', '</a>', 1)
    return sheet('Add to crew' if where in ('members', 'new_crew') else 'Add someone', body + f'<div style="margin-top: 6px">{foot}</div>', '')

def add_buttons():
    """RULED (Zach, 1 Jan): under the members, for an admin. Both 52px and dashed; Share link is as wide as its words."""
    share = btn(lu(icon('share'), 18) + 'Share link', 'add', 'full')
    return f'<div style="display: flex; gap: 10px">{btn("+ Add someone", "add", "full").replace("display: inline-flex", "display: flex; flex: 1", 1)}{share}</div>'

def share_link_sheet(menu=True, asking=False):
    """RULED (Zach, 1 Jan): the crew link, from Share link on Members. Share link opens the phone's own share menu. menu=False: the
    browser has none, so Copy link is the main button. Reset link is words under them, and asks in a confirm_card that takes their place. It holds no
    typing, so a tap outside closes it."""
    wide = lambda label, kind: btn(label, kind, 'full', mode='light').replace('display: inline-flex', 'display: flex', 1)
    return sheet('Share a link', f'<span style="{t("sub", MODES["light"]["quiet"])}">Anyone with this link can ask to join. An admin will let them in.</span>'
                 + (wide('Share link', 'settle') if menu else '') + wide('Copy link', 'outline' if menu else 'settle')
                 + (confirm_card('Reset the link?', 'The old one stops working.', 'Reset', tone='neutral') if asking else text_button('Reset link')), '')

# A MEMBERS LIST (Zach, 11 Dec, the crew's Members page in look D; a part since 20 Dec, when a trip's Crew tab took it
# too): a section label with a count, then one white card of rows. A trip's Crew tab is ONE list, ordered as today's
# CrewTab, in D21's words (Organizers, whoever started it first, then members; within each, on the app, then pending, then by name; no placeholders since D46):
# the avatar, the email and the invite line already tell them apart (Zach, 20 Dec). A row is the avatar (40px, its state: pending keeps
# the mail badge), the name with a role chip after it, one quiet line under (an email, invite_state, or travel), and a
# chevron: tap opens the person. Not a picker, so no ring.
def member_row(name, sub='', chip='', state=None, href='', first=False, arrow=True, mine=False):
    """sub: a plain line, or markup (invite_state). Every row in a crew or on a trip has an email (D46, 21 Dec): the
    placeholder row with its Add email link is retired. For someone who has joined it's the name on their own account, when that
    isn't what the crew calls them (Zach, 1 Jan). arrow=False is kept for any row with nothing to open.
    mine (RULED, Zach 1 Jan): your own row among others, in its place by name: "(you)" in sub and quiet after the name, before
    the chip, on MINE_FILL. A long name is cut short before "(you)" is."""
    q = MODES['light']['quiet']
    ch = (f'<span style="{t("label", "#F4F3EE")}; box-sizing: border-box; display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; background: {INK}">{chip}</span>') if chip else ''
    line = sub if sub.startswith('<') else (f'<span style="{t("sub", q)}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{sub}</span>' if sub else '')
    you = f'<span style="{t("sub", q)}; margin-left: -2px; flex-shrink: 0">(you)</span>' if mine else ''
    nm = (f'<span style="{t("rowTitle")}; display: flex; align-items: center; gap: 8px"><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{name}</span>{you}{ch}</span>') if chip or mine else f'<span style="{t("rowTitle")}">{name}</span>'
    row = (f'<div style="{"" if first else "border-top: 1px solid " + MODES["dark"]["ground"] + "; "}display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 12px; box-sizing: border-box{"; background: " + MINE_FILL if mine else ""}">'
           f'{avatar(name, size=40, state=state)}<span style="flex: 1; min-width: 0; display: flex; flex-direction: column">{nm}{line}</span>'
           + (f'<span style="color: {q}; display: inline-flex; flex-shrink: 0">{lu(icon("chevron-right"), 18)}</span>' if arrow else '') + '</div>')
    return f'<a href="{href}" style="display: block; text-decoration: none; color: inherit">{row}</a>' if href else row

def member_list(label, rows, right=''):
    """rows: member_row()s, the first with first=True."""
    return (f'<section style="display: flex; flex-direction: column; gap: 6px"><div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">'
            f'{section_label(label, "dark")}{right}</div><div style="border-radius: 14px; background: #FFFFFF; overflow: hidden">{"".join(rows)}</div></section>')

def invite_nudge(n, follow=False):
    """Today's Crew tab nudges (CrewTab.tsx; 18 Dec, Zach): someone added with an email waits as "pending invite" until
    you send the invites, so a batch can be checked first; once sent, anyone who hasn't joined gets the second nudge.
    On the crew's Members page and a trip's Crew tab (where today's CrewTab has them), never at game time (19 Dec). Each button opens a sheet with
    those people ticked, a Cancel, and Send to N (Zach, 1 Jan); Follow up has a note over them. Follow up counts who was emailed over a day ago. follow=False: "N people are ready to invite" + Send invites; True: "hasn't joined yet" + Follow up."""
    if follow:
        what, act = ('1 person hasn’t joined yet' if n == 1 else f'{n} people haven’t joined yet'), 'Follow up'
    else:
        what, act = ('1 person is ready to invite' if n == 1 else f'{n} people are ready to invite'), 'Send invites'
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 8px 6px 12px; box-sizing: border-box; border-radius: 12px; '
            f'background: {STATUS["waiting"]["wash"]}; box-shadow: inset 0 0 0 1px {STATUS["waiting"]["line"]}">'
            f'<span style="flex: 1; {t("bodyStrong", STATUS["waiting"]["text"])}">{what}</span>'
            f'<span style="display: inline-flex; align-items: center; min-height: 34px; padding: 0 12px; border-radius: 999px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {STATUS["waiting"]["line"]}; {t("chip")}">{act}</span></div>')

def invite_state(email, sent=None):
    """A person's line under their name while they have an email and no account (CrewRoster.tsx): the email, then
    "· pending invite" in Waiting until the invite is sent (it needs you), "· invited Dec 17" in Pen once it has (it doesn't)."""
    tail = (f'<span style="color: {PENP}">· invited {sent}</span>' if sent else f'<span style="color: {STATUS["waiting"]["text"]}">· pending invite</span>')
    return f'<span style="{t("sub", MODES["light"]["quiet"])}">{email} {tail}</span>'

def add_tile(label='Add', href=''):
    # Two short headers, each with one line under it (Zach, 19 Dec): "Crew members / Pick who is going to play." and
    # "Add names / If you need more names for the scoresheet, add them here and invite them to sign up later."
    # With no crew there is only "Add names / Add everyone who's playing."
    """The + at the end of a face grid (Zach, 19 Dec): adds a name to this game without leaving the page. A dashed
    circle the size of a face, so it reads as one more seat. Opens name_dialog. Laid out exactly as person_face (20 Dec):
    the circle 7px inside a 66px box, the label 3px under the box, so the + lines up with the faces beside it."""
    tag = 'a' if href else 'span'
    return (f'<{tag}{(" href=" + chr(34) + href + chr(34)) if href else ""} style="text-decoration: none; color: {INK}; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer">'
            f'<span style="width: 52px; height: 52px; margin: 7px; box-sizing: border-box; border-radius: 50%; border: 2px dashed #A5AAC0; display: flex; align-items: center; justify-content: center; '
            f'font-size: 26px; font-weight: 400; line-height: 1; color: {INK}">+</span><span style="{t("chip")}">{label}</span></{tag}>')

def fit_names(labels, width=314):
    """RULED (Zach, 27 Dec; 19 Dec before it): one look for every name in a sheet header. rowTitle's 16px and Archivo's
    normal width go down together, to 12px and width 75, until the longest fits its column. If one still doesn't, names
    wrap at a space, and an ellipsis comes last. width: the table less its 44px round column; estimated here, measured
    in the app (SheetNames). Returns (px, width %)."""
    n = max(len(labels), 1); longest = max([len(x) for x in labels] + [1]); col = width / n - 4
    for step in range(9):
        px, wide = 16 - step / 2, 100 - step * 25 / 8
        if longest * 0.58 * px * wide / 100 <= col: break
    return px, wide

def sheet_preview(names, partners=False):
    """Who's playing shows the real score sheet header it is about to start (Zach, 19 Dec): score_table's names over
    the Ink rule and two empty rounds, filled in the order people are picked. People go by their names, never "You"
    (Zach, 19 Dec). Partners read "Zach & Mom", one column a side, as Canasta was ruled; seats 1 and 2 against 3 and 4.
    Names narrow and shrink together until the longest fits (fit_names); a pair too long for one line wraps after its "&"
    ("Alexandra &" over "Bartholomew") before anything shrinks. Tap and hold a name to drag it to another slot; one
    line under the sheet says so. Not on golf."""
    q = MODES['dark']['quiet']
    two = False
    if partners:
        xs = (list(names) + ['—', '—', '—', '—'])[:4]
        pairs = [(xs[0], xs[1]), (xs[2], xs[3])]
        col = 314 / 2 - 12
        two = any(len(f'{a} & {b}') * 9.3 > col for a, b in pairs)
        if two:
            fs, fw = fit_names([x for a, b in pairs for x in (f'{a} &', b)], 314 * 2)
            labels = [f'<span>{a} &amp;</span><span>{b}</span>' for a, b in pairs]
        else:
            fs, fw = fit_names([f'{a} & {b}' for a, b in pairs])
            labels = [f'{a} &amp; {b}' for a, b in pairs]
    else:
        labels = list(names) or ['—']
        fs, fw = fit_names(labels)
    n = len(labels)
    cell = (f'display: flex; flex-direction: {"column" if two else "row"}; align-items: center; justify-content: center; min-width: 0; '
            f'white-space: nowrap; line-height: 1.2; {t("rowTitle")}; font-size: {fs}px; font-stretch: {fw}%')
    head = ''.join(f'<span style="{cell}">{x}</span>' for x in labels)
    return (f'<div style="display: flex; flex-direction: column; gap: 8px">'
            f'<div aria-label="Score sheet preview" style="border-radius: 12px; background: #FFFFFF; border: 1.5px solid {FLOAT_LINE}; overflow: hidden">'
            f'<div style="display: grid; grid-template-columns: 44px repeat({n}, minmax(0, 1fr)); min-height: 48px; padding: {"6px 0" if two else "0"}; box-sizing: border-box; border-bottom: 2px solid {INK}"><span></span>{head}</div>'
            f'<div style="height: 40px; border-bottom: 1px solid {MODES["dark"]["ground"]}; display: flex; align-items: center; {t("sub", q)}"><span style="width: 44px; text-align: center">1</span></div>'
            f'<div style="height: 40px; display: flex; align-items: center; {t("sub", q)}; opacity: .45"><span style="width: 44px; text-align: center">2</span></div></div>'
            f'<span style="{t("sub", q)}; text-align: center">Tap and hold a name to move it.</span></div>')

def name_dialog(value='', add='', cancel=''):
    """Asks for one name (Zach, 19 Dec): a small centered card, not a sheet, because it holds one field. Add puts
    them in the game, picked; Cancel closes. Used by add_tile at game time; the crew's Members page keeps its full
    add form (add_someone_sheet)."""
    q = MODES['dark']['quiet']
    field = input_field(value).replace(f'color: {FAINT}', f'color: {INK}') if value else input_field('Name')
    b_cancel = btn('Cancel', 'outline', 'full').replace('display: inline-flex', 'display: flex; flex: 1')
    b_add = btn('Add', 'settle', 'full').replace('display: inline-flex', 'display: flex; flex: 1')
    if cancel: b_cancel = b_cancel.replace('<span ', f'<a href="{cancel}" ', 1)[:-7] + '</a>'
    if add: b_add = b_add.replace('<span ', f'<a href="{add}" ', 1)[:-7] + '</a>'
    return (f'<div role="dialog" aria-label="Add a name" style="width: 320px; box-sizing: border-box; padding: 20px; border-radius: 20px; background: {FLOAT}; '
            f'box-shadow: 0 12px 40px rgba(16,18,31,.35); display: flex; flex-direction: column; gap: 14px">'
            f'<span style="{t("rowTitle")}">Add a name</span>{field}'
            f'<span style="display: flex; gap: 10px; text-decoration: none">{b_cancel}{b_add}</span></div>')

def kind_panel(kinds, going_out, going_out_choices, card_points, mode='dark'):
    """RULED (Zach, 6 Dec; drawn 3 Dec): Count by kind's entry panel, in place of the keypad (Canasta, Hand and Foot).
    kinds: (label, value each, count). A row per kind: the label and its value ("× 500"), the stepper, and the row's
    points right-aligned. Going out is a choice of chips. Card points is typed: tapping its box opens the keypad
    (it can be negative). Next settles the side's hand and moves to the next side. One panel width with the keypad."""
    m = MODES[mode]; q = m['quiet']
    def line(left, mid, right):
        return (f'<div style="display: grid; grid-template-columns: 1fr auto 64px; align-items: center; gap: 8px; min-height: 44px; border-bottom: 1px solid {m["ground"]}">'
                f'{left}{mid}<span style="text-align: right; {t("score")}; font-variant-numeric: tabular-nums">{right}</span></div>')
    lab = lambda a, b: f'<span style="display: flex; flex-direction: column"><span style="{t("bodyStrong")}">{a}</span><span style="{t("meta", q)}">{b}</span></span>'
    rows = ''.join(line(lab(a, f'× {v:,}'), stepper(n), f'{v * n:,}') for a, v, n in kinds)
    go_val = dict(going_out_choices)[going_out]
    chips = ''.join(choice(lbl, lbl == going_out) for lbl, _ in going_out_choices)
    rows += (f'<div style="display: flex; flex-direction: column; gap: 6px; padding: 8px 0; border-bottom: 1px solid {m["ground"]}">'
             f'<div style="display: flex; justify-content: space-between; align-items: center"><span style="{t("bodyStrong")}">Going out</span><span style="{t("score")}">{go_val:,}</span></div>'
             f'<div style="display: flex; gap: 6px; flex-wrap: wrap">{chips}</div></div>')
    box = f'<span style="min-width: 88px; height: 40px; padding: 0 12px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: flex-end; border: 1.5px solid {m["line"]}; background: #FFFFFF; box-sizing: border-box; {t("score")}; font-variant-numeric: tabular-nums">{num(card_points)}</span>'
    rows += line(lab('Card points', 'Melded minus left in hand'), box, num(card_points))
    return (f'<div style="width: 100%; max-width: {KEYPAD_W}px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px">'
            f'<div style="background: #FFFFFF; border: 1.5px solid {m["line"]}; border-radius: 12px; padding: 0 12px">{rows}</div>'
            f'{btn("Next", "settle", "full", mode).replace("display: inline-flex", "display: flex")}</div>')

# ================================================================ Parts drawn 4 Dec (competition setup and golf) =====
# Laid out on the style guide's page 8 for Zach to rule. Teams are TEAMS tuples: (name, fill, text on fill, tint).

# The name ladder, as the app has it (src/lib/nameLadder.ts): full name, then initial and surname, then the ellipsis.
_ADV = dict(a=.522, b=.603, c=.470, d=.603, e=.531, f=.345, g=.603, h=.582, i=.261, j=.261, k=.525, l=.261, m=.886, n=.583,
            o=.597, p=.603, q=.603, r=.370, s=.431, t=.361, u=.583, v=.507, w=.756, x=.501, y=.508, z=.464, A=.671, B=.604,
            C=.621, D=.717, E=.518, F=.502, G=.697, H=.735, I=.292, J=.396, K=.611, L=.489, M=.924, N=.767, O=.756, P=.584,
            Q=.756, R=.623, S=.544, T=.552, U=.703, V=.642, W=.966, X=.619, Y=.577, Z=.587)
_ADV.update({' ': .275, '.': .241, "'": .258, '-': .402, '’': .258})
def name_em(x): return sum(_ADV.get(ch, _ADV['n']) for ch in x)
def fit_name(x, cap_em):
    """The ladder's first step: a name that will not fit its slot becomes initial and surname. cap_em is the slot's
    width over the font size, less 2% (the app's way)."""
    if name_em(x) <= cap_em: return x
    ps = x.split()
    return x if len(ps) < 2 else f'{ps[0][0].upper()}. {ps[-1]}'

def hatch(color):
    """RULED (today's points cup, 6 Dec for the clinch bar): live points, not yet banked. Banked is solid, live hatched."""
    return f'repeating-linear-gradient(135deg, {color} 0 3px, transparent 3px 6px)'

def clinch_bar(fill_a, fill_b, share_a=0, share_b=0, mode='dark', proj_a=None, proj_b=None):
    """RULED (today's CompetitionHero; Zach, 6 Dec, P0-89): an 8px track in the band's raised shade; each team's share
    of the points in play fills from its own end; a fixed line at halfway, so crossing the middle is what shows the
    lead. While a game is live, the share it would add if today holds runs on past the fill as a hatch (proj_a/proj_b,
    the projected share). Under it, one status line in the sub role, band quiet: "First to 5 wins", "Team A has
    clinched · 1 game remains", "Final · Team A wins"."""
    m = MODES[mode]
    ext = lambda s, p, c: f'<span style="width: {(p - s) * 100}%; flex-shrink: 0; background: {hatch(c)}"></span>' if p and p > s else ''
    return (f'<div style="position: relative; height: 8px; border-radius: 4px; overflow: hidden; background: {m["band_raised"]}; display: flex">'
            f'<span style="width: {share_a * 100}%; flex-shrink: 0; background: {fill_a}"></span>{ext(share_a, proj_a, fill_a)}<span style="flex: 1"></span>'
            f'{ext(share_b, proj_b, fill_b)}<span style="width: {share_b * 100}%; flex-shrink: 0; background: {fill_b}"></span>'
            f'<span style="position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; transform: translateX(-50%); background: {m["band_text"]}"></span></div>')

def face(name, team=None, captain=False, size=52):
    """DRAWN (4 Dec): a team board's face, NOT a picker (picking people is person_face, ruled 18 Dec; this one said
    "the one way to pick people" until 20 Dec, two parts claiming one job). A team member's face is filled with the
    team's color (a solid fill means a team); someone not on a team is dashed; the captain wears a gold star."""
    name = _me(name)
    light = PAGE
    if team:
        star = (f'<span style="position: absolute; right: -3px; bottom: -3px; width: 20px; height: 20px; border-radius: 50%; background: {WON["fill"]}; '
                f'border: 2px solid {light["ground"]}; display: flex; align-items: center; justify-content: center; font-size: 11px; color: {INK}">★</span>') if captain else ''
        d = (f'<span style="position: relative; width: {size}px; height: {size}px; border-radius: 50%; background: {team[1]}; display: flex; align-items: center; '
             f'justify-content: center; {t("rowTitle", team[2])}; font-size: {int(size * .38)}px">{name[0]}{star}</span>')
    else:
        d = (f'<span style="width: {size}px; height: {size}px; border-radius: 50%; box-sizing: border-box; border: 2px dashed {FAINT}; background: #FFFFFF; '
             f'display: flex; align-items: center; justify-content: center; {t("rowTitle", light["quiet"])}; font-size: {int(size * .38)}px">{name[0]}</span>')
    return f'<span style="display: flex; flex-direction: column; align-items: center; gap: 6px">{d}<span style="{t("chip")}">{name}</span></span>'

def faces_grid(faces_html):
    return f'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px 4px">{"".join(faces_html)}</div>'

def captain_legend():
    """DRAWN (Zach, 4 Dec): the star's mini legend, top right of the Teams tab."""
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; {t("meta", MODES["light"]["quiet"])}"><span style="width: 16px; height: 16px; border-radius: 50%; '
            f'background: {WON["fill"]}; display: inline-flex; align-items: center; justify-content: center; font-size: 9px; color: {INK}">★</span>Captain</span>')

GRIP = ('<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/>'
        '<circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>')
def grip(size=20):
    """DRAWN (today's six-dot handle): drag to set an order. The roster in its captain's order; games in Reorder."""
    return f'<span style="color: {MODES["light"]["quiet"]}; display: inline-flex; flex-shrink: 0">{lu(GRIP, size)}</span>'

def player_rows(names, shut=()):
    """RULED (p-GameGear, Zach 27 Dec): behind the gear, a game's players in the order they sit. The grip moves one; tapping
    the name opens Remove, and renames a typed name. A row that opens has the quiet arrow on the right (Zach, 31 Dec). One
    with neither, in shut, isn't tappable (Zach, 29 Dec) and has none."""
    mono = lambda n: f'<span style="width: 28px; height: 28px; border-radius: 50%; background: {INK}; {t("chip", PAPER)}; display: inline-flex; align-items: center; justify-content: center">{n[0]}</span>'
    return ''.join(f'<div style="display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 12px 0 11px; border-bottom: 1px solid {_SG}">{grip(18)}{mono(n)}<span style="flex: 1; {t("rowTitle")}">{n}</span>{"" if n in shut else chevron()}</div>' for n in names)

def score_mark(score, par, size=22):
    """RULED (Zach, 4 Dec: shapes without color): how far from par, the printed-card way, in Ink. Eagle or better a
    double circle, birdie a circle, par plain, bogey a square, double bogey or worse a double square. The second line
    sits outside the shape so the number keeps its room. In the entry screen's box it is 30 wide, in the score role. par
    None: no course, so plain."""
    d = 0 if par is None else score - par
    base = f'display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; box-sizing: border-box; {t("score" if size >= 30 else "time")}'
    dbl = f'outline: 1.5px solid {INK}; outline-offset: 1.5px'
    if d <= -2: return f'<span style="{base}; border-radius: 50%; border: 1.5px solid {INK}; {dbl}">{score}</span>'
    if d == -1: return f'<span style="{base}; border-radius: 50%; border: 1.5px solid {INK}">{score}</span>'
    if d == 0: return f'<span style="{base}">{score}</span>'
    if d == 1: return f'<span style="{base}; border-radius: 3px; border: 1.5px solid {INK}">{score}</span>'
    return f'<span style="{base}; border-radius: 3px; border: 1.5px solid {INK}; {dbl}">{score}</span>'

def glorious_mark(n=''):
    """RULED (Zach, 4 Dec): a glorious hole on the scorecard, its number in an Ink diamond, inside the row's own height.
    Empty, it is the legend's symbol ("Worth double"). The hole selector keeps its ×2 tag (option B, ruled 4 Dec)."""
    return (f'<span style="position: relative; width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center; {t("chip")}; font-size: 12px">'
            f'<svg width="26" height="26" viewBox="0 0 26 26" style="position: absolute; inset: 0"><path d="M13 1.5 L24.5 13 L13 24.5 L1.5 13 Z" fill="none" stroke="{INK}" '
            f'stroke-width="1.5" stroke-linejoin="round"/></svg><span style="position: relative">{n}</span></span>')

HALVED = '#8A8FA3'   # a halved hole on the swing bar
def swing_bar(results, fill_a, fill_b, glorious=()):
    """DRAWN (4 Dec): one segment per hole, in the color of the team that won it; halved is faint, unplayed a line.
    A glorious hole's segment is twice as wide, because it is worth twice as much. A stack of cards carries the legend once."""
    segs = ''
    for h in range(1, 19):
        r = results[h - 1] if h - 1 < len(results) else None
        col = fill_a if r == 'a' else fill_b if r == 'b' else HALVED if r == 'h' else PAGE['line']
        segs += f'<span style="flex: {2 if h in glorious else 1}; height: 5px; border-radius: 3px; background: {col}"></span>'
    return f'<div style="display: flex; gap: 3px">{segs}</div>'

def match_card(n, names_a, names_b, results, team_a=None, team_b=None, pts='4 pts', final=None, tee=None, glorious=(16, 17, 18)):
    """DRAWN (4 Dec, tested as a stack of eight): names get each half; the status sits in the middle in the leading
    team's fill ("3 up / thru 15", "AS", "3&1 / Final", a tee time, or "— / Not started"); the leading side is tinted;
    each name carries its team's dot; names step down the ladder; the swing bar runs underneath. A margin's & is set in
    the system face, light and small, because Archivo's & reads as a digit.
    RULED without teams (p2-MatchHole, p2-MatchWon, p2-MatchDone, Zach 28 Dec): a round on its own has no team colors, no
    points and no bar. The side that leads gets the chosen tint and the status its Pen, whichever side it is; level says AS
    with no tint; a match that's won says Won over nothing left to play ("3&2 / Won")."""
    light = PAGE
    lead = 0
    for h, r in enumerate(results, 1):
        w = 2 if h in glorious else 1
        lead += w if r == 'a' else -w if r == 'b' else 0
    thru = len(results); leader = 'a' if lead > 0 else 'b' if lead < 0 else None
    if final: big, small = final, 'Final' if team_a else 'Won'
    elif not thru: big, small = (tee, 'Tee time') if tee else ('—', 'Not started')
    else: big, small = (f'{abs(lead)} up' if lead else 'AS'), f'thru {thru}'
    team = team_a if leader == 'a' else team_b if leader == 'b' else None
    fill = team[1] if team else light['raised']; fg = team[2] if team else INK; sub_c = team[2] if team else light['quiet']
    if leader and not team: fill, fg, sub_c = PENP, '#FFFFFF', '#FFFFFF'
    if '&' in big:
        x, y = big.split('&')
        big = f'{x}<span style="{SYS}; font-weight: 400; font-size: 0.72em; margin: 0 2px; position: relative; top: -1px">&amp;</span>{y}'
    center = (f'<span style="width: 68px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; background: {fill}">'
              f'<span style="{t("score", fg)}; text-transform: uppercase; white-space: nowrap">{big}</span><span style="{t("meta", sub_c)}; opacity: {0.85 if team else 1}">{small}</span></span>')
    cap = (149 - 24 - 14) / 15 * 0.98
    def names(ns, tm, align):
        d = f'<span style="width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: {tm[1]}"></span>' if tm else ''
        out = ''
        for x in ns:
            nm = f'<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {t("bodyStrong")}">{fit_name(x, cap)}</span>'
            out += (f'<span style="display: flex; align-items: center; gap: 6px; justify-content: {"flex-end" if align == "right" else "flex-start"}; line-height: 1.3">'
                    f'{(nm + d) if align == "right" else (d + nm)}</span>')
        return out
    def side(ns, tm, on, align):
        return (f'<span style="flex: 1; min-width: 0; padding: 8px 12px; display: flex; flex-direction: column; justify-content: center; gap: 2px; '
                f'background: {(tm[3] if tm else CHOSEN_FILL) if on else "#FFFFFF"}">{names(ns, tm, align)}</span>')
    halves = f'{side(names_a, team_a, leader == "a", "right")}{center}{side(names_b, team_b, leader == "b", "left")}'
    if not team_a: return f'<div style="display: flex; min-height: 64px; border-radius: 12px; overflow: hidden; background: #FFFFFF; border: 1.5px solid {light["line"]}">{halves}</div>'
    return (f'<div style="border-radius: 12px; overflow: hidden; background: #FFFFFF; border: 1.5px solid {light["line"]}">'
            f'<div style="display: flex; justify-content: space-between; padding: 8px 12px 6px; {t("label", light["quiet"])}"><span>Match {n}</span><span>{pts}</span></div>'
            f'<div style="display: flex; min-height: 60px; border-top: 1px solid {light["ground"]}; border-bottom: 1px solid {light["ground"]}">'
            f'{halves}</div>'
            f'<div style="padding: 8px 12px 10px">{swing_bar(results, team_a[1], team_b[1], glorious)}</div></div>')

def outcome_row(names=None, team=None, chosen=False, dim=False, nobody='Halved', right=''):
    """DRAWN (after today's OutcomeChoiceRow, 4 Dec): hole outcome entry. A side (team avatars and names) or, with no
    names, Halved (the = glyph). Chosen: the team's tint and a ring in its color, a filled check; the others dim.
    RULED without teams (p2-MatchHole, p2-Skins, Zach 28 Dec): the players' own faces, and the chosen tint with a Pen ring.
    Skins lists each player, with what they have so far at the right ("2 skins"), and Tied. Tapping the chosen row again
    clears the hole."""
    light = PAGE
    if names is None:
        lead = (f'<span style="width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; '
                f'background: {light["raised"]}; {t("score")}">=</span>')
        label = f'<span style="{t("rowTitle")}">{nobody}</span>'; tint, ring = CHOSEN_FILL, PENP
    else:
        av = lambda x: avatar(x, size=26) if not team else (f'<span style="width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; background: {team[1]}; display: inline-flex; align-items: center; justify-content: center; '
                        f'{t("chip", team[2])}">{x[0]}</span>')
        lead = '<span style="display: flex; flex-direction: column; gap: 4px">' + ''.join(av(x) for x in names) + '</span>'
        label = ('<span style="display: flex; flex-direction: column; gap: 4px; min-width: 0">' + ''.join(
            f'<span style="height: 26px; display: flex; align-items: center; {t("rowTitle")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{fit_name(x, 11.0)}</span>' for x in names) + '</span>')
        tint, ring = (team[3], team[1]) if team else (CHOSEN_FILL, PENP)
    chk = (f'<span style="width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; background: {ring}; color: #FFFFFF">{lu(I["check"], 16, 3)}</span>'
           if chosen else f'<span style="width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; box-shadow: inset 0 0 0 2px {light["line"]}"></span>')
    look = f'background: {tint}; box-shadow: inset 0 0 0 2px {ring}' if chosen else f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {light["line"]}'
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 10px 14px; box-sizing: border-box; border-radius: 12px; {look}; opacity: {0.55 if dim else 1}">'
            f'{lead}<span style="flex: 1; min-width: 0">{label}</span>{f"<span style={chr(34)}{t("sub", light["quiet"])}{chr(34)}>{right}</span>" if right else ""}{chk}</div>')

def skins_line(title, sub=''):
    """RULED (p2-Skins, p2-SkinsWon, p2-SkinsLastTied, Zach 28 Dec): above skins' rows, what this hole is worth ("Hole 7 is worth
    1 skin") and, when a tie carried over, which ("Holes 5 and 6 were tied, so their skins carried over.")."""
    more = f'<span style="{t("sub", PAGE["quiet"])}">{sub}</span>' if sub else ''
    return (f'<div role="status" style="display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}">'
            f'<span style="{t("rowTitle")}">{title}</span>{more}</div>')

def places_list(rows):
    """RULED (p2-GolfDone, p2-SkinsDone, d2-GolfDone, Zach 28 Dec): a finished round, best first. rows: (place, name, note, score).
    A rosette for the first three, a boxed number after; ties share a place, and no place for someone who didn't finish.
    note is to par (none without a course); score is strokes, points in Stableford, or skins."""
    def spot(n):
        if n is None: return ''
        if n <= 3: return place_ribbon(n)
        return f'<span style="width: 22px; height: 22px; box-sizing: border-box; border: 1.5px solid {PAGE["quiet"]}; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; {t("label", PAGE["quiet"])}">{n}</span>'
    row = lambda r, last: (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 12px; {"" if last else "border-bottom: 1px solid " + PAGE["ground"]}">'
                           f'<span style="width: 26px; display: flex; justify-content: center">{spot(r[0])}</span>{avatar(r[1])}<span style="flex: 1; min-width: 0; {t("rowTitle")}">{r[1]}</span>'
                           f'<span style="{t("sub", PAGE["quiet"])}">{r[2]}</span><span style="min-width: 34px; text-align: right; {t("score")}">{r[3]}</span></div>')
    return (f'<div style="border-radius: 12px; overflow: hidden; background: #FFFFFF; border: 1.5px solid {PAGE["line"]}">'
            f'{"".join(row(r, i == len(rows) - 1) for i, r in enumerate(rows))}</div>')


def swing_legend(fill_a, fill_b):
    light = PAGE
    seg = lambda c: f'<span style="width: 18px; height: 5px; border-radius: 3px; background: {c}"></span>'
    return (f'<div style="display: flex; align-items: center; gap: 14px; {t("meta", light["quiet"])}">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">{seg(fill_a)}{seg(fill_b)}Won the hole</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">{seg(HALVED)}Halved</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">{seg(light["line"])}To play</span></div>')

def side_score_row(names, team=None, score=None, chosen=False):
    """DRAWN (Zach, 4 Dec: 2v2 by strokes is one score per side): a side entered as ONE score for the hole, its best
    ball. Team avatars stacked, names by the ladder; the cell is blank, chosen (Pen) or filled. RULED without teams
    (p2-MatchScore, Zach 28 Dec): the players' own faces."""
    light = PAGE
    if chosen: c = f'<span style="width: 48px; height: 44px; border-radius: 10px; background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}"></span>'
    elif score is None: c = f'<span style="width: 48px; height: 44px; border-radius: 10px; background: {light["ground"]}; box-shadow: inset 0 0 0 1.5px {light["line"]}"></span>'
    else: c = f'<span style="width: 48px; height: 44px; display: inline-flex; align-items: center; justify-content: center; {t("score")}">{score}</span>'
    av = lambda x: avatar(x, size=26) if not team else (f'<span style="width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; background: {team[1]}; display: inline-flex; align-items: center; justify-content: center; '
                    f'{t("chip", team[2])}">{x[0]}</span>')
    faces = '<span style="display: flex; flex-direction: column; gap: 4px">' + ''.join(av(x) for x in names) + '</span>'
    label = '<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">' + ''.join(
        f'<span style="height: 26px; display: flex; align-items: center; {t("rowTitle")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{fit_name(x, 11.0)}</span>' for x in names) + '</span>'
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 76px; padding: 0 12px; background: #FFFFFF; border-bottom: 1px solid {light["ground"]}">'
            f'{faces}{label}{c}</div>')

REORDER = '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>'
def reorder_button(on=False):
    """DRAWN (today's Reorder toggle, thread 2dec52ab; made quiet, thread 040eaed7): all it does is show the grips, so
    it's a quiet text action at the right end of the list's first section label, not a button beside Add. Off: the
    arrows and Reorder in Quiet. On: Done in Pen, bold, the way out. For organizers once there are two games; each row
    gets the grip and moves within its section; one order for the whole board."""
    col = PENP if on else MODES['light']['quiet']
    icon = '' if on else lu(REORDER, 15)
    return (f'<span style="flex-shrink: 0; display: inline-flex; align-items: center; gap: 5px; min-height: 32px; padding: 0 2px; {t("chip", col)}">'
            f'{icon}{"Done" if on else "Reorder"}</span>')

def list_head(label, right=''):
    """A section label with a quiet action at its right end (Reorder)."""
    return f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">{section_label(label)}{right}</div>'

# ---------------------------------------------------------------- game settings (P0-101, 4-6 Dec) ------------
# Today's game settings page (src/components/games/GameSettingsPage.tsx) in look D, with the tee times and match
# builder Zach ruled on 4-6 Dec. Boards: canvas page "Competition setup · 4 Dec", rows 3, 4 and 6. Values are as drawn:
# rows edge in Line (light), separators in the page ground (dark mode), tiles on Raised (light).
_SL, _SG, _SR = PAGE['line'], MODES['dark']['ground'], PAGE['raised']
GRIPV = ('<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/>'
         '<circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>')
SCROLL = ('<path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/>'
          '<path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>')   # lucide scroll-text
TABLE2 = icon('table-2')
GEAR = icon('settings')
CHEV_R, CHEV_D, CHEV_U = icon('chevron-right'), icon('chevron-down'), icon('chevron-up')

icon_of = icon   # for a part whose own argument is called icon

def chevron(direction='right'):
    """A row's quiet affordance: right opens something, down/up opens or closes the row in place."""
    p = {'right': CHEV_R, 'down': CHEV_D, 'up': CHEV_U}[direction]
    return f'<span style="color: {MODES["light"]["quiet"]}; display: inline-flex; flex-shrink: 0">{lu(p, 18)}</span>'

def settings_zone(label, danger=False):
    """RULED (today's page, 4 Dec): a section of the settings page. The label role, then a hairline to the edge.
    Sections in order: Game management, (Game setup card), Itinerary (in a trip), Player management, Danger zone."""
    col = STATUS['danger']['text'] if danger else MODES['light']['quiet']
    return (f'<div style="display: flex; align-items: center; gap: 10px; margin-top: 6px"><span style="{t("label", col)}">{label}</span>'
            f'<span style="flex: 1; height: 1px; background: {_SL}"></span></div>')

def settings_row(icon, title, sub, right='', body='', dashed=False, tone=None, locked=False):
    """RULED (today's settings rows, 4 Dec): a white card, a 38px tile with the lucide icon, the title, a sub line, and
    a right side (a chevron, a stepper, a switch). body opens beneath it, flat, ruled off.
    dashed: the row still needs something; its sub line carries the next step in Pen, bold (today's empty row). That is
    how the page says what is missing; the Game setup card carries no warning of its own.
    tone: 'waiting' (Reset rows), 'danger' (Delete game), 'done' (Finish, Pen wash).
    locked (Zach, 29 Dec): it can't be changed as things are. A lock where the arrow was, read out as "locked", and the rest of
    the row unchanged; settings_locked under the section's last row says why."""
    if locked:
        right = f'<span style="color: {MODES["light"]["quiet"]}; display: inline-flex; flex-shrink: 0">{lu(icon_of("lock"), 18)}</span>'
    edge = f'border: 1.5px dashed {FAINT}' if dashed else f'box-shadow: inset 0 0 0 1.5px {_SL}'
    tb, tf, tt = _SR, INK, INK
    if tone in ('waiting', 'danger'):
        tb, tf, tt = STATUS[tone]['wash'], STATUS[tone]['text'], STATUS[tone]['text']
    elif tone == 'done':
        tb, tf = CHOSEN_FILL, PENP
    s = sub if sub.startswith('<') else f'<span style="{t("sub", MODES["light"]["quiet"])}">{sub}</span>'
    return (f'<div style="border-radius: 14px; background: #FFFFFF; {edge}; overflow: hidden">'
            f'<div style="display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 10px 12px 10px 14px; box-sizing: border-box">'
            f'<span style="width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0; background: {tb}; color: {tf}; display: inline-flex; align-items: center; justify-content: center">{lu(icon, 18)}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px"><span style="{t("rowTitle", tt)}">{title}</span>{s}</span>{right}</div>'
            + (f'<div style="border-top: 1px solid {_SG}">{body}</div>' if body else '') + '</div>')

def settings_locked(text='Locked while there are scores. Reset scores to change.'):
    """RULED (Zach, 29 Dec): one quiet line with a small lock under a section's last row, only while something in it is locked."""
    q = MODES['light']['quiet']
    return f'<div style="display: flex; align-items: center; gap: 6px; padding: 0 4px; color: {q}">{lu(icon_of("lock"), 14)}<span style="{t("sub", q)}">{text}</span></div>'

def special_rules_row(text=None):
    """RULED (Zach, 6 Dec): the organizer's place to share anything, optional, so not a standing text box. A row in Game
    management. Empty it is instructional; written, it shows the first line. Opens today's rules sheet, the same one the
    game bar's rules icon opens for everyone. "Rules of the day" is renamed Special rules everywhere (display string)."""
    q = MODES['light']['quiet']
    sub = (f'<span style="display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; {t("sub", q)}">{text}</span>' if text else 'Share anything you want')
    return settings_row(SCROLL, f'Special rules <span style="font-weight: 400; color: {q}">(optional)</span>', sub, chevron())

def switch(on=True):
    """DRAWN (6 Dec): an on/off switch, Pen when on. Used where a thing is either in play or not (a modifier, Show on
    the itinerary). Saves with the page. Approved (Zach, 14 Dec) for "Send Dad an invite" on the person sheet, where D27
    had named a checkbox: a yes/no that goes out on Save is a switch, so the guide has no checkbox."""
    return (f'<span aria-hidden="true" style="width: 44px; height: 26px; border-radius: 13px; position: relative; flex-shrink: 0; background: {PEN if on else MODES["dark"]["line"]}">'
            f'<span style="position: absolute; top: 3px; left: {21 if on else 3}px; width: 20px; height: 20px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 1px 2px rgba(16,18,31,.25)"></span></span>')

RADIO = ('<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/>'
         '<path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>')
def setup_row(label, value):
    """A row inside the Game setup card: the choice and its current value (How a hole is won · Tap the winner)."""
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 12px 0 64px; border-top: 1px solid {_SG}">'
            f'<span style="flex: 1; {t("rowTitle")}; font-size: 15px">{label}</span><span style="{t("body", MODES["light"]["quiet"])}; text-align: right">{value}</span>{chevron()}</div>')

def game_setup_card(stage='setting', rows=()):
    """RULED (Zach, thread 5bb09f6e, 4 Dec): what can't change once a game is played lives in one card: how a hole is
    won and the modifiers (golf). It names the stage in the game list's words, Setting up or Ready for play, never
    "Live" (that is a game in progress) and never "Not live". It ends in one button, Ready for play, faint until every
    required row on the page is filled ('blocked'); ready, a check and a quiet Back to setting up.
    stage: 'setting' | 'blocked' | 'ready'."""
    q = MODES['light']['quiet']
    sub = (f'<span style="display: inline-flex; align-items: center; gap: 4px; {t("chip", PENP)}">{lu(I["check"], 14, 3)}Ready for play</span>'
           if stage == 'ready' else f'<span style="{t("sub", q)}">Setting up</span>')
    if stage == 'ready':
        foot = f'<div style="display: flex; justify-content: flex-end; padding: 12px 14px; border-top: 1px solid {_SG}"><span style="{t("chip", q)}">Back to setting up</span></div>'
    else:
        b = btn('Ready for play', 'settle', 'full').replace('display: inline-flex', 'display: flex')
        if stage == 'blocked':
            b = b.replace(f'background: {PEN}', f'background: {_SR}').replace(f'color: {INK}', f'color: {FAINT}')
        foot = f'<div style="padding: 12px 14px 14px; border-top: 1px solid {_SG}">{b}</div>'
    return settings_row(RADIO, 'Game setup', sub, body=''.join(setup_row(l, v) for l, v in rows) + foot)

def modifier_card(title, desc, on, setting=''):
    """RULED (Zach, thread def387e8, 6 Dec): the Modifiers sheet is a list of these, each with its switch, so several
    stack. A modifier is named by its effect (Last holes count double), never a house name (Glorious). Its own setting
    sits inside its card under a dashed Pen rule, so it reads as part of that modifier, not a second one.
    Only Last holes count double exists in code; Moving tee boxes and Sabotage are drawn for later (Later-19)."""
    knob = (f'<div style="display: flex; align-items: center; gap: 10px; margin: 2px 0 0; padding: 10px 0 2px; border-top: 1px dashed {PENP}">{setting}</div>' if on and setting else '')
    return (f'<div style="border-radius: 12px; background: {CHOSEN_FILL if on else "#FFFFFF"}; box-shadow: inset 0 0 0 1.5px {PENP if on else _SL}; padding: 12px 14px">'
            f'<div style="display: flex; align-items: flex-start; gap: 12px">'
            f'<span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span style="{t("rowTitle")}">{title}</span>'
            f'<span style="{t("sub", MODES["light"]["quiet"])}">{desc}</span></span>{switch(on)}</div>{knob}</div>')

def confirm_card(question, line='', action='Remove', tone='danger', keep='Cancel', problem=''):
    """RULED (Zach, 6 Dec, today's in-place delete confirm): a destructive action asks in place, where it was tapped,
    not in a dialog. The question names the thing; one line only when something else moves with it ("Match 3 moves to
    8:30."). Cancel, then the action filled in danger.
    tone='neutral' (RULED, Zach 15 Dec): leaving a crew is not a warning, it's someone who doesn't want to be in it
    any more. The same card in white on the card line, the action filled in Pen. Danger stays for what deletes or
    removes someone, and for the one real warning, the last admin trying to leave.
    keep (Zach, 30 Dec): the way out, where Cancel would be read two ways: "Keep correcting", when Cancel is what was tapped.
    problem: it was tried and didn't happen, "Couldn't undo the changes. Try again." The card stays."""
    D = STATUS['danger']
    small = 'height: 40px; padding: 0 16px; border-radius: 10px; display: inline-flex; align-items: center; box-sizing: border-box; ' + t('button')
    if tone == 'neutral':
        box, act = f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {_SL}', f'background: {PEN}; color: {INK}'
    else:
        box, act = f'background: {D["wash"]}; box-shadow: inset 0 0 0 1.5px {D["line"]}55', f'background: {D["line"]}; color: #FFFFFF'
    return (f'<div style="padding: 14px; border-radius: 14px; {box}; display: flex; flex-direction: column; gap: 10px">'
            f'<span style="{t("rowTitle")}">{question}</span>' + (f'<span style="{t("body", MODES["light"]["quiet"])}">{line}</span>' if line else '')
            + (f'<span style="{t("sub", D["text"])}">{problem}</span>' if problem else '')
            + f'<div style="display: flex; justify-content: flex-end; gap: 8px"><span style="{small}; border: 1.5px solid {_SL}; background: #FFFFFF">{keep}</span>'
              f'<span style="{small}; {act}">{action}</span></div></div>')

def match_name(name, team, align='left', strokes=None):
    """RULED (Zach, thread 703dbec1 and 3399d689): a player in a match row is a name and their team's dot (the avatar
    rule: no other color says the team here). Strokes read like a spread: "+2" with the side that gets them, beside its
    first name; an even match shows nothing. An empty slot is the next step, in Pen."""
    if not name:
        return f'<span style="{t("bodyStrong", PENP)}; font-size: 14px; white-space: nowrap">Pick a player</span>'
    d = f'<span style="width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: {team[1]}"></span>'
    x = f'<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {t("bodyStrong")}">{fit_name(name, 7.2)}</span>'
    sp = (f'<span style="flex-shrink: 0; height: 18px; padding: 0 5px; border-radius: 5px; background: {_SR}; display: inline-flex; align-items: center; '
          f'{t("label", INK)}; font-size: 10px">+{strokes}</span>') if strokes else ''   # art exception (TYPOGRAPHY section 3, Zach 20 Dec): the strokes chip at 10px
    return (f'<span style="display: flex; align-items: center; gap: 6px; min-width: 0; justify-content: {"flex-end" if align == "right" else "flex-start"}">'
            f'{(sp + x + d) if align == "right" else (d + x + sp)}</span>')

def tee_match_row(n, side_a, side_b, team_a, team_b, strokes=None, grip=True):
    """RULED (Zach, threads 703dbec1, 3399d689, 4-6 Dec): one match in a tee time (named apart from the style guide's
    own match_row, the P0-98 team-name specimen). The grip on the left (drag to another
    tee time; numbers follow the order), the two sides around "vs", the match number over 1V1 / 2V2 on the right. No ×:
    Remove match lives in the match builder, so a match set up over several steps can't go with one stray tap.
    side_a / side_b: a name, or a list of two for doubles. strokes: ('a' | 'b', n) or None."""
    q = MODES['light']['quiet']
    dbl = isinstance(side_a, list)
    def side(names, team, al, key):
        names = names if isinstance(names, list) else [names]
        return ('<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px">'
                + ''.join(match_name(x, team, al, strokes[1] if strokes and k == 0 and strokes[0] == key else None) for k, x in enumerate(names)) + '</span>')
    numcol = (f'<span style="width: 26px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center"><span style="{t("label", INK)}">{n}</span>'
              f'<span style="{t("label", q)}; font-size: 9px">{"2V2" if dbl else "1V1"}</span></span>')   # art exception (TYPOGRAPHY section 3, Zach 20 Dec): the format tag at 9px
    g = f'<span style="width: 22px; flex-shrink: 0; color: {q}; display: inline-flex; justify-content: center">{lu(GRIPV, 16)}</span>' if grip else '<span style="width: 6px"></span>'
    return (f'<div style="display: flex; align-items: center; gap: 6px; min-height: {64 if dbl else 48}px; padding: 6px 6px 6px 4px; box-sizing: border-box; border-top: 1px solid {_SG}">'
            f'{g}{side(side_a, team_a, "right", "a")}<span style="flex-shrink: 0; padding: 0 4px; {t("meta", q)}">vs</span>{side(side_b, team_b, "left", "b")}{numcol}</div>')

def tee_section(time, rows, meta, add_label='+ Add match'):
    """RULED (P0-101, Zach, threads 50297d2f, 703dbec1, 558da048): a golf game's tee times are headed sections inside
    its one Matches (or Groupings) card, no panels inside panels. The time (tap the pencil: change it, or Remove tee
    time, which moves its matches to the nearest tee time, the earlier on a tie), a count, and + Add match (or + Add
    player for stroke play). Not capped at four. "No tee time" is one of these, shown only while it holds matches."""
    q = MODES['light']['quiet']
    head = (f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 14px 8px; border-top: 1px solid {_SL}">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="{t("time")}; font-size: 20px">{time}</span>'
            f'<span style="color: {q}; display: inline-flex">{lu(I["pencil"], 14)}</span></span>'
            f'<span style="flex: 1; {t("meta", q)}">{meta}</span><span style="{t("chip", PENP)}">{add_label}</span></div>')
    return head + rows

def handicap_section(name_a, team_a, name_b, team_b, receiving, strokes, holes_line):
    """RULED (Zach, thread 3399d689, 6 Dec): a match's handicap lives in its match builder, shown once both sides are
    filled, because strokes in a match only mean something against the player across from you. Who gets strokes (side ·
    Even · side), how many, and the holes they fall on from the course's stroke index. Match play has no separate
    Handicaps row; stroke play keeps its panel. receiving: 'a' | 'b' | None (even)."""
    def opt(label, team, on):
        d = f'<span style="width: 8px; height: 8px; border-radius: 50%; background: {team[1]}"></span>' if team else ''
        look = f'background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 1.5px {PENP}' if on else f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {_SL}'
        return (f'<span style="flex: 1; min-width: 0; height: 44px; border-radius: 10px; {look}; display: inline-flex; align-items: center; justify-content: center; gap: 6px; '
                f'{t("chip")}; font-size: 14px">{d}{label}</span>')
    return (section_label('Handicap')
            + f'<div style="display: flex; gap: 6px">{opt(name_a, team_a, receiving == "a")}{opt("Even", None, receiving is None)}{opt(name_b, team_b, receiving == "b")}</div>'
            + (f'<div style="border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {_SL}; padding: 8px 10px 8px 14px; display: flex; align-items: center; gap: 10px">'
               f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("rowTitle")}">Strokes</span>'
               f'<span style="{t("sub", MODES["light"]["quiet"])}">{holes_line}</span></span>{stepper(strokes)}</div>' if receiving else ''))

def game_bar(name, organizer=True, crew=None, strip=None):
    """RULED (Zach, 6 Dec): a game has no tabs, anywhere. It has two places, the scores and its settings, so the bar is
    today's (GameChromeActions): back, the name, then Special rules (for everyone), the settings gear (organizers and
    the delegate) and, for a game on its own, the crew dot (1 Dec: tap to set the crew; dashed with none). A player
    who isn't running the game sees only Special rules. Golf's scorecard is not here: it opens from the hole strip.
    crew: (color, emoji) for a game on its own, None in a competition (the cup's strip says where you are)."""
    ic = lambda p: f'<span style="width: 36px; height: 40px; display: inline-flex; align-items: center; justify-content: center; color: {PAPER}">{lu(p, 20)}</span>'
    right = ic(SCROLL) + (ic(GEAR) if organizer else '')
    if crew and organizer:
        right += f'<span style="padding: 0 4px 0 6px; display: inline-flex">{dot(crew[0], crew[1], 30)}</span>'
    return header_band('dark', title=name, strip=strip, right=f'<span style="display: inline-flex; align-items: center">{right}</span>')

def hole_strip(hole, par, yds, hdcp, glorious=False):
    """RULED (Zach, 6 Dec): the hole selector, ‹ HOLE n › with par, yards and stroke index. Its middle is the scorecard
    button: the scorecard icon sits left of HOLE n and tapping the middle opens the scorecard; the arrows move between
    holes. A glorious hole carries the ×2 tag (option B, 4 Dec). par None: no course, so no line under it."""
    m = MODES['dark']
    about = '' if par is None else f'<span style="{t("meta", MODES["light"]["quiet"])}">Par {par} · {yds} yds · Hdcp {hdcp}</span>'
    arrow = lambda flip: (f'<span style="width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; '
                          f'border: 1.5px solid {m["line"]}; background: #FFFFFF; color: {INK}; transform: {"scaleX(-1)" if flip else "none"}">{lu(I["back"], 18, 2.4)}</span>')
    tag = (f'<span style="display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 6px; background: {INK}; {t("label", PAPER)}">×2</span>' if glorious else '')
    return (f'<div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 16px 6px">{arrow(False)}'
            f'<span style="display: flex; flex-direction: column; align-items: center; gap: 2px"><span style="display: inline-flex; align-items: center; gap: 6px">'
            f'<span style="display: inline-flex; color: {INK}">{lu(TABLE2, 16)}</span><span style="{t("day")}">Hole {hole}</span>{tag}</span>'
            f'{about}</span>{arrow(True)}</div>')

def hole_segments(done, holes=18):
    """RULED (p2-GolfScore, Zach 27 Dec): under the hole strip, a segment for each hole: played, the one on screen, to play."""
    seg = lambda n: HALVED if n < done else PENP if n == done else PAGE['line']
    return f'<div style="display: flex; gap: 3px; padding: 0 16px">{"".join(f"""<span style="flex: 1; height: 4px; border-radius: 2px; background: {seg(n)}"></span>""" for n in range(holes))}</div>'

def golf_player_row(name, about, total, score=None, par=None, on=False, last=False):
    """RULED (p2-GolfScore, p2-GolfScoreNoCourse, d2-GolfScore, Zach 27 Dec): a player on one hole. Their face, name and "thru 7";
    their own number so far (to par, points in Stableford, total strokes with no course), in Ink; and the box that takes this
    hole's score, with its score mark. on: the keypad is on them. The rows sit in one card."""
    look = f'background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}' if on else f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}'
    return (f'<div style="display: flex; align-items: center; gap: 10px; height: 60px; padding: 0 12px; {"" if last else "border-bottom: 1px solid " + PAGE["ground"]}">{avatar(name)}'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{name}</span><span style="{t("meta", PAGE["quiet"])}">{about}</span></span>'
            f'<span style="min-width: 40px; text-align: right; {t("score")}">{total}</span>'
            f'<span style="width: 52px; height: 46px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; {look}">{"" if score is None else score_mark(score, par, 30)}</span></div>')

def course_row(name='', about=''):
    """RULED (p2-GolfHow, p2-GolfHowNoCourse, Zach 27 Dec): the course a round is on, with Change; without one, the way to pick it.
    Change also goes back to no course."""
    right = f'<span style="{t("rowTitle", PENP)}">Change</span>' if name else f'<span style="color: {PAGE["quiet"]}; display: inline-flex">{lu(icon("chevron-right"), 18)}</span>'
    return (f'<div style="min-height: 60px; padding: 0 14px 0 10px; border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}; display: flex; align-items: center; gap: 12px">'
            f'<span style="width: 40px; height: 40px; border-radius: 10px; background: #C2DEC9; display: inline-flex; align-items: center; justify-content: center">{lu(icon("flag"), 19)}</span>'
            f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{name or "Pick a course"}</span>'
            f'<span style="{t("sub", PAGE["quiet"])}">{about or "For par, handicaps and Stableford."}</span></span>{right}</div>')

HASH = '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>'
def total_points_row(label, value, count, customize=False):
    """RULED (Zach, threads 29f24b21 and 558da048): today's Total Points row. The title, the derived readout under it
    ("Points per match: 2"), the stepper. With no matches yet there is no readout. Match play adds Customize under the
    readout: it opens per-match decimal boxes on the match rows themselves (no grip), with Split evenly to go back."""
    q = MODES['light']['quiet']
    if value is None:
        sub = '<span></span>'
    else:
        cust = f'<span style="{t("chip", PENP)}; margin-top: 2px">Customize</span>' if customize else ''
        sub = f'<span style="display: flex; flex-direction: column"><span style="{t("sub", q)}">{label}: <b style="color: {PENP}">{value}</b></span>{cust}</span>'
    return settings_row(HASH, 'Total Points', sub, stepper(count))


# ---------------------------------------------------------------- the cup board (P0-89, Zach, 6 Dec) ---------------
# Today's trophy, clinch bar, projections and finished-game rows (CompetitionHero, ClinchCelebration, CupTrophy,
# PointsHeroTiers, StandingsRows, PlaceRibbon, GameRow's CompletedRow) in look D. Boards: canvas page "Competition
# setup · 4 Dec", row P0-89.
import math as _math
_CUP_TSX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'src', 'components', 'competition', 'CupTrophy.tsx')
def _bill_path():
    try:
        return _re.search(r'const BILL_SWING_PATH =\s*(["`\'])(.*?)\1', open(_CUP_TSX).read(), _re.S).group(2)
    except (OSError, AttributeError):
        return ''
BILL = _bill_path()   # the engraved golfer, read from the app's own CupTrophy so the two can't drift

def cup_trophy(w=250, opacity=0.17, tint=None):
    """RULED (Zach, 6 Dec): today's CupTrophy, Bill engraved and all (a golfer template; a choice of engravings is
    Later-21). opacity 0.17 at rest; 0.3 tinted once 1st is clinched, in either kind of cup (Zach, 7 Dec: a
    head-to-head clinch tints it too); 0.42 lit at Final. tint is the
    winner's color, mixed into the gold as today."""
    mix = lambda gold, pct: f'color-mix(in srgb, {tint} {pct}%, {gold})' if tint else gold
    f, u = 19 / 92, ('l' if tint else 'r') + str(int(opacity * 100))
    bs, bx, by = 82.5 / 1870, 150 - 354.2 * 82.5 / 1870, 159.1 - 82.5 / 2
    return (f'<svg aria-hidden="true" width="{w}" viewBox="0 0 300 380" style="display: block">'
            f'<defs><linearGradient id="bw{u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{mix("#f6e0a0", 26)}"/><stop offset="0.42" stop-color="{mix("#d9b350", 38)}"/><stop offset="1" stop-color="{mix("#8a6a24", 30)}"/></linearGradient>'
            f'<linearGradient id="bs{u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{mix("#ecd282", 26)}"/><stop offset="1" stop-color="{mix("#87682a", 30)}"/></linearGradient>'
            f'<linearGradient id="bt{u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{mix("#f6e6b4", 22)}"/><stop offset="1" stop-color="{mix("#b9944a", 26)}"/></linearGradient></defs>'
            f'<g style="opacity: {opacity}">'
            f'<ellipse cx="150" cy="352" rx="54" ry="{54*f}" fill="url(#bs{u})"/><rect x="96" y="322" width="108" height="30" fill="url(#bs{u})"/><ellipse cx="150" cy="322" rx="54" ry="{54*f}" fill="url(#bt{u})"/>'
            f'<ellipse cx="150" cy="322" rx="32" ry="{32*f}" fill="url(#bs{u})"/><rect x="118" y="302" width="64" height="20" fill="url(#bs{u})"/><ellipse cx="150" cy="302" rx="32" ry="{32*f}" fill="url(#bt{u})"/>'
            f'<ellipse cx="150" cy="296" rx="19" ry="{19*f}" fill="url(#bt{u})"/><rect x="142" y="258" width="16" height="40" fill="url(#bs{u})"/>'
            f'<path d="M60,104 Q24,114 32,166 Q38,204 82,198" fill="none" stroke="{mix("#cfa94e", 32)}" stroke-width="13" stroke-linecap="round"/>'
            f'<path d="M240,104 Q276,114 268,166 Q262,204 218,198" fill="none" stroke="{mix("#a5822f", 32)}" stroke-width="13" stroke-linecap="round"/>'
            f'<path d="M58,88 Q58,228 150,260 Q242,228 242,88 Z" fill="url(#bw{u})"/><ellipse cx="106" cy="152" rx="11" ry="52" fill="#fff0bf" opacity="0.5"/>'
            f'<g transform="translate({bx} {by}) scale({bs})"><path d="{BILL}" fill-rule="evenodd" fill="{mix("#57411a", 30)}"/></g>'
            f'<ellipse cx="150" cy="86" rx="92" ry="19" fill="url(#bw{u})"/><ellipse cx="150" cy="85" rx="75" ry="13" fill="{mix("#4a3915", 26)}"/>'
            f'<ellipse cx="133" cy="82" rx="38" ry="6" fill="{mix("#6b5320", 26)}" opacity="0.7"/></g></svg>')

def trophy_watermark(lit=None, tilt=0, top=16, w=250, opacity=None, clinched=None):
    """RULED (Zach, 6 Dec: "bigger, as a background element, like the way we have it currently"): today's
    ClinchCelebration placement. The whole trophy sits behind the band, centred and anchored to the top; the band
    crops it (position: relative; overflow: hidden), and the tab row is see-through, so it shows behind the other tabs.
    A faint gold glow at rest; the winner's color and today's tilt toward the winning side when lit (tilt -8 for the
    left team). clinched: the clincher's color once 1st is clinched and games remain, 0.3 tinted, no tilt, in either
    kind of cup (Zach, 7 Dec). The band's content sits above it (position: relative)."""
    op = opacity if opacity is not None else (0.42 if lit else (0.3 if clinched else 0.17))
    glow = (f'radial-gradient(ellipse 74% 96% at 50% 46%, color-mix(in srgb, {lit} 34%, transparent), transparent 70%)' if lit
            else 'radial-gradient(ellipse 52% 82% at 50% 50%, rgba(216,180,82,0.14), transparent 64%)')
    return (f'<div aria-hidden="true" style="position: absolute; inset: 0; background: {glow}; pointer-events: none"></div>'
            f'<div aria-hidden="true" style="position: absolute; left: 50%; top: {top}px; transform: translateX(-50%) rotate({tilt}deg); transform-origin: 50% 90%; pointer-events: none">'
            f'{cup_trophy(w, op, lit or clinched)}</div>')

def team_glow(color_a, color_b, base=None):
    """RULED (Zach, 6 Dec: "it gives the header some life"): today's teamGlow on a head-to-head band, team A from the
    top-left, team B from the bottom-right; a touch stronger than today's 13 / 11% so it reads on Ink."""
    return (f'radial-gradient(135% 135% at 0% 0%, color-mix(in srgb, {color_a} 22%, transparent), transparent 56%), '
            f'radial-gradient(135% 135% at 100% 100%, color-mix(in srgb, {color_b} 19%, transparent), transparent 56%), {base or MODES["dark"]["band"]}')

TROPHY_I = icon('trophy')
def projection_tier(team_a, proj_a, gain_a, team_b, proj_b, gain_b, target):
    """RULED (today's "Projected if today holds", Zach, 6 Dec): only while a game is live, under the status line. Each
    side's projected total, its gain in a pill on the team's fill, and a trophy when the total reaches the target.
    team_* is a TEAMS entry."""
    m = MODES['dark']
    def side(team, p, g, right):
        parts = [f'<span style="width: 10px; height: 10px; border-radius: 2px; background: {team[1]}"></span>',
                 f'<span style="{t("score", m["band_text"])}">{p}</span>',
                 (f'<span style="display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 10px; background: {team[1]}; {t("label", team[2])}">&#9650;{g}</span>' if g else ''),
                 (f'<span style="display: inline-flex; color: {m["band_text"]}" aria-label="Projected to win">{lu(TROPHY_I, 16)}</span>' if p >= target else '')]
        return f'<span style="display: flex; align-items: center; gap: 7px{"; flex-direction: row-reverse" if right else ""}">{"".join(parts)}</span>'
    return (f'<div style="border-top: 1px solid {m["band_line"]}; padding-top: 10px; display: flex; flex-direction: column; gap: 8px">'
            f'<div style="text-align: center; {t("label", m["band_quiet"])}; letter-spacing: .1em">Projected if today holds</div>'
            f'<div style="display: flex; justify-content: space-between; align-items: center">{side(team_a, proj_a, gain_a, False)}{side(team_b, proj_b, gain_b, True)}</div></div>')

TEAM_TINT = {fill.upper(): tint for _, fill, _, tint in TEAMS}
def projection_pill(color, value):
    """RULED (today's ProjectionPill, alwaysTriangle): a live head-to-head row's projected points per team, in the
    finished games' team columns. D42 (20 Dec): Ink on the team's tint, never text in the team color (yellow measured
    1.45:1 on white). color: the team's fill."""
    return (f'<span style="display: inline-flex; align-items: center; gap: 2px; padding: 2px 8px; border-radius: 999px; background: {TEAM_TINT[color.upper()]}; '
            f'{t("chip", INK)}"><span style="font-size: 8px">&#9650;</span>{value}</span>')

def clinch_watch(label, segments, lead, leader_color, caption, field):
    """RULED (today's Clinch watch, PointsHeroTiers): a points cup's clinch bar. label is today's ("Clinch watch · 4
    games left", "Clinch watch · 2nd · 2 games left"); one segment per game left, sized by what the closest chaser could
    still take; the leader's fill is its lead over that chaser, with a soft glow; the gold post at the end is the clinch.
    Under it, the caption ("<b>+4</b> on Team B") in sub, and each contender's badge, one that is out of it at 28%.
    field: (badge_letter, team, out) per contender."""
    m = MODES['dark']
    bars = ''.join(f'<span style="flex: {x}; height: 100%; border-radius: 3px; background: {m["band_raised"]}"></span>' for x in segments)
    fill = (f'<span style="position: absolute; left: 0; top: 0; bottom: 0; width: {lead / sum(segments) * 100}%; border-radius: 3px; background: {leader_color}; '
            f'box-shadow: 0 0 12px color-mix(in srgb, {leader_color} 60%, transparent)"></span>')
    post = f'<span style="position: absolute; right: -3px; top: -6px; width: 4px; height: 24px; border-radius: 2px; background: {WON["fill"]}"></span>'
    badges = ''.join(f'<span style="opacity: {0.28 if out else 1}; display: inline-flex">{team_avatar(n, tm, size=22)}</span>' for n, tm, out in field)
    return (f'<div style="border-top: 1px solid {m["band_line"]}; padding-top: 12px; display: flex; flex-direction: column; gap: 9px">'
            f'<div style="text-align: center; {t("label", m["band_quiet"])}">{label}</div>'
            f'<div style="position: relative; height: 12px"><div style="position: absolute; inset: 0; display: flex; gap: 3px">{bars}</div>{fill}{post}</div>'
            f'<div style="display: flex; align-items: center; justify-content: space-between"><span style="{t("sub", m["band_text"])}">{caption}</span>'
            f'<span style="display: flex; gap: 4px">{badges}</span></div></div>')

def points_story(headline, sub, team=None, name=''):
    """RULED (Zach, 6 Dec): a points cup's story over the trophy, centred: the team (its color square and name) when
    the headline is about one, the headline in the title role, the status line in sub. Celebrate the winner first:
    once 1st is clinched it reads Team A / Clinched the cup / 2nd is up for grabs (reverses CLINCH_AND_PODIUM §3)."""
    m = MODES['dark']
    who = (f'<span style="display: flex; align-items: center; gap: 7px"><span style="width: 12px; height: 12px; border-radius: 3px; background: {team[1]}"></span>'
           f'<span style="{ARCH}; font-size: 16px; text-transform: uppercase; color: {m["band_text"]}">{name}</span></span>') if team else ''
    return (f'<div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 96px; text-align: center">{who}'
            f'<span style="{t("title", m["band_text"])}">{headline}</span><span style="{t("sub", m["band_quiet"])}">{sub}</span></div>')

MEDALS = {1: ('#f7dc8a', '#d9a62e', '#7a5410'), 2: ('#f1f4f8', '#b4bcc8', '#4f5866'), 3: ('#f2bf92', '#c27a3c', '#643512')}   # globals.css --color-bt-medal-*
def place_ribbon(place):
    """RULED (today's PlaceRibbon; Zach, 6 Dec): a locked 1st, 2nd or 3rd earns a rosette in gold, silver or bronze
    metal, never team colors."""
    lt, mid, deep = MEDALS[place]
    lobes = ''.join(f'<circle cx="{12 + _math.cos(i / 12 * 2 * _math.pi) * 9.4:.2f}" cy="{11 + _math.sin(i / 12 * 2 * _math.pi) * 9.4:.2f}" r="2.3" fill="{mid}"/>' for i in range(12))
    return (f'<svg width="24" height="32" viewBox="0 0 24 32" role="img" aria-label="{place}{["", "st", "nd", "rd"][place]} place, locked" style="display: block">'
            f'<defs><linearGradient id="rf{place}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{lt}"/><stop offset="1" stop-color="{mid}"/></linearGradient></defs>'
            f'<path d="M16.5 15 L12 18.5 L14.5 31 L16.6 28.6 L19.5 30.6 Z" fill="{deep}"/><path d="M7.5 15 L12 18.5 L9.5 31 L7.4 28.6 L4.5 30.6 Z" fill="{mid}"/>'
            f'<circle cx="12" cy="11" r="9.4" fill="{mid}"/>{lobes}<circle cx="12" cy="11" r="7.6" fill="url(#rf{place})" stroke="{deep}" stroke-width="0.9"/>'
            f'<text x="12" y="11" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="800" fill="{deep}" font-family="system-ui">{place}</text></svg>')

def rank_slot(rank, locked=False):
    """RULED (today's StandingsRows): an open place is its plain number; a locked 1st-3rd its ribbon; a locked 4th or
    below its number in a quiet outlined square."""
    q = MODES['light']['quiet']
    if locked and rank <= 3: return place_ribbon(rank)
    if locked: return f'<span style="width: 22px; height: 22px; box-sizing: border-box; border: 1.5px solid {q}; border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; {t("label", q)}">{rank}</span>'
    return f'<span style="{t("label", q)}">{rank}</span>'

def standing_row(rank, name, badge, team, pts, top, locked=False):
    """DRAWN (today's StandingsRows, P0-89): the rank slot, the team's badge and name, a bar of its points against the
    leader's, the points (the leader's larger). Standings sit above a points cup's games, in a white card."""
    return (f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 12px">'
            f'<span style="width: 26px; flex-shrink: 0; display: flex; justify-content: center">{rank_slot(rank, locked)}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px"><span style="display: flex; align-items: center; gap: 8px">{team_avatar(badge, team, size=22)}<span style="{t("rowTitle")}">{name}</span></span>'
            f'<span style="height: 6px; border-radius: 3px; background: {PAGE["raised"]}; display: flex"><span style="width: {pts / top * 100}%; border-radius: 3px; background: {team[1]}"></span></span></span>'
            f'<span style="{t("score")}">{pts}</span></div>')

def flip_tile(value, fill=None, fg=None, height=54, size=48):
    """RULED (Zach, 9 Dec): the scoreboard tile. A score on a 6px-radius tile in Archivo 62/800 with tabular figures,
    and a 1px seam across the middle, like a flip board. It comes from the palette board's "In use" panel (Pmdf-Palette,
    the team scores there) and the Board logo route, and was missing from this file until now. Every scoreboard-style
    view uses it: the cup band (head to head and points), a series' standings, the TV board, the share card. A team's
    score fills with the team's color and carries the team's own text color; a person has no color, so Ink with Paper
    figures. Gold stays for a win, never a lead. The seam darkens a light fill and lightens Ink."""
    fill = fill or INK
    fg = fg or (PAPER if fill == INK else INK)
    seam = 'rgba(255,255,255,.18)' if fill == INK else 'rgba(0,0,0,.28)'
    return (f'<div style="position: relative; box-sizing: border-box; height: {height}px; min-width: {height}px; padding: 3px 10px 0; border-radius: 6px; '
            f'background: {fill}; color: {fg}; display: flex; align-items: center; justify-content: center; overflow: hidden; width: 100%; '
            f'{ARCH}; font-size: {size}px; line-height: 1; font-variant-numeric: tabular-nums">{value}'
            f'<div style="position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: {seam}"></div></div>')

RESULT_COLW, RESULT_GAP = 42, 4   # Zach, 10 Dec: as tight as a points cup's tiles (was 56 and 12)
def team_score(value, team, height=60, size=48):
    """RULED (Zach, 10 Dec): a team's score where a scoreboard shows it, the cup band's team tile, one part wherever it
    appears (the cup band, a cup game in Home's Live now) so a change here reaches all of them. A flip_tile on the
    team's fill, in the team's own text color. team: a TEAMS entry."""
    return flip_tile(value, fill=team[1], fg=team[2], height=height, size=size)

def result_head(teams, label='Final'):
    """RULED (today's GridColumnHeader): over a head-to-head cup's finished games only, the section label on the left
    and each team's short name over its column, underlined in its color. teams: (short_name, team) pairs."""
    cols = ''.join(f'<span style="position: relative; width: {RESULT_COLW}px; padding-bottom: 5px; text-align: center; {t("section", INK)}; letter-spacing: .06em">{n}'
                   f'<span style="position: absolute; left: 50%; bottom: 0; width: 20px; height: 2px; border-radius: 1px; transform: translateX(-50%); background: {tm[1]}"></span></span>' for n, tm in teams)
    # The label sits flush left like every other section label (Zach, 17 Dec: it was indented to the rows' glyph);
    # the columns keep the rows' right padding so they stay over the result cells.
    return (f'<div style="display: flex; align-items: flex-end; gap: {RESULT_GAP}px; padding: 0 10px 2px 0; margin-top: 6px">'
            f'<span style="flex: 1; {t("section", MODES["light"]["quiet"])}">{label}</span>{cols}</div>')

def result_cells(teams, values):
    """RULED (today's CompletedGridCells; Zach, 10 Dec; D42, 20 Dec): every team's points in its column, in Ink, a 0 in
    Quiet; the column's header carries the team. The fill says a team scored MORE, so only a single top gets the
    winner's fill (the team's tint, a 55% ring) and a tie fills nobody. Never the number in the team color (D42: yellow
    measured 1.28:1 on its own fill). teams: (short_name, team) pairs."""
    top = max(values); tie = values.count(top) > 1
    out = ''
    for (n, tm), v in zip(teams, values):
        look = (f'background: {tm[3]}; box-shadow: inset 0 0 0 1px color-mix(in srgb, {tm[1]} 55%, transparent)' if (v == top and not tie) else '')
        col = INK if v else PAGE["quiet"]
        out += (f'<span style="width: {RESULT_COLW}px; height: 32px; border-radius: 8px; display: flex; align-items: center; justify-content: center; '
                f'{t("score", col)}; {look}">{v}</span>')
    return f'<span style="display: flex; gap: {RESULT_GAP}px; flex-shrink: 0">{out}</span>'

def result_tiles(teams, values):
    """RULED (today's CompletedTiles): a points cup's finished game, one tile per team in the board's fixed team order
    (never re-sorted, so each team is a column down the list); points on top, the team's dot and short name under; the
    most points tints stronger, only when one team has it (Zach, 10 Dec: a tie fills nobody). No column header: the
    tiles carry the names."""
    top = max(values); tie = values.count(top) > 1; out = ''
    for (n, tm), v in zip(teams, values):
        win = v == top and not tie
        ring = f'box-shadow: inset 0 0 0 1px color-mix(in srgb, {tm[1]} 55%, transparent)' if win else ''
        out += (f'<span style="width: 42px; height: 42px; border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; '
                f'background: color-mix(in srgb, {tm[1]} {32 if win else 12}%, transparent); {ring}">'
                f'<span style="{t("score")}">{v}</span>'
                f'<span style="display: flex; align-items: center; gap: 3px; {t("label", MODES["light"]["quiet"])}">'
                f'<span style="width: 7px; height: 7px; border-radius: 50%; background: {tm[1]}"></span>{n}</span></span>')
    return f'<span style="display: flex; gap: 4px; flex-shrink: 0">{out}</span>'

def done_row(name, glyph_name, result, last=False, note=''):
    """RULED (today's CompletedRow; Zach, 6 Dec: "important, but not as important as current games"): a finished
    game compressed to one flat line. No card, no tile; the glyph small in Quiet, the name in body (not bold), the
    result on the right (result_cells, result_tiles, side_result or in_review), a hairline between rows and none under
    the last. note: the one second line a finished game can have, under the name in Quiet: recredit_note (today's
    RecreditedNote, Zach 10 Dec)."""
    line = 'border-bottom: 0' if last else f'border-bottom: 1px solid {PAGE["line"]}'
    nm = f'<span style="{t("body")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>'
    if note:
        nm = (f'<span style="display: flex; flex-direction: column; min-width: 0">{nm}'
              f'<span style="{t("meta", MODES["light"]["quiet"])}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{note}</span></span>')
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 4px 10px; {line}">'
            f'<span style="color: {MODES["light"]["quiet"]}; display: inline-flex; flex-shrink: 0">{glyph(glyph_name, 18)}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex">{nm}</span>{result}</div>')

def recredit_note(by, day):
    """RULED (today's recreditedNoteText; Zach, 10 Dec): who moved a finished game's credit to another team, and when.
    Every member sees it, under the game's name (done_row's note), never beside the result."""
    return f'Re-credited by {by} · {day}'

def in_review(n_cols):
    """RULED (today's InReviewBadge; Zach, 10 Dec): a finished game reopened to fix scores. The badge stands in for the
    whole result, centered across the span the result columns take, in the Waiting status (text, wash, outline, never
    a fill). The cup's totals stay as they were until it is locked again."""
    w = n_cols * RESULT_COLW + (n_cols - 1) * RESULT_GAP
    return f'<span style="width: {w}px; display: flex; justify-content: center; flex-shrink: 0">{review_badge()}</span>'

def side_result(winner):
    """RULED (Zach, 10 Dec): a finished side game has no teams, so no result columns: the winner, in Quiet, on the
    right ("Mom won")."""
    return f'<span style="{t("sub", MODES["light"]["quiet"])}; white-space: nowrap; flex-shrink: 0">{winner} won</span>'

def fun_badge():
    """RULED (Zach, 17 Dec, P0-118): a side game in a cup's one game list carries this where a cup game shows its points.
    Dimmer and lighter than the points' label on purpose: meta in Quiet, sentence case, on a Raised pill. Next to a
    finished side game's winner: fun_badge() then side_result(). The words are the app's for a side game everywhere
    on screen ("Just for fun", the Counts for choice too)."""
    return (f'<span style="padding: 2px 8px; border-radius: 999px; background: {PAGE["raised"]}; '
            f'{t("meta", MODES["light"]["quiet"])}; white-space: nowrap; flex-shrink: 0">Just for fun</span>')

def series_strip(rows):
    """RULED (Zach, 10 Dec): a series card's standing, a strip of names and wins, leader first. The top three, or two
    when three won't fit; the name in Quiet, the wins in bodyStrong."""
    top = rows[:3] if sum(len(n) + len(str(w)) for n, w in rows[:3]) <= 18 else rows[:2]
    place = lambda n, w: (f'<span style="white-space: nowrap"><span style="{t("sub", MODES["light"]["quiet"])}">{n}</span> '
                          f'<span style="{t("bodyStrong")}; font-variant-numeric: tabular-nums">{w}</span></span>')
    return f'<span style="display: inline-flex; align-items: baseline; gap: 14px">{"".join(place(n, w) for n, w in top)}</span>'

def needs_badge(n, ring=None):
    """RULED (Zach, 15 Dec): how many things in a crew or an event are waiting on you. Needs you no
    longer lists every item on the Crews and Events tabs; each crew row or event card carries this count and the items
    are answered inside (Members' Suggested, the vote, the picks). The bottom bar's tab dot is its one-line summary, so
    it takes the same Pen. On a row it sits before the chevron; on a card, over its top-right corner (ring = the page
    behind, so it cuts out of the card's edge). Inside an event no extra row is needed: the vote and the picks already
    have their own places on the trip and cup pages (Zach, 15 Dec); a crew page gets a Needs you row to Members."""
    rs = f'box-shadow: 0 0 0 2px {ring}; ' if ring else ''
    return (f'<span aria-label="{n} waiting on you" style="min-width: 22px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 11px; {rs}'
            f'background: {PEN}; color: {INK}; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; {t("chip")}; font-size: 13px">{n}</span>')

def comment_line(n):
    """RULED (Zach, 16 Dec; P0-58, D28 (5)): new comments on something you follow (you suggested it, commented on it, or
    organize the trip), as a line at the foot of the trip's card wherever the card shows (Home, Events, the crew's
    Coming Up). A comment is not something waiting on you, so it never takes needs_badge: Pen icon, the count and
    "comments" in Quiet. Just the count: the trip's state says what they are about (Zach, 16 Dec). No push unless the person turns on Replies to you."""
    q = MODES['light']['quiet']
    return (f'<div style="display: flex; align-items: center; gap: 8px; padding: 7px 14px 8px; border-top: 1px solid {PAGE["ground"]}">'
            f'<span style="display: inline-flex; color: {PENP}">{lu(icon("message-circle"), 16, 2.2)}</span>'
            f'<span style="{t("sub", q)}"><span style="font-weight: 700; color: {INK}">{n} new</span> comments</span></div>')

def series_mark(g, word='Series', mode='light', size=40):
    """RULED (Zach, 8 Dec): a series wears its game's tile stacked three deep (a run of games, not one), with SERIES
    under it (LEAGUE for a weekly league). Used on the series card (Home's Ongoing, Events, a crew's Current, How to
    score) and in the header of a new series' Series length page. mode is the surface it sits on: 'light' for a white
    card, 'dark' for an Ink header. Two rulings for the dark header (Zach, 19 Dec): the back tiles are the tint faded
    over white as SOLID colors, never opacity (opacity let the Ink through), and the ring between the tiles is the
    surface's own color, so it reads as a gap on either; the word takes the band's quiet. The back tiles are one SVG and
    the front tile is placed exactly (Zach, 19 Dec: laid out with flex, the canvas drew the back tile a pixel off)."""
    tint = dict((k, c) for k, _, c in GAME_GLYPHS)[g]
    ring = INK if mode == 'dark' else '#FFFFFF'
    word_color = MODES['dark']['band_quiet'] if mode == 'dark' else MODES['light']['quiet']
    solid = lambda a: '#' + ''.join(f'{round(255 - a * (255 - int(tint[i:i + 2], 16))):02X}' for i in (1, 3, 5))
    W, r = size + 8, size // 4
    rects = ''.join(f'<rect x="{dx}" y="{8 - dx}" width="{size}" height="{size}" rx="{r}" fill="{solid(a)}" stroke="{ring}" stroke-width="3" paint-order="stroke"/>'
                    for dx, a in ((8, .45), (4, .7)))
    stack = (f'<span style="position: relative; display: block; width: {W}px; height: {W}px; flex-shrink: 0">'
             f'<svg aria-hidden="true" width="{W}" height="{W}" viewBox="0 0 {W} {W}" style="position: absolute; left: 0; top: 0; overflow: visible">{rects}</svg>'
             f'<span style="position: absolute; left: 0; top: 8px; box-shadow: 0 0 0 1.5px {ring}; border-radius: {r}px; display: flex">'
             f'{tile(glyph(g, int(size * .58)), tint, size)}</span></span>')
    return (f'<span style="width: {W + 4}px; display: flex; flex-direction: column; align-items: center; gap: 2px; flex-shrink: 0">{stack}'
            f'<span style="{t("section", word_color)}">{word}</span></span>')

def count_tile(n):
    """RULED (Zach, 10 Dec): how many games a series has played, in the card's right column where a trip counts
    down: a flip_tile on the raised neutral (a count, never someone's wins), with "games" in the date slot under it."""
    return f'<span style="display: block; width: 40px">{flip_tile(n, fill=MODES["dark"]["raised"], fg=INK, height=34, size=20)}</span>'

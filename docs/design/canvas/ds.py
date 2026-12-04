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
FAINT = '#A5AAC0'           # TYPOGRAPHY: placeholders and disabled text only, never information
FLOAT, FLOAT_LINE = PAPER, '#D5D2C9'   # RULED (Zach, 1 Dec): sheets and dialogs are Paper in both modes; the dark float #30354D is retired with the all-dark page
TEAMS = [('Red', '#C8102E', '#FFFFFF', '#F1C1C9'), ('Orange', '#F56A0B', INK, '#FCD8C0'), ('Yellow', '#FFD21F', INK, '#FFF3C5'),
         ('Lime', '#84CC16', INK, '#DFF2C2'), ('Green', '#167F2F', '#FFFFFF', '#C2DEC9'), ('Blue', '#2A62F0', '#FFFFFF', '#C8D6FB'),
         ('Purple', '#8B3DFF', '#FFFFFF', '#E1CDFF'), ('Pink', '#F0509B', INK, '#FBD2E5')]   # name, fill, text on it, tint (26% over white)
LIVE = {'light': ('#D42B2E', '#FFFFFF'), 'band': ('#FF5247', INK)}          # PALETTE "Signals": fill, text; always dot + word
WON = dict(fill='#E3B341', text=INK, text_light='#7A5A0C', text_band='#F6DC8B')
STATUS = {  # PALETTE "Status": never a fill. text, wash, line (light page) / (inside an Ink band)
  'waiting': dict(text='#92400E', wash='#FBF1E6', line='#D97706', band_text='#FDBA74', band_wash='#353036', band_line='#FDBA74'),
  'danger':  dict(text='#B91C1C', wash='#FCEEEE', line='#DC2626', band_text='#F87171', band_wash='#352736', band_line='#F87171'),
}

# ---------------------------------------------------------------- type (TYPOGRAPHY.md) ---------------------
SYS = "font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; font-stretch: 100%"
ARCH = "font-family: 'Archivo', system-ui, sans-serif; font-stretch: 62%; font-weight: 800"
HAND = "font-family: 'Caveat Brush', cursive; font-weight: 400"
FONT_LINK = '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Caveat+Brush&display=swap" rel="stylesheet">'
A_ROLES = {'display': (34, 1.0, '.01em', True), 'day': (18, 1.1, '.04em', True), 'label': (12, 1.2, '.08em', True),
           'time': (15, 1.2, '0', False), 'score': (20, 1.0, '0', False), 'scoreLg': (48, 1.0, '0', False)}
S_ROLES = {'title': (22, 700, 1.2), 'sheetTitle': (18, 700, 1.25), 'rowTitle': (16, 700, 1.3), 'button': (16, 700, 1.2),
           'body': (15, 400, 1.45), 'bodyStrong': (15, 700, 1.45), 'sub': (13, 400, 1.35), 'chip': (13, 700, 1.2),
           'meta': (12, 400, 1.3), 'input': (16, 400, 1.3)}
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
I = {'check': '<path d="M20 6 9 17l-5-5"/>', 'back': '<path d="m15 18-6-6 6-6"/>', 'dir': '<path d="M12 2 2.5 11.5a.7.7 0 0 0 0 1L12 22l9.5-9.5a.7.7 0 0 0 0-1Z"/><path d="M9 14v-2.5a1.5 1.5 0 0 1 1.5-1.5H15"/><path d="m13 8 2 2-2 2"/>',
     'house': '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>', 'trash': '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
     'home': '<path d="M3 11l9-7 9 7v9h-6v-6H9v6H3z"/>', 'crews': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.3 0 4 1.5 4.5 4"/>',
     'events': '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', 'you': '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
     'pencil': '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>', 'food': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>'}

# ---------------------------------------------------------------- actions (BRAND: actions and choices look different) --
_BTN = "box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; text-decoration: none; cursor: pointer; border-radius: 999px"
def btn(label, kind='settle', size='small', mode='light', on_band=False):
    """RULED. kind: settle (solid Pen, Ink text: the one action that settles something) | outline (every other action)
    | danger (outlined, red text: anything that deletes) | add (dashed: adds a row). size: small (34px, chip role, in cards)
    or full (52px, button role, the page's main action)."""
    m = MODES[mode]
    h, role = (34, 'chip') if size == 'small' else (52, 'button')
    pad = '0 12px' if size == 'small' else '0 24px'
    if kind == 'settle':
        look, col = f'border: 0; background: {PEN}', INK
    elif kind == 'outline':
        look, col = (f'border: 1.5px solid {m["band_line"]}; background: transparent', m['band_text']) if on_band else (f'border: 1.5px solid {m["line"]}; background: {m["card"]}', INK)
    elif kind == 'danger':
        look, col = f'border: 1.5px solid {STATUS["danger"]["line"]}; background: {m["card"]}', STATUS['danger']['text']
    else:  # add
        look, col = f'border: 1.5px dashed {FAINT}; background: transparent', INK
    radius = '' if kind != 'add' or size == 'small' else '; border-radius: 12px'
    return f'<span style="{_BTN}; height: {h}px; padding: {pad}; {look}; {t(role, col)}{radius}">{label}</span>'

def link(label, mode='light', on_band=False):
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
    look = f'border: 1.5px solid {PENP}; background: {CHOSEN_FILL}' if on else f'border: 1.5px solid {MODES["light"]["line"]}; background: #FFFFFF'
    ck = f'<span style="display: inline-flex">{lu(I["check"], 13, 3)}</span>' if on else ''
    return f'<span style="{_BTN}; height: 32px; padding: 0 12px; gap: 4px; {look}; {t("chip")}">{ck}{label}</span>'

def choice_row(title, sub, on=False, lead=''):
    """DRAWN (Which crew?, D32): a radio row in a sheet. Chosen takes the choice look."""
    look = f'background: {CHOSEN_FILL}; border: 1.5px solid {PENP}' if on else f'background: #FFFFFF; border: 1.5px solid {MODES["light"]["line"]}'
    ck = f'<span style="color: {PENP}">{lu(I["check"], 18, 3)}</span>' if on else ''
    return (f'<div style="display: flex; align-items: center; gap: 10px; min-height: 54px; padding: 0 12px 0 10px; box-sizing: border-box; border-radius: 12px; {look}">{lead}'
            f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{title}</span><span style="{t("sub", MODES["light"]["quiet"])}">{sub}</span></span>{ck}</div>')

def dot(color, emoji, size=30, ring=None):
    """RULED (D32): a crew or team is a solid color. As a dot: the color with its emoji; ring = the band it sits on."""
    rs = f'box-shadow: 0 0 0 2px {ring}, 0 0 0 3.5px #474D69; ' if ring else ''
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {color}; {rs}display: inline-flex; align-items: center; justify-content: center; font-size: {size // 2}px">{emoji}</span>'

def no_crew_dot(size=30, color=FAINT):
    """RULED (D32, 1 Dec): no crew is a dashed circle; tap it to pick one."""
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; box-sizing: border-box; border: 2px dashed {color}; color: {color}; display: inline-flex; align-items: center; justify-content: center; font-size: {int(size * .55)}px; line-height: 1">+</span>'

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
    blank line marks it (Pen on Paper on the light page). Other tabs are quiet text. Chosen by color, not weight."""
    m = MODES[mode]; F = 'position: absolute; bottom: 0; width: 13px; height: 13px; pointer-events: none'
    out = ''
    for i, l in enumerate(labels):
        if i == chosen:
            out += (f'<span style="position: relative; min-height: 44px; display: flex; align-items: center; justify-content: center; {t("chip", INK)}; background: {m["ground"]}; border-radius: 12px 12px 0 0">'
                    f'<span aria-hidden="true" style="{F}; left: -12px; background: radial-gradient(circle at 0 0, transparent 11.5px, {m["ground"]} 12px)"></span>{l}{BLANK_LINE(PENP)}'
                    f'<span aria-hidden="true" style="{F}; right: -12px; background: radial-gradient(circle at 100% 0, transparent 11.5px, {m["ground"]} 12px)"></span></span>')
        else:
            out += f'<span style="min-height: 44px; display: flex; align-items: center; justify-content: center; {t("chip", m["band_quiet"])}">{l}</span>'
    return f'<div style="display: grid; grid-template-columns: repeat({len(labels)}, minmax(0, 1fr)); gap: 4px; padding: 0 12px">{out}</div>'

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

def bottom_bar(mode='dark', chosen='Home'):
    """RULED (D5, D30): Home · Crews · + · Events · You on the band; the chosen item in Pen (Pen on Paper in light mode)."""
    m = MODES[mode]
    def item(name, icon):
        col = m['pen_text'] if name == chosen else m['band_quiet']
        return f'<span style="display: flex; flex-direction: column; align-items: center; gap: 3px; color: {col}">{lu(I[icon], 22)}<span style="{t("meta", col)}">{name}</span></span>'
    top = f'border-top: 1px solid {m["band_line"]}; '
    return (f'<div style="height: 76px; {top}background: {m["band"]}; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); align-items: center; padding-bottom: 6px">'
            f'{item("Home", "home")}{item("Crews", "crews")}<span style="justify-self: center">{plus()}</span>{item("Events", "events")}{item("You", "you")}</div>')

# ---------------------------------------------------------------- sheets and lists ---------------------------
def sheet(title, body, done='Done'):
    """RULED (Zach, 1 Dec: Paper in both modes). A bottom sheet: handle, sheetTitle, rows, at most one full button."""
    return (f'<div style="border-radius: 18px 18px 0 0; background: {FLOAT}; padding: 8px 16px 20px; display: flex; flex-direction: column; gap: 8px">'
            f'<span aria-hidden="true" style="align-self: center; width: 36px; height: 4px; border-radius: 2px; background: {FLOAT_LINE}; margin-bottom: 6px"></span>'
            f'<span style="{t("sheetTitle")}; margin-bottom: 4px">{title}</span>{body}'
            + (f'<span style="display: flex; margin-top: 6px">{btn(done, "settle", "full").replace("display: inline-flex", "display: flex; flex: 1")}</span>' if done else '') + '</div>')

def section_label(label, mode='light'):
    """RULED (TYPOGRAPHY label role): a section label above a group. Typed in sentence case; the role sets caps."""
    return f'<span style="{t("label", MODES[mode]["quiet"])}">{label}</span>'

# Your own live game's card: the brand kit's "Game list · stage by stage" (B), as drawn there.
MINE_FILL, MINE_LINE = '#DBF8F4', '#87BAB6'

def game_row(name, sub, stage='setup', glyph_name='any-game', tint=None, right='', action=False, mine=False):
    """RULED (Zach, 16 Nov: the brand kit's "Game list · stage by stage", option B; used by the trip Cup side and
    the crew cup). One row, five stages. Sections above them, with section_label: Live, Ready for play, Setting up,
    Final, Side games.
    new    a shell with something still to decide: a dashed card and a dashed tile
    setup  being set up: a white card, the tile grey (the stage rule: grey until scoring is on)
    ready  ready for play: a white card, the tile on its tint
    live   the Live pill before the sub line; your own game takes the pale Pen card
    final  the card falls away and fades; the result sits on the right
    action=True: the sub line is the next step someone can take (Pick the kind, Turn on scoring), in Pen, bold."""
    line = MODES['light']['line']; quiet = MODES['light']['quiet']
    if stage == 'new':
        card = f'border: 1.5px dashed {line}; background: transparent'; tl = f'background: transparent; border: 1.5px dashed {line}; color: {quiet}'
    elif stage == 'setup':
        card = 'border: 1.5px solid #FFFFFF; background: #FFFFFF'; tl = f'background: {MODES["light"]["raised"]}; color: {quiet}'
    elif stage == 'final':
        card = 'border: 1.5px solid transparent; background: transparent; opacity: 0.72'; tl = f'background: {tint}; color: {INK}'
    else:
        card = (f'border: 1.5px solid {MINE_LINE}; background: {MINE_FILL}' if mine else 'border: 1.5px solid #FFFFFF; background: #FFFFFF')
        tl = f'background: {tint}; color: {INK}'
    sb = f'font-weight: 650; color: {PENP}' if action else f'color: {quiet}'
    pill = live() + ' ' if stage == 'live' else ''
    return (f'<div style="display: flex; align-items: center; gap: 11px; padding: 8px 10px; border-radius: 14px; box-sizing: border-box; {card}">'
            f'<span style="width: 44px; height: 44px; box-sizing: border-box; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; {tl}">{glyph(glyph_name, 25)}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="{t("rowTitle")}">{name}</span>'
            f'<span style="display: flex; align-items: center; gap: 6px; margin-top: 2px; {t("sub")}; {sb}">{pill}{sub}</span></span>{right}</div>')

def input_field(placeholder):
    """RULED (TYPOGRAPHY input role): 16px, value and placeholder alike; placeholder in Faint."""
    return f'<span style="display: flex; align-items: center; height: 50px; padding: 0 14px; box-sizing: border-box; border-radius: 12px; background: #FFFFFF; border: 1.5px solid {MODES["light"]["line"]}; {t("input", FAINT)}">{placeholder}</span>'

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
I['delete'] = '<path d="M10 5a2 2 0 0 0-1.34.52l-6.33 5.74a1 1 0 0 0 0 1.48l6.33 5.74A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"/><path d="m12 9 6 6"/><path d="m18 9-6 6"/>'

def num(v):
    """A score as shown: a real minus sign (U+2212), in Ink like any other score. Never red: red means Danger."""
    return ('−' + str(-v)) if isinstance(v, int) and v < 0 else str(v)

def score_table(players, rows, sel=None, leader=None, totals=None, mode='dark', row_h=40, scroll=None):
    """RULED (Zach, 1 Dec: adopted as drawn, the score pad in look D). players: names; rows: (label, [cell, ...]) where
    a cell is a value, '' or (value, 'out') for whoever went out in a Went out round, whose number is in Won text
    (RULED 3 Dec: going out wins the round), or (value, note) where the number hides what was entered: under
    They collect a 0 with '12 in hand' beneath it, and then (value, 'out', True) for whoever went out, gold with "out"
    beneath. A round has the second line for every player or for none (Zach, 2 Dec): They collect has it, The rest
    pay and Both don't.
    On a sheet of numbers only (Zach, 2 Dec), numbers are tabular and right-aligned in a 40px box centered in the
    column; on a sheet with second lines they are centered like their notes, since doing both ruins the effect. Right-aligned, ones sit over ones and
    tens over tens, with a minus to the left of its digits (Zach, 2 Dec).
    scroll=(visible px, px scrolled): the rounds scroll between the names and TOTAL, which stay pinned, so a long game
    keeps its standings in view just above the keypad (RULED, Zach 3 Dec, for the wireframes). sel: (row, col) = the chosen cell, tinted
    like a chosen chip. totals: one per column; leader: the column index in the Ink pill."""
    m = MODES[mode]; n = len(players)
    grid = f'display: grid; grid-template-columns: 44px repeat({n}, minmax(0, 1fr))'
    tnum = 'font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1'
    edge = lambda inset: 'display: flex; flex-direction: column; justify-content: center; align-items: center'
    lined = any(isinstance(v, tuple) and (v[1] != 'out' or len(v) == 3) for _, cells in rows for v in cells)
    # Numbers only: right-aligned on one edge per column. A sheet with second lines: centered, numbers and notes alike.
    box = lambda inner, style: f'<span style="width: 40px; display: flex; justify-content: {"center" if lined else "flex-end"}; white-space: nowrap; {style}; {tnum}">{inner}</span>'
    sc = sel[1] if sel else None
    head = ''.join(f'<span style="display: flex; align-items: center; justify-content: center; {t("rowTitle")}' + (f'; box-shadow: inset 0 -4px 0 {PENP}' if i == sc else '') + f'">{p}</span>' for i, p in enumerate(players))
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
            look = f'background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}; border-radius: 6px; margin: 2px; {edge(2)}' if on else edge(0)
            color = WON['text_light'] if gold else INK
            nt = f'<span style="{t("meta", m["quiet"])}; white-space: nowrap">{note}</span>' if note else ''
            cs += f'<span style="{look}">{box(num(val), t("score", color))}{nt}</span>'
        body += f'<div style="{grid}; height: {max(row_h, 50) if noted else row_h}px; border-bottom: 1px solid {m["ground"]}"><span style="display: flex; align-items: center; justify-content: center; {t("meta", m["quiet"])}">{label}</span>{cs}</div>'
    tot = ''
    if totals:
        tc = ''.join((f'<span style="{edge(6)}; margin: 6px; border-radius: 8px; background: {INK}">{box(num(v), t("score", PAPER))}</span>' if i == leader
                      else f'<span style="{edge(0)}">{box(num(v), t("score"))}</span>') for i, v in enumerate(totals))
        tot = f'<div style="{grid}; height: 48px; border-top: 2px solid {INK}"><span style="display: flex; align-items: center; justify-content: center; {t("label", m["quiet"])}">Total</span>{tc}</div>'
    if scroll:
        vis, off = scroll
        fade = f'<span aria-hidden="true" style="position: absolute; left: 0; right: 0; top: 0; height: 18px; background: linear-gradient(#FFFFFF, rgba(255,255,255,0))"></span>'
        body = f'<div style="position: relative; height: {vis}px; overflow: hidden"><div style="margin-top: -{off}px">{body}</div>{fade}</div>'
    return (f'<div style="display: flex; flex-direction: column; border: 1.5px solid {m["line"]}; border-radius: 12px; background: #FFFFFF; overflow: hidden">'
            f'<div style="{grid}; height: 48px; border-bottom: 2px solid {INK}"><span></span>{head}</div>{body}{tot}</div>')

def entry_line(left, right=''):
    """RULED (3 Dec): the prompt line between the table and the entry panel. Left says who or what is being
    asked (sub role, or rowTitle for a question); right shows the sum as it is typed."""
    return f'<div style="min-height: 30px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 4px; width: 100%; max-width: {KEYPAD_W}px; margin: 0 auto; box-sizing: border-box">{left}{right}</div>'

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
def keypad(rest=None, golf=False, chosen=None, moon=False, mode='dark'):
    """RULED (Zach, 3 Dec; layout after Android's number pad). Five columns: three digit columns of one width,
    centered, with a side column two thirds as wide on each side, so the digits sit in the same place on every
    sheet. The digits are golf's: 1-9, then ⌫ · (10+ or 0) · Next, with Next under the 9. Next is Pen with Ink
    text, the settling key, and says Next on golf too (it moves to the next cell; a check reads as done; Zach, 3 Dec). Side keys are narrow and in the Raised shade, so the digits are the only white keys.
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
    ⌫ removes the last key pressed, one at a time ("10 + 15" → "10 + 1" → "10 +" → "10"); on a cell holding a score
    with nothing typed yet, it clears the score in one press. A sign with no number after it is ignored by = and Next,
    so "10 +" enters 10 (Zach, 3 Dec).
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
    nxt = f'<span style="{_KEY}; border: 0; background: {PEN}; {t("button", INK)}">Next</span>'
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
def avatar(name, photo=None, size=28):
    """RULED (Zach, 1 Dec): a person is shown as their avatar with their name. No photo: their first initial, by
    default, Paper on an Ink circle. The face carries no state (playing, sitting out); a row's choice look does."""
    if photo:
        return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: center / cover url({photo})"></span>'
    role = 'chip' if size < 36 else 'rowTitle'
    return f'<span aria-hidden="true" style="width: {size}px; height: {size}px; border-radius: 50%; flex-shrink: 0; background: {INK}; display: inline-flex; align-items: center; justify-content: center; {t(role, PAPER)}">{name[:1].upper()}</span>'

def person(name, photo=None, size=28):
    """RULED: avatar + name (rowTitle), as typed."""
    return f'<span style="display: inline-flex; align-items: center; gap: 8px">{avatar(name, photo, size)}<span style="{t("rowTitle")}">{name}</span></span>'

# ---------------------------------------------------------------- Count by kind (OPEN, drawn 3 Dec) -----------------
def stepper(count, mode='dark'):
    """OPEN (drawn 3 Dec): − count +, for a count of one kind. The two keys are the keypad's side keys (Raised, narrow);
    the count sits between them in the score role. A count never goes below 0."""
    m = MODES[mode]
    key = lambda s: f'<span style="width: 40px; height: 40px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; border: 1.5px solid {m["line"]}; background: {m["raised"]}; box-sizing: border-box; {t("score")}">{s}</span>'
    return f'<span style="display: inline-flex; align-items: center; gap: 4px">{key(chr(0x2212))}<span style="width: 30px; text-align: center; {t("score")}; font-variant-numeric: tabular-nums">{count}</span>{key("+")}</span>'

def kind_panel(kinds, going_out, going_out_choices, card_points, mode='dark'):
    """OPEN (drawn 3 Dec): Count by kind's entry panel, in place of the keypad (Canasta, Hand and Foot).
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

def clinch_bar(fill_a, fill_b, share_a=0, share_b=0, mode='dark'):
    """DRAWN (today's CompetitionHero, 4 Dec): an 8px track in the band's raised shade; each team's share of the points
    in play fills from its own end; a fixed line at halfway, so crossing the middle is what shows the lead. Under it,
    only the target, in today's words ("First to 5 wins", "No points in play yet")."""
    m = MODES[mode]
    return (f'<div style="position: relative; height: 8px; border-radius: 4px; overflow: hidden; background: {m["band_raised"]}; display: flex">'
            f'<span style="width: {share_a * 100}%; background: {fill_a}"></span><span style="margin-left: auto; width: {share_b * 100}%; background: {fill_b}"></span>'
            f'<span style="position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; transform: translateX(-50%); background: {m["band_text"]}"></span></div>')

def face(name, team=None, captain=False, size=52):
    """DRAWN (4 Dec): the faces grid's face, the one way to pick people. A team member's face is filled with the
    team's color (a solid fill means a team); someone not on a team is dashed; the captain wears a gold star."""
    light = MODES['light']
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

def score_mark(score, par, size=22):
    """RULED (Zach, 4 Dec: shapes without color): how far from par, the printed-card way, in Ink. Eagle or better a
    double circle, birdie a circle, par plain, bogey a square, double bogey or worse a double square. The second line
    sits outside the shape so the number keeps its room."""
    d = score - par
    base = f'display: inline-flex; align-items: center; justify-content: center; width: {size}px; height: {size}px; box-sizing: border-box; {t("time")}'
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
        col = fill_a if r == 'a' else fill_b if r == 'b' else HALVED if r == 'h' else MODES['light']['line']
        segs += f'<span style="flex: {2 if h in glorious else 1}; height: 5px; border-radius: 3px; background: {col}"></span>'
    return f'<div style="display: flex; gap: 3px">{segs}</div>'

def match_card(n, names_a, names_b, results, team_a, team_b, pts='4 pts', final=None, tee=None, glorious=(16, 17, 18)):
    """DRAWN (4 Dec, tested as a stack of eight): names get each half; the status sits in the middle in the leading
    team's fill ("3 up / thru 15", "AS", "3&1 / Final", a tee time, or "— / Not started"); the leading side is tinted;
    each name carries its team's dot; names step down the ladder; the swing bar runs underneath. A margin's & is set in
    the system face, light and small, because Archivo's & reads as a digit."""
    light = MODES['light']
    lead = 0
    for h, r in enumerate(results, 1):
        w = 2 if h in glorious else 1
        lead += w if r == 'a' else -w if r == 'b' else 0
    thru = len(results); leader = 'a' if lead > 0 else 'b' if lead < 0 else None
    if final: big, small = final, 'Final'
    elif not thru: big, small = (tee, 'Tee time') if tee else ('—', 'Not started')
    else: big, small = (f'{abs(lead)} up' if lead else 'AS'), f'thru {thru}'
    team = team_a if leader == 'a' else team_b if leader == 'b' else None
    fill = team[1] if team else light['raised']; fg = team[2] if team else INK; sub_c = team[2] if team else light['quiet']
    if '&' in big:
        x, y = big.split('&')
        big = f'{x}<span style="{SYS}; font-weight: 400; font-size: 0.72em; margin: 0 2px; position: relative; top: -1px">&amp;</span>{y}'
    center = (f'<span style="width: 68px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; background: {fill}">'
              f'<span style="{t("score", fg)}; text-transform: uppercase; white-space: nowrap">{big}</span><span style="{t("meta", sub_c)}; opacity: {0.85 if team else 1}">{small}</span></span>')
    cap = (149 - 24 - 14) / 15 * 0.98
    def names(ns, tm, align):
        d = f'<span style="width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: {tm[1]}"></span>'
        out = ''
        for x in ns:
            nm = f'<span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; {t("bodyStrong")}">{fit_name(x, cap)}</span>'
            out += (f'<span style="display: flex; align-items: center; gap: 6px; justify-content: {"flex-end" if align == "right" else "flex-start"}; line-height: 1.3">'
                    f'{(nm + d) if align == "right" else (d + nm)}</span>')
        return out
    def side(ns, tm, on, align):
        return (f'<span style="flex: 1; min-width: 0; padding: 8px 12px; display: flex; flex-direction: column; justify-content: center; gap: 2px; '
                f'background: {tm[3] if on else "#FFFFFF"}">{names(ns, tm, align)}</span>')
    return (f'<div style="border-radius: 12px; overflow: hidden; background: #FFFFFF; border: 1.5px solid {light["line"]}">'
            f'<div style="display: flex; justify-content: space-between; padding: 8px 12px 6px; {t("label", light["quiet"])}"><span>Match {n}</span><span>{pts}</span></div>'
            f'<div style="display: flex; min-height: 60px; border-top: 1px solid {light["ground"]}; border-bottom: 1px solid {light["ground"]}">'
            f'{side(names_a, team_a, leader == "a", "right")}{center}{side(names_b, team_b, leader == "b", "left")}</div>'
            f'<div style="padding: 8px 12px 10px">{swing_bar(results, team_a[1], team_b[1], glorious)}</div></div>')

def outcome_row(names=None, team=None, chosen=False, dim=False):
    """DRAWN (after today's OutcomeChoiceRow, 4 Dec): hole outcome entry. A side (team avatars and names) or, with no
    names, Halved (the = glyph). Chosen: the team's tint and a ring in its color, a filled check; the others dim."""
    light = MODES['light']
    if names is None:
        lead = (f'<span style="width: 36px; height: 36px; border-radius: 50%; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; '
                f'background: {light["raised"]}; {t("score")}">=</span>')
        label = f'<span style="{t("rowTitle")}">Halved</span>'; tint, ring = CHOSEN_FILL, PENP
    else:
        av = lambda x: (f'<span style="width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; background: {team[1]}; display: inline-flex; align-items: center; justify-content: center; '
                        f'{t("chip", team[2])}">{x[0]}</span>')
        lead = '<span style="display: flex; flex-direction: column; gap: 4px">' + ''.join(av(x) for x in names) + '</span>'
        label = ('<span style="display: flex; flex-direction: column; gap: 4px; min-width: 0">' + ''.join(
            f'<span style="height: 26px; display: flex; align-items: center; {t("rowTitle")}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{fit_name(x, 11.0)}</span>' for x in names) + '</span>')
        tint, ring = team[3], team[1]
    chk = (f'<span style="width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; background: {ring}; color: #FFFFFF">{lu(I["check"], 16, 3)}</span>'
           if chosen else f'<span style="width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0; box-shadow: inset 0 0 0 2px {light["line"]}"></span>')
    look = f'background: {tint}; box-shadow: inset 0 0 0 2px {ring}' if chosen else f'background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {light["line"]}'
    return (f'<div style="display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 10px 14px; box-sizing: border-box; border-radius: 12px; {look}; opacity: {0.55 if dim else 1}">'
            f'{lead}<span style="flex: 1; min-width: 0">{label}</span>{chk}</div>')


def swing_legend(fill_a, fill_b):
    light = MODES['light']
    seg = lambda c: f'<span style="width: 18px; height: 5px; border-radius: 3px; background: {c}"></span>'
    return (f'<div style="display: flex; align-items: center; gap: 14px; {t("meta", light["quiet"])}">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">{seg(fill_a)}{seg(fill_b)}Won the hole</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">{seg(HALVED)}Halved</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px">{seg(light["line"])}To play</span></div>')

def side_score_row(names, team, score=None, chosen=False):
    """DRAWN (Zach, 4 Dec: 2v2 by strokes is one score per side): a side entered as ONE score for the hole, its best
    ball. Team avatars stacked, names by the ladder; the cell is blank, chosen (Pen) or filled."""
    light = MODES['light']
    if chosen: c = f'<span style="width: 48px; height: 44px; border-radius: 10px; background: {CHOSEN_FILL}; box-shadow: inset 0 0 0 2px {PENP}"></span>'
    elif score is None: c = f'<span style="width: 48px; height: 44px; border-radius: 10px; background: {light["ground"]}; box-shadow: inset 0 0 0 1.5px {light["line"]}"></span>'
    else: c = f'<span style="width: 48px; height: 44px; display: inline-flex; align-items: center; justify-content: center; {t("score")}">{score}</span>'
    av = lambda x: (f'<span style="width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; background: {team[1]}; display: inline-flex; align-items: center; justify-content: center; '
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

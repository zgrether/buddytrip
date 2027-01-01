# The Style guide page on the brand kit: every part rendered from ds.py. python3 docs/design/canvas/styleguide.py <outdir>
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ds import *
OUTDIR = sys.argv[1]
M = MODES
RULED, DRAWN, OPEN = ('Ruled', '#0F766E', '#D5F5F0'), ('Drawn', '#4B4D5C', '#DDE1E8'), ('Open', STATUS['waiting']['text'], STATUS['waiting']['wash'])

def badge(st):
    n, fg, bg = st
    return f'<span style="display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 10px; background: {bg}; {t("label", fg)}">{n}</span>'

def item(name, st, src, specimen, use='', w=None):
    width = f'width: {w}px; ' if w else 'flex: 1; min-width: 0; '
    return (f'<div style="{width}display: flex; flex-direction: column; gap: 10px; padding: 16px; box-sizing: border-box; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}">'
            f'<div style="display: flex; align-items: center; gap: 8px">{badge(st)}<span style="{t("rowTitle")}">{name}</span></div>'
            f'<div style="display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px; min-height: 40px">{specimen}</div>'
            + (f'<span style="{t("sub", M["dark"]["quiet"])}">{use}</span>' if use else '')
            + f'<span style="{t("meta", M["dark"]["quiet"])}; font-family: ui-monospace, Menlo, monospace; font-size: 11.5px">{src}</span></div>')

def row(*items):
    return f'<div style="display: flex; gap: 14px; align-items: stretch">{"".join(items)}</div>'

def section(label, body):
    return f'<div style="display: flex; flex-direction: column; gap: 10px"><span style="{t("label", M["dark"]["quiet"])}">{label}</span>{body}</div>'

def board(fname, title, intro, body, h):
    html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Style guide: {title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONT_LINK}
<style>
body{{margin:0}}
</style>
</helmet>
<div style="width: 1600px; height: {h}px; box-sizing: border-box; padding: 44px 56px; background: {M["dark"]["ground"]}; color: {INK}; {SYS}; display: flex; flex-direction: column; gap: 22px">
  <div style="display: flex; flex-direction: column; gap: 6px">
    <div style="{ARCH}; font-size: 40px; line-height: 1; text-transform: uppercase">{title}</div>
    <div style="{t("body", M["dark"]["quiet"])}; max-width: 1200px">{intro}</div>
  </div>
  {body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":1600,"height":{h}}}}}'>
class Component extends DCLogic {{
  renderVals() {{ return {{}}; }}
}}
</script>
</body>
</html>
'''
    open(os.path.join(OUTDIR, fname), 'w').write(html)
    return fname

def sw(hexv, name, note='', text=INK, border=False):
    bd = f'box-shadow: inset 0 0 0 1px {M["dark"]["line"]}; ' if border else ''
    return (f'<div style="width: 118px; display: flex; flex-direction: column; gap: 6px"><div style="height: 56px; border-radius: 10px; background: {hexv}; {bd}"></div>'
            f'<span style="{t("chip")}">{name}</span><span style="{t("meta", M["dark"]["quiet"])}; font-family: ui-monospace, Menlo, monospace">{hexv}</span>'
            + (f'<span style="{t("meta", M["dark"]["quiet"])}">{note}</span>' if note else '') + '</div>')

LEGEND = (f'Every part is marked {badge(RULED)} a ruling names it, {badge(DRAWN)} in use on approved boards but never ruled on its own, '
          f'or {badge(OPEN)} not defined: ask Zach before using it. Rendered from <code>docs/design/canvas/ds.py</code>; the drawings use the same file.')

# ---------------------------------------------------------------- 1. Color --------------------------------------------------------
def mode_strip(mode):
    m = M[mode]
    vals = [('band', 'Band'), ('band_text', 'Band text'), ('band_quiet', 'Band quiet'), ('band_line', 'Band line'), ('ground', 'Ground (page)'), ('card', 'Card'), ('raised', 'Raised'), ('line', 'Line'), ('quiet', 'Quiet text')]
    return ''.join(sw(m[k], n, border=m[k].upper() in ('#FFFFFF', '#F4F3EE')) for k, n in vals)
color = (
  section('Brand', row(item('Ink, Paper, Pen, Pen on Paper', RULED, 'PALETTE.md · The idea',
        sw(INK, 'Ink', 'Text, scores') + sw(PAPER, 'Paper', 'Text on Ink, the logo, marketing', border=True) + sw(PEN, 'Pen', 'Fills, always Ink text') + sw(PENP, 'Pen on Paper', 'Lines and links on light') + sw(CHOSEN_FILL, 'Chosen fill', 'A chosen choice'),
        'Pen is for the person: anything you write, tap or fill in. Never a team, a score tile or a status. Bright Pen is never text on a light surface (1.55:1).'))) +
  section('Neutrals: one look, Ink bands on a cool page', row(
        item('The page and its parts', RULED, 'PALETTE.md · Neutrals · ruling 12; one look, P0-116 (15 Dec)', mode_strip('dark'), 'Ink bands; the cool light slate page; white cards. Inside the bands: card #1A1D2E, raised #272B40. Faint #A5AAC0 is for placeholders and disabled text only. Light mode (white bands, a warm page) was retired 15 Dec.'),
        )) +
  row(item('Sheets and dialogs', RULED, 'ds.FLOAT · Zach, 18 Dec (was Paper, 1 Dec)', sw(FLOAT, 'Float', 'Sheets, dialogs') + sw(FLOAT_LINE, 'Float line', 'Handle, rules inside') + sw('#FFFFFF', 'Card', 'Rows inside a sheet', border=True), 'The same cool gray as the page, over a scrim. Warm Paper is no longer a surface in the app.')) +
  section('Teams and crews: the eight, and their tints', row(item('A solid color is a team or a crew', RULED, 'PALETTE.md · Teams · Tints',
        ''.join(f'<div style="width: 118px; display: flex; flex-direction: column; gap: 6px"><div style="height: 40px; border-radius: 10px; background: {f}; display: flex; align-items: center; justify-content: center; {t("score", tx)}">8</div><div style="height: 22px; border-radius: 6px; background: {tn}"></div><span style="{t("chip")}">{n}</span><span style="{t("meta", M["dark"]["quiet"])}; font-family: ui-monospace, Menlo, monospace">{f} · {tn}</span></div>' for n, f, tx, tn in TEAMS),
        'Fill with its text color, then its tint (26% over white) for game and itinerary tiles. Cyan is gone; hues 150°–205° belong to Pen.'))) +
  section('Signals and status', row(
        item('Live and Won', RULED, 'PALETTE.md · Signals', live() + live(True).join(['<span style="background: #10121F; padding: 8px; border-radius: 8px">', '</span>']) + won() + won('1st'), 'Live: red with its dot and word, always. Gold only ever means won.'),
        item('Waiting and Danger', RULED, 'PALETTE.md · Status', status('Pending') + status('Suggested', dashed=True) + status('Declined', 'danger') + f'<span style="{t("chip", STATUS["waiting"]["text"])}">Pending until an admin approves</span>',
             'Never a fill: text, a faint wash and a line. Waiting is dashed when it waits on you. These two are the only statuses.')))
)
f1 = board('Sg-1-Color.dc.html', 'Style guide · Color', LEGEND, color, 1500)

# ---------------------------------------------------------------- 2. Actions and choices ------------------------------------------
GEARI = '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'
acts = (
  section('Actions are pill buttons', row(
      item('Settle', RULED, 'BRAND.md · The app look', btn('Confirm') + btn('Finish') + btn('Start · 3 playing', size='full'),
           'Solid Pen, Ink text: the one action that settles something (Confirm, Vote, Finish, Score hole 10). Small (34px, chip type) in cards and bands; full (52px, button type) for the page’s main action.'),
      item('Everything else', RULED, 'BRAND.md · The app look', btn('Decline', 'outline') + btn('Not this time', 'outline') + btn('Cancel', 'outline', 'full'),
           'Outlined in Line on a card.'))) +
  row(item('Delete', RULED, 'PALETTE.md · Status (Danger)', btn('Delete game', 'danger') + btn('Delete', 'danger', 'full'), 'Outlined, red text. Never a red fill. It asks first (D29 (8)).'),
      item('Add a row', DRAWN, 'Which crew?, Players, Who’s playing', btn('+ New crew', 'add', 'full') + btn('+ Add a player', 'add', 'full'), 'Dashed Faint outline, Ink text, 48px, radius 12. Adds to the list above it.'),
      item('Text action', RULED, 'PALETTE.md rule 5', link('See all') + '<span style="background: #10121F; padding: 8px 12px; border-radius: 8px">' + link('Finish', 'dark', True) + '</span>', 'Pen on Paper on a light surface; Pen inside an Ink band.')) +
  row(item('The +', RULED, 'BRAND.md · The app look', plus() + plus(44), 'Solid Pen with an Ink plus. The app’s main action, centered in the bottom bar on every screen.'),
      item('Round icon button', DRAWN, 'Trip header dock (D29 (9))', round_icon('dir') + round_icon('house'), 'Inside a band only: the band’s raised value, 34px, a lucide icon. Each has an aria-label.')) +
  section('Choices are chips', row(
      item('Choice', RULED, 'BRAND.md · The app look', choice('Yes', True) + choice('Maybe') + choice('No') + choice('Fri', True) + choice('Sat'),
           'Outlined when not chosen. Chosen: pale Pen fill, Pen-on-Paper outline and a check, never the solid fill. Chosen by color, never by weight.'),
      item('Choice row', DRAWN, 'Which crew? (D32)', '<div style="width: 360px; display: flex; flex-direction: column; gap: 6px">' + choice_row('Poker night', 'Gina, Jo, Lu', True, dot('#8B3DFF', 'spade')) + choice_row('BBMI', '14 people', False, dot('#167F2F', 'golf')) + '</div>',
           'A radio row in a sheet: rowTitle and sub, the chosen one takes the choice look.'),
      item('Crew dot', RULED, 'D32 (1 Dec); D42 (20 Dec)', dot('#8B3DFF', 'spade').join(['<span style="background: #10121F; padding: 8px; border-radius: 8px; display: inline-flex; gap: 10px">', no_crew_dot() + '</span>'])
           + '<span style="display: inline-flex; gap: 10px; padding: 8px; margin-left: 10px">' + ''.join(dot(h, '', 30, chosen=h == '#8B3DFF') for _, h in CREW_COLORS[4:]) + '</span>',
           'In a band: the crew’s color and its mark, on the right, with no ring; dashed with no crew. Tap to change the crew. In a color or icon picker, the chosen one rings in Pen.')))
)
f2 = board('Sg-2-Actions.dc.html', 'Style guide · Actions and choices', LEGEND, acts, 1090)

# ---------------------------------------------------------------- 3. Bands and navigation ---------------------------------------
def phone_top(mode, strip, tabs, title='BBMI 2027'):
    m = M[mode]
    right = f'<span style="padding-right: 6px">{dot(strip, "⛳") if strip else no_crew_dot()}</span>'
    return f'<div style="width: 390px; border-radius: 14px; overflow: hidden; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}; background: {m["ground"]}">{header_band(mode, title, strip, right, True, tabs)}<div style="height: 90px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">{section_label("Today", mode)}<span style="{t("rowTitle")}">Golf · Kiva Dunes</span></div></div>'
def phone_bottom(mode):
    m = M[mode]
    # a card running under the bar, so the bar's fade (Zach, 15 Dec) shows what it's for
    under = (f'<div style="height: 64px; padding: 12px 12px 0; overflow: hidden"><div style="height: 72px; border-radius: 14px; background: #FFFFFF; padding: 12px 14px; box-sizing: border-box">'
             f'<span style="{t("rowTitle")}">End this crew</span></div></div>')
    return f'<div style="width: 390px; border-radius: 14px; overflow: hidden; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}; background: {m["ground"]}">{under}{bottom_bar(mode)}</div>'
bands = (
  row(item('Top band, dark mode', RULED, 'BRAND.md · The app look · D32', phone_top('dark', '#167F2F', ['Itinerary', 'Crew', 'Receipts']),
           'Ink. Back, the title (as typed), the crew dot on the right. Inside a crew, its color runs along the top as a 5px strip. Folder tabs below.', 440),
      item('Top band, light mode', RULED, 'BRAND.md · The app look · D32', phone_top('light', '#167F2F', ['Itinerary', 'Crew', 'Receipts']),
           'White with a Line border. Everything else is the same.', 440),
      item('No crew', RULED, 'D32 (1 Dec)', phone_top('dark', None, None, 'Score sheet'), 'No strip, and the dot is dashed.', 440)) +
  row(item('Folder tabs', RULED, 'BRAND.md · D30', f'<div style="width: 390px; background: #10121F; padding-top: 10px; border-radius: 10px 10px 0 0">{folder_tabs(["Games", "Teams", "Settings"], 0, "dark")}</div>',
           'The chosen tab takes the page color and rises into the band with curved feet, casting a small shadow up and to the sides like a file folder’s tab, and the page’s whole top edge casts it too, so tab and page read as one sheet (11 Dec); the blank line marks it. The rest are quiet text. Chosen by color, not weight. Used for a trip’s sections, the Cup side and a score sheet (Scores · Rules · Players · Settings).', 440),
      item('Bottom bar, dark mode', RULED, 'D5 · D30', phone_bottom('dark'), 'Home · Crews · + · Events · You. Chosen in Pen; the rest in band quiet; labels in the meta role. A fade above it, part of the bar, shows anything scrolling under it (Zach, 15 Dec).', 440),
      item('Bottom bar, light mode', RULED, 'D5 · D30', phone_bottom('light'), 'Chosen in Pen on Paper.', 440)) +
  row(item('Crew header', RULED, 'Zach, 11 Dec', f'<div style="width: 390px; border-radius: 14px; overflow: hidden; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}">{crew_header("Mom, Dad &amp; me", "#C2410C", "🏠", ["Zach", "Mom", "Dad", "Kate"], tabs=["Current", "Coming up", "Stats", "History"])}</div><div style="height: 12px"></div><div style="width: 390px; border-radius: 14px; overflow: hidden">{crew_header("Mom, Dad &amp; me", "#C2410C", "🏠", [], page="Members", right=btn("Email", "outline", mode="light", on_band=True))}</div>',
           'A crew page’s top, in place of the band: a crew is its own community. The crew’s color at 32% over white with a 55% edge (the team fill, for a crew) and its 5px strip; the crew dot and its name; the settings gear in the top right; under the name, the faces (the first five, then +N), which open People. Its four folder tabs: Current, Coming up, Stats, History. Below: a page inside the crew (Members, Settings) keeps the header, with the page’s name as a secondary heading where the faces sit and its action as an outline button on the band. A game keeps only the strip, and its settings stay a modal (11 Dec).', 440))
)
f3 = board('Sg-3-Bands.dc.html', 'Style guide · Bands and navigation', LEGEND + ' Below the bands, both modes are the same: cards, tints, chips, the blank line and Pen.', bands, 1340)

# ---------------------------------------------------------------- 4. Sheets, lists, tiles ------------------------------------------
GOLF = glyph('stroke-play', 24)
FOOD = lu(I['food'], 22)
sheets = (
  row(item('Bottom sheet', RULED, 'Zach, 1 Dec · D32 · color 18 Dec', '<div style="width: 390px">' + sheet('Which crew?', '<div style="display: flex; flex-direction: column; gap: 6px">' + choice_row('Mom, Dad &amp; me', 'Mom, Dad, Kate', False, dot('#F56A0B', '🏠')) + choice_row('Poker night', 'Gina, Jo, Lu', True, dot('#8B3DFF', '🃏')) + '</div>' + btn('+ New crew', 'add', 'full').replace('display: inline-flex', 'display: flex'), None) + '</div>',
           'The cool page gray over a scrim (Zach, 18 Dec; was Paper): a handle, the sheetTitle, rows, then at most one full button. Tapping outside closes it.', 460),
      item('List row and fields', DRAWN, 'Itinerary, crews, Who’s playing', '<div style="width: 390px; display: flex; flex-direction: column; gap: 10px">' + section_label('Players') +
           f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; background: #fff; box-shadow: inset 0 0 0 1.5px {M["dark"]["line"]}">{tile(GOLF, "#C2DEC9")}<span style="display: flex; flex-direction: column"><span style="{t("rowTitle")}">Golf · Kiva Dunes</span><span style="{t("sub", M["dark"]["quiet"])}">Fri Apr 16 · Stroke play · 8:10</span></span></div>'
           + input_field('Type a name') + '</div>',
           'A section label (sentence case in source), white cards with a Line edge, rowTitle over sub. Fields are 16px.', 460),
      item('Tiles', RULED, 'PALETTE.md · Tints · stage rule', tile(GOLF) + tile(GOLF, '#C2DEC9') + tile(FOOD) + tile(FOOD, '#FCD8C0') +
           score_tile(3, '#2A62F0', '#FFFFFF') + score_tile(2, M['dark']['raised'], INK) + score_tile(5, WON['fill'], INK),
           'An Ink glyph on a tint, grey until it earns it: a game once scoring is on, an itinerary item once Confirmed. Scores sit on their team’s fill; gold for the winner.', 460)) +
  row(item('A person', RULED, 'Zach, 1 Dec', '<div style="display: flex; flex-direction: column; gap: 10px">' + person('Gina') + person('Lou') + person('Sam', size=36) + '</div>' +
           '<div style="display: flex; gap: 8px; align-items: center">' + avatar('Gina', size=28) + avatar('Dad', size=36) + avatar('Kate', size=44) + avatar('Zach', size=36, icon='trophy') + avatar('Mom', size=36, icon='flower') + '</div>',
           'Their avatar and their name, as typed. With no photo the avatar is their first initial, Paper on Ink, by default; a person who picked an icon gets it as a line icon, Paper on Ink (ruled 11 Dec). The face shows no state: on Who’s playing, in or out is the row’s choice look.', 460))
)
def _pts(n): return f'<span style="{t("label", M["dark"]["quiet"])}; white-space: nowrap">{n} pts</span>'
def _proj(a, b): return (f'<span style="display: flex; gap: {RESULT_GAP}px">' + ''.join(f'<span style="width: {RESULT_COLW}px; display: flex; justify-content: center">{projection_pill(tm[1], v)}</span>' for tm, v in ((TEAMS[5], a), (TEAMS[0], b))) + '</span>')
stage_list = (f'<div style="width: 390px; box-sizing: border-box; padding: 12px; border-radius: 12px; background: {M["dark"]["ground"]}; display: flex; flex-direction: column; gap: 8px">'
  + result_head([('A', TEAMS[5]), ('B', TEAMS[0])]) + done_row('Cornhole', 'yard-game', result_cells([('A', TEAMS[5]), ('B', TEAMS[0])], [2, 0]), last=True)
  + section_label('Live') + game_row('Singles', '2 UP thru 13', 'live', 'match-play', '#C2DEC9', _proj(3, 0), mine=True)
  + game_row('Euchre', '', 'live', 'card-game', '#F1C1C9', _proj(1, 1))
  + section_label('Ready for play') + game_row('Rack-n-stack', '', 'ready', 'rack-n-stack', '#C2DEC9', _pts(8))
  + section_label('Setting up') + game_row('Trivia', 'Turn on scoring', 'setup', 'any-game', None, _pts(3), action=True)
  + game_row('Game 4', 'Pick the kind', 'new', 'any-game', None, _pts(2), action=True) + '</div>')
sheets += row(item('A game list, stage by stage', RULED, 'Zach, 16 Nov · brand kit “Game list · stage by stage” (B) · ds.game_row', stage_list,
  'One row, four stages, and finished games as flat done rows on top (Zach, 6 Dec; the old “final” card retired 10 Dec). New is dashed; setting up is a white card with a grey tile; ready takes the tint; live adds the Live pill and one line, your own standing, with the ▲ projection on the right. The pale Pen card is a highlight, never a background: your game among the cup’s, and nowhere everything is yours (Home). The next step someone can take reads in Pen, bold. The full set of states, by context: the wireframes’ “Game card · every state”.', 520))
sheets += row(item('Series length', RULED, 'Zach, 18–19 Dec · P0-110 · ds.series_length', '<div style="width: 360px; display: flex; flex-direction: column; gap: 8px">' + section_label('Series length') + series_length('open') + '</div>' + '<div style="width: 360px">' + series_length('first', sides=2) + '</div>' + '<div style="width: 360px">' + series_length('first', sides=3) + '</div>', 'Each a button with its line; the chosen one shows its numbers (Game count: its games; Best of / First to: both numbers side by side, each following the other, so nobody does the math. Best of holds for two sides only: with three or more it is plain First to. A new series asks the length before Who’s playing, so it shows Best of / First to, and three or more picked leaves First to). The settings row reads series_length_value: Open ended · 10 games · Best of 3, first to 2.'))
def _face_grid():
    q = M['dark']['quiet']
    head = ''.join(f'<span style="{t("meta", q)}; text-align: center">{h}</span>' for h in ('', 'Playing', 'Sitting out'))
    rows = ''
    for who, nm, st in (('Member', 'Mom', ''), ('Pending', 'Jo', 'pending'), ('Name only', 'Lou', 'name')):
        cells = [person_face(nm, st or 'in'), person_face(nm, (st + '-out') if st else 'out')]
        rows += f'<span style="{t("chip")}; align-self: center">{who}</span>' + ''.join(f'<span style="display: flex; justify-content: center">{c}</span>' for c in cells)
    rows += f'<span style="{t("chip")}; align-self: center">Captain</span><span style="display: flex; justify-content: center">{person_face("Lee", "captain", fill="#2A62F0")}</span><span></span>'
    grid = f'<div style="display: grid; grid-template-columns: 90px repeat(2, 80px); gap: 10px 6px; align-items: start">{head}{rows}</div>'
    before = ''
    return f'<div style="width: 420px"><div style="padding: 16px; border-radius: 14px; background: {M["dark"]["ground"]}">{grid}</div>{before}</div>'
sheets += row(item('Faces', RULED, 'Zach, 18 Dec (comment) · ds.person_face, FACES', _face_grid(), 'Three things on a face, each carried by one thing. Fill says who they are, from today’s Crew tab avatars: a member (Ink, or a team color), pending (the amber mail badge: an email with no account yet), or a name only (white, grey letter). The ring says whether they’re picked on this page: a thick, bright Pen ring with a soft halo is picked, and it lives only on the picker (playing; on other pickers, in the competition or helping); no ring is sitting out. Nothing else changes, so who they are reads the same either way; that is the fill’s job, never the ring’s. There is no Asked: today nobody accepts anything, so the only wait is pending. A badge adds a role: the gold star is captain. The check badge is retired. Used wherever people are picked to take part: Who’s playing, a competition’s Who’s in, Who helps decide (picked there is helping; there is no Helping word). Picking is opt in, so only you start picked. Not pickers, so no ring: a new crew’s people, a team board, a members list.'))
sheets += row(item('Add a name', RULED, 'Zach, 19 Dec · ds.game_picker, ds.add_tile, ds.name_dialog', '<div style="width: 358px; padding: 16px; border-radius: 14px; background: ' + M['dark']['ground'] + '">' + game_picker([('Zach','in'),('Mom','in'),('Dad','out'),('Kate','pending-out')], [('Lou','name')]) + '</div>', 'At game time, Who’s playing has two short headers, each with one line right under it (never under the faces): Crew members (Pick who is going to play.) and Add names (names for this game only, and a + the size of a face). It opens a small dialog with one field, Cancel and Add; Add puts them in, picked. No email and no invite at game time: that happens ahead of time on the crew’s page. With no crew there is only Add names (Add everyone who’s playing.): you, the names, and the +.'),
              item('Score sheet preview', DRAWN, 'Zach, 19 Dec · ds.sheet_preview', '<div style="width: 358px; padding: 16px; border-radius: 14px; background: ' + M['dark']['ground'] + '">' + sheet_preview(['Zach', 'Christopher', 'Alexandra', 'Bartholomew']) + '<div style="height: 12px"></div>' + sheet_preview(['Zach', 'Mom', 'Dad', 'Kate'], partners=True) + '<div style="height: 12px"></div>' + sheet_preview(['Zach', 'Christopher', 'Alexandra', 'Bartholomew'], partners=True) + '</div>', 'Under Who’s playing, the real header of the score sheet you’re about to start (score_table’s names over the Ink rule), filled in the order people are picked; one line says how to reorder: tap and hold a name and drag it to another slot. People go by their names, never You. Every name narrows and shrinks together until the longest fits (fit_names), never below 12px. Top: four players. Then partners, “Zach & Mom”, one column a side, as Canasta was ruled; a pair too long for one line wraps after its & before anything shrinks (bottom). Not on golf.'),
              item('Name dialog', RULED, 'Zach, 19 Dec · ds.name_dialog', '<div style="padding: 24px; border-radius: 14px; background: rgba(16,18,31,.45)">' + name_dialog('Lou') + '</div>', 'A centered card, not a sheet, because it holds one field. Cancel and Add side by side.'))
sheets += row(item('People picker', RULED, 'Zach, 18 Dec, brought up to date 20 Dec · P0-125 · ds.people_picker, ds.person_face', '<div style="width: 358px; padding: 16px; border-radius: 14px; background: ' + M['dark']['ground'] + '">' + people_picker([('Zach','in'),('Mom','in'),('Jo','pending',None,'Dec 17'),('Dad','out'),('Kate','out'),('Lee','pending-out',None,''),('Lou','name-out')], label='Player pool', hint='Pick who helps decide.', manage='p-Members.dc.html') + '</div>', 'Away from game time (a competition’s Who’s in, Who helps decide): the crew’s faces are the Player pool, under a header with one line right under it and Manage right-justified on it; faces as in Faces. Manage goes to the crew’s Members page, the one place someone new is added to the crew (adding them straight from a trip or a competition is Later). A competition’s Who’s in and a trip also keep Add names under the pool, as at game time: a name only, a placeholder in that event (Who helps decide doesn’t: a name can’t see the trip). Later, the Members page lists those placeholders and asks, for each, one of the members or invite as new. A pending person can be picked and takes part once they join, so nobody has to come back for them; their invite line sits under the name, in Members’ words (pending invite, then invited Dec 17). A search box goes above the faces only at 20 or more people. At game time it’s Add names instead (Add a name). What a page adds (teams, standings) goes below it.'), item('Add someone sheet', RULED, 'Zach, 18 Dec; 20 Dec: from the crew only · P0-125 · ds.add_someone_sheet, ds.pool_sheet', '<div style="width: 390px">' + add_someone_sheet('members', name='Jo') + '<div style="height: 12px"></div>' + add_someone_sheet('members', name='Jo', email='jo@mail.com', check='invite') + '<div style="height: 12px"></div>' + add_someone_sheet('members', added='Georgina Craig') + '<div style="height: 12px"></div>' + pool_sheet('trip', [('Daniel','in'),('Hank','out'),('Mike','pending-out',None,''),('Anthony','out')], names=[('Lou','name')]) + '<div style="height: 12px"></div>' + invite_nudge(1) + '<div style="height: 8px"></div>' + invite_nudge(1, follow=True) + '<div style="height: 10px; display: flex; flex-direction: column"></div>' + invite_state('dad.r@gmail.com') + '<br>' + invite_state('jo@mail.com', 'Dec 17') + '</div>', 'Someone new is added on the crew: its Members page and a new crew. The title says where they’re added: Add to crew. A name, then + Add an email (optional); the account check answers whether they have an account and, if not, that we’ll invite them. Nothing else explains the email. It never sends: the person’s line says pending invite until Send invites opens today’s Email the crew dialog, then invited and the date; Follow up does the same for anyone who hasn’t joined. A trip adds from its Player pool instead (third): Add someone to the trip, the crew’s people to tap in, Manage for anyone new to the crew, and Add names for a name on this trip only. At game time there is no sheet: see Add a name.'))
sheets += row(item('Members list', RULED, 'Zach, 11 Dec (the crew’s Members page); a part since 20 Dec · ds.member_list, ds.member_row', '<div style="width: 358px; padding: 16px; border-radius: 14px; background: ' + M['dark']['ground'] + '; display: flex; flex-direction: column; gap: 18px">' + member_list('Crew · 5', [member_row('Zach', 'Flying · lands Thu 3:40 PM', 'Organizer', first=True), member_row('Tony', 'Driving · Thu', 'Organizer'), member_row('Bill', invite_state('bill.s@gmail.com', 'Dec 17'), 'Organizer', state='pending'), member_row('Ray', invite_state('ray.p@gmail.com'), state='pending'), member_row('Frank', '<a style="' + t('chip', '#0F766E') + '; align-self: flex-start; text-decoration: underline">Add email</a>', state='placeholder', arrow=False)], right=btn('Email the crew', 'outline', 'small')) + '</div>', 'Where people are listed rather than picked: a crew’s Members page and a trip’s Crew tab. One list, ordered as today’s CrewTab: Admins on a crew, Organizers on a trip (whoever started it first; there is no Owner, D21), then members; within each, on the app, then pending, then placeholders. The avatar, the email and the invite line tell them apart, so no section headers (Zach, 20 Dec). A row is the avatar (pending keeps the mail badge), the name with a role chip after it, one line under (travel, an email, or the invite line), and a chevron to the person; a placeholder’s line is Add email. The crew’s Members page is the same one list (Members · N), admins first. Not a picker, so no ring.'))
f4 = board('Sg-4-Sheets.dc.html', 'Style guide · Sheets, lists and tiles', LEGEND, sheets, 5900)

# ---------------------------------------------------------------- 6. Score entry (proposed) ------------------------------------------
def phone_entry(table, line, panel):
    return f'<div style="width: 390px; box-sizing: border-box; padding: 12px; display: flex; flex-direction: column; gap: 10px; border-radius: 14px; background: {M["dark"]["ground"]}; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}">{table}{line}{panel}</div>'
Q = M['dark']['quiet']
P4 = ['Gina', 'Lou', 'Sam', 'Dad']
count_up = phone_entry(
    score_table(P4, [(1, [12, 8, -5, 20]), (2, [15, 0, 22, 9]), (3, [25, '', '', ''])], sel=(2, 0), totals=[52, 8, 17, 29], leader=0),
    entry_line(ask('Round 3', 'Gina'), sum_shown([10, 10, 5], 25)),
    keypad())
went_who = phone_entry(
    score_table(P4, [(1, [(0, '12 in hand'), (30, 'out', True), (0, '9 in hand'), (0, '9 in hand')]), (2, ['', '', '', ''])], totals=[0, 30, 0, 0], leader=1, row_h=40),
    entry_line(ask('Round 2', 'Who went out?')),
    who_went_out(P4))
went_left = phone_entry(
    score_table(P4, [(1, [(0, '12 in hand'), (30, 'out', True), (0, '9 in hand'), (0, '9 in hand')]), (2, [(26, 'out', True), (0, '14 in hand'), (0, '12 in hand'), ''])], sel=(1, 2), totals=[26, 30, 0, 0], leader=1, row_h=40),
    entry_line(ask('Round 2', 'Sam', 'what’s left in your hand?'), sum_shown([10, 2], 12)),
    keypad())
rest = phone_entry(
    score_table(P4, [(1, [6, 13, 3, 4]), (2, [13, 4, 6, ''])], sel=(1, 3), totals=[19, 17, 9, 4], leader=3),
    entry_line(ask('Round 2', 'Dad'), ''),
    keypad(rest=3))
GO_OUT_SAYS = {
  'They collect': 'Whoever goes out scores the points left in everyone else’s hand. Like Uno.',
  'The rest pay': 'Everyone else adds the points left in their own hand, and lowest total wins. Like Phase 10.',
  'Both': 'Everyone else loses their points and whoever goes out gains them all. Like Rummikub.',
}
rules = (f'<div style="width: 390px; box-sizing: border-box; padding: 20px 16px; display: flex; flex-direction: column; gap: 22px; border-radius: 14px; background: {M["dark"]["ground"]}; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}">'
         f'<div style="display: flex; flex-direction: column; gap: 10px">{section_label("Who wins")}<div style="display: flex; gap: 8px">{choice("Highest total", True)}{choice("Lowest total")}</div></div>'
         f'<div style="display: flex; flex-direction: column; gap: 10px">{section_label("When someone goes out")}<div style="display: flex; flex-wrap: wrap; gap: 8px">{choice("They collect", True)}{choice("The rest pay")}{choice("Both")}</div>'
         f'<span style="{t("sub", Q)}">{GO_OUT_SAYS["They collect"]}</span></div></div>')
entry = (
  row(item('The score table', RULED, 'Zach, 1 Dec · adopted as drawn', count_up.replace(keypad(), '').replace(entry_line(ask('Round 3', 'Gina'), sum_shown([10, 10, 5], 25)), ''),
           'A column per player, row numbers in meta, scores in the score role. The chosen cell is tinted like a chosen chip, at most 76px wide, and its name is underlined as wide. TOTAL in the label role; the leader in an Ink pill, at most 68px.', 460),
      item('Count up: the keypad', RULED, 'SCORE_SHEET_PATTERNS.md · The keypad', count_up,
           'Golf’s digits in the same place, with a narrow gray column each side. Right, the arithmetic: + · − · =. − first makes a number negative (Sam’s −5, in Ink, never red); between two numbers it subtracts. + counts a hand in pieces (10 + 10 + 5); = settles the sum without moving on. Left, the shortcuts: +1 · −1 · Rest. Above the keys, the round first, then who: Round 3: Gina. Only the total is kept, and no key is ever disabled.', 460),
      item('Rest, on a fixed pool', RULED, 'SCORE_SHEET_PATTERNS.md · Rest', rest,
           'Hearts. Rest is the third shortcut, under −1, and shows what it will put in (26 − 23 = 3). It shows on any sheet with a rule to fill by. Lowest total leads.', 460)) +
  row(item('Golf: the same keypad', RULED, 'Zach, 3 Dec: today’s golf keypad', phone_entry('', entry_line(ask('Hole 4', 'Ann'), ''), keypad(golf=True, chosen=5)),
           'Today’s golf keypad in look D: ⌫ bottom left, 10+ in the middle, Next under the 9, with +1 and −1 on the left (the 5 already in the cell becomes 6 in one press). Like Android’s number pad, the three digit columns are centered with a side column two thirds as wide on each side. The right column is kept for golf counters later (putts, an up and down). The count-up keypad above has the same digits in the same place.', 460),
      item('Golf: the last player on a hole', RULED, 'Zach, 29 Dec', phone_entry('', entry_line(ask('Hole 7', 'Kate'), ''), keypad(golf=True, chosen=6, next_hole=True)),
           'The last player still to score has a number in the box, so Next says Next hole and goes straight there, with its first player ready. While the box is empty it says Next and stays. The keypad never leaves between holes.', 460),
      item('Counting along with +1', RULED, 'Zach, 3 Dec', phone_entry(score_table(P4, [(1, [12, 8, -5, 20]), (2, [15, 3, '', ''])], sel=(1, 1), totals=[27, 11, -5, 20], leader=0), entry_line(ask('Round 2', 'Lou'), ''), keypad()),
           'For counting out loud, one press per point: on an empty cell +1 makes it 1, then 2, then 3, and −1 takes one back. The cell changes at once and stays chosen; Next moves on when the count is done. Mid-sum, +1 just adds “+ 1”.', 460),
      item('Rest on an empty round', RULED, 'Zach, 3 Dec', phone_entry(score_table(P4, [(1, [6, 13, 3, 4]), (2, [13, 4, 6, 3]), (3, ['', '', '', ''])], sel=(2, 0), totals=[19, 17, 9, 7], leader=3), entry_line(ask('Round 3', 'Gina'), ''), keypad(rest=26)),
           'Rest shows from the first entry. Pressed here it writes 26 for Gina and 0 for Lou, Sam and Dad, and stays on Gina; Next moves on. Pressed later it gives this cell what is left and 0 to anyone still empty. In Hearts one player taking all 26 is shooting the moon, which is still open.', 460)) +
  row(item('Between rounds: Finish game, and Low wins', RULED, 'Phase 2, 16a \u00b7 Zach, 29 Dec \u00b7 ds.finish_card', phone_entry(score_table(P4, [(1, [6, 13, 3, 4]), (2, ['', '', '', ''])], sel=(1, 0), totals=[6, 13, 3, 4], leader=2, low_wins=True) + '<div style="height: 10px"></div>' + finish_card('Sam leads with 3', 'After 1 round'), entry_line(ask('Round 2', 'Gina')), keypad()),
           'The card is above the keypad while the new round is empty, for whoever may finish the game, and asks first. Two tied are named, more are counted. Low wins is under TOTAL only when that is the setting.', 460),
      item('Golf: the round is in', RULED, 'Phase 2, 16e \u00b7 Zach, 29 Dec \u00b7 ds.round_in_card', phone_entry('', round_in_card(), ''), 'Where the keypad was. It names no winner and doesn\u2019t ask again.')) +
  row(item('Went out: who went out', RULED, 'SCORE_SHEET_PATTERNS.md · Went out', went_who,
           'Someone plays their last card. The first step, in place of the keypad: a choice row per player. Each cell shows the round’s result; whoever went out has their number in gold. Under They collect the points counted sit under the 0.', 460),
      item('Went out: points left in hand', RULED, 'SCORE_SHEET_PATTERNS.md · Went out', went_left,
           'Then each other player counts the cards still in their hand by the game’s values (in Uno a 7 is 7, a Skip 20, a Wild 50) and enters the total. Under They collect the cell shows 0, and Gina’s grows with each hand.', 460),
      item('Rules: how a round settles', RULED, 'SCORE_SHEET_PATTERNS.md · Went out', rules,
           'On the score sheet’s Rules tab. The chips stay short; the sentence under them explains the chosen one and changes as you tap. The other two say: “Everyone else adds the points left in their own hand, and lowest total wins. Like Phase 10.” · “Everyone else loses their points and whoever goes out gains them all. Like Rummikub.” Choosing The rest pay sets Who wins to Lowest total; it can be changed back.', 460))
)
# One round of Uno-style play, settled three ways. What people enter is the same in all three; only the cells differ.
HANDS = [('Gina', 'out'), ('Lou', 14), ('Sam', 12), ('Dad', 8)]
entered = (f'<div style="width: 280px; box-sizing: border-box; padding: 16px; display: flex; flex-direction: column; gap: 12px; border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}">'
           f'{section_label("Round 2, as entered")}'
           f'<div style="display: flex; justify-content: space-between; align-items: baseline"><span style="{t("body")}">Who went out?</span><span style="{t("bodyStrong")}">Gina</span></div>'
           + ''.join(f'<div style="display: flex; justify-content: space-between; align-items: baseline"><span style="{t("body")}">Points in {n}’s hand</span><span style="{t("score")}">{v}</span></div>' for n, v in HANDS[1:]) +
           f'<span style="{t("sub", Q)}">The same four answers whichever rule is set. Round 1, same way: Lou went out; Gina 12, Sam 9, Dad 9 in hand.</span></div>')
def settled(rule, r1, r2, totals, leader):
    tbl = score_table(P4, [(1, r1), (2, r2)], totals=totals, leader=leader, row_h=40)
    return (f'<div style="width: 370px; display: flex; flex-direction: column; gap: 10px">'
            f'<div style="display: flex">{choice(rule, True)}</div><span style="{t("sub", Q)}; min-height: 36px">{GO_OUT_SAYS[rule]}</span>{tbl}</div>')
three = ('<div style="display: flex; gap: 18px; align-items: flex-start">' + entered +
  settled('They collect', [(0, '12 in hand'), (30, 'out', True), (0, '9 in hand'), (0, '9 in hand')], [(34, 'out', True), (0, '14 in hand'), (0, '12 in hand'), (0, '8 in hand')], [34, 30, 0, 0], 0) +
  settled('The rest pay', [12, (0, 'out'), 9, 9], [(0, 'out'), 14, 12, 8], [12, 14, 21, 17], 0) +
  settled('Both', [-12, (30, 'out'), -9, -9], [(34, 'out'), -14, -12, -8], [22, 16, -21, -17], 0) + '</div>')
entry += row(item('Went out: one round, three ways', RULED, 'Zach, 2 Dec: how do they all work?', three,
  'Only the cells change. Whoever went out has their number in gold: going out wins the round, and gold means won. A round has a second line for everyone or for no one: under They collect the others read 0, so what they counted sits under it and the one who went out reads “out”; under the other two the number already says it, and the round stays one line. No minus signs unless the game writes them (Both, like Rummikub). Highest total wins under They collect and Both; lowest under The rest pay. Where a sheet is numbers only, they are right-aligned, ones over ones, with a minus left of its digits; a sheet with second lines centers its numbers under the names.', 1488))
# Entering and fixing a Went out round (They collect). Zach, 2 Dec: how do you get to Who went out, and what if a round is wrong?
R1 = (1, [(0, '12 in hand'), (30, 'out', True), (0, '9 in hand'), (0, '9 in hand')])
R2 = [(34, 'out', True), (0, '14 in hand'), (0, '12 in hand'), (0, '8 in hand')]
# A round from start to finish, as the scorekeeper (They collect). Zach, 2 Dec: is there a missing step?
S12 = [R1, (2, R2)]
step1 = phone_entry(
    score_table(P4, S12 + [(3, ['', '', '', ''])], totals=[34, 30, 0, 0], leader=0),
    entry_line(ask('Round 3', 'Who went out?')),
    who_went_out(P4))
step2 = phone_entry(
    score_table(P4, S12 + [(3, ['', '', (0, 'out', True), ''])], sel=(2, 0), totals=[34, 30, 0, 0], leader=0),
    entry_line(ask('Round 3', 'Gina', 'what’s left in your hand?'), ''),
    keypad())
step3 = phone_entry(
    score_table(P4, S12 + [(3, [(0, '12 in hand'), (0, '5 in hand'), (33, 'out', True), (0, '16 in hand')])], sel=(2, 3), totals=[34, 30, 33, 0], leader=0),
    entry_line(ask('Round 3', 'Dad', 'what’s left in your hand?'), f'<span style="{t("score")}">16</span>'),
    keypad())
entry += row(
  item('1 · A new round', RULED, 'Zach, 2 Dec: run a round as the scorekeeper', step1,
       'Next on the last hand of round 2 lands here: row 3 is empty and the panel asks Who went out? Tap Sam.', 460),
  item('2 · Straight to the first hand', RULED, 'Zach, 2 Dec: run a round as the scorekeeper', step2,
       'Tapping Sam is the step: there is no button. Sam’s cell shows a gold 0 with “out” under it at once, so the sheet shows who was chosen before any hand is typed. The panel turns into the keypad on the first player in the table who isn’t Sam (Gina). As each hand goes in, that cell reads 0 over “12 in hand” and Sam’s gold number grows.', 460),
  item('3 · Next, through everyone else', RULED, 'Zach, 2 Dec: run a round as the scorekeeper', step3,
       'Next moves along the row, skipping Sam: Gina, Lou, then Dad. On Dad, Next closes the round and the panel is back at step 1 for round 4. Every hand counted stays on the sheet, under its 0.', 460))
fix_hand = phone_entry(
    score_table(P4, [R1, (2, R2)], sel=(1, 2), totals=[34, 30, 0, 0], leader=0, row_h=40),
    entry_line(ask('Round 2', 'Sam', 'what’s left in your hand?'), ''),
    keypad())
fix_who = phone_entry(
    score_table(P4, [R1, (2, R2)], sel=(1, 0), totals=[34, 30, 0, 0], leader=0, row_h=40),
    entry_line(ask('Round 2', 'Who went out?')),
    who_went_out(P4, chosen='Gina'))
fix_then = phone_entry(
    score_table(P4, [R1, (2, ['', (20, 'out', True), (0, '12 in hand'), (0, '8 in hand')])], sel=(1, 0), totals=[0, 50, 0, 0], leader=1, row_h=40),
    entry_line(ask('Round 2', 'Gina', 'what’s left in your hand?'), ''),
    keypad())
entry += row(
  item('Fix a hand', RULED, 'Zach, 2 Dec: what if a round is wrong?', fix_hand,
       'Tap any cell in a played round and the keypad opens on what was typed there, not on the result: the points in Sam’s hand. Typing replaces it; Next puts it back and the round recomputes. Same as fixing a count-up cell.', 460),
  item('Fix who went out', RULED, 'Zach, 2 Dec: what if a round is wrong?', fix_who,
       'Tap the gold cell and the round’s first question comes back, with the answer given. A new round starts the same way: once the last hand is in, Next brings up Who went out? for the next round, and that is where the panel rests between rounds.', 460),
  item('Then the hand that’s missing', RULED, 'Zach, 2 Dec: what if a round is wrong?', fix_then,
       'Choose Lou instead and the sheet asks for the one number it no longer has, the points in Gina’s hand. Lou’s 14 is dropped (he went out, so he has no hand). Sam’s and Dad’s stay.', 460))
# Bid and make (Oh Hell): bids before the hand, then what each took. Exactly your bid: 10 + bid; otherwise 0.
NB = ' '
OH1 = (1, [(11, 'bid 1'), (10, 'bid 0'), (0, 'bid 1'), (10, 'bid 0')])
OH2 = (2, [(12, 'bid 2'), (0, 'bid 1'), (10, 'bid 0'), (10, 'bid 0')])
bid1 = phone_entry(
    score_table(P4, [OH1, OH2, (3, [(NB, 'bid 1'), (NB, 'bid 2'), (NB, NB), ''])], sel=(2, 2), totals=[23, 10, 10, 20], leader=0),
    entry_line(ask('Round 3', 'Sam', 'your bid?'), f'<span style="{t("score")}">0</span>'),
    keypad())
bid2 = phone_entry(
    score_table(P4, [OH1, OH2, (3, [(NB, 'bid 1'), (NB, 'bid 2'), (NB, 'bid 0'), (NB, 'bid 1')])], sel=(2, 0), totals=[23, 10, 10, 20], leader=0),
    entry_line(ask('Round 3', 'Gina', 'how many did you take?'), ''),
    keypad())
bid3 = phone_entry(
    score_table(P4, [OH1, OH2, (3, [(11, 'bid 1'), (12, 'bid 2'), (10, 'bid 0'), (NB, 'bid 1')])], sel=(2, 2), totals=[34, 22, 20, 20], leader=0),
    entry_line(ask('Round 3', 'Sam', 'how many did you take?'), f'<span style="{t("score")}">0</span>'),
    keypad())
entry += row(
  item('Bid and make · 1 · Bids', RULED, 'SCORE_SHEET_PATTERNS.md · Bid and make (drawn 3 Dec, ruled 6 Dec)', bid1,
       'Oh Hell, each for themselves. Before the hand the panel asks each player’s bid, “Round 3: Sam, your bid?”, and Next walks the row. Each bid shows as the cell’s second line while the top stays empty, so the sheet says who has bid.', 460),
  item('2 · Play the hand', RULED, 'SCORE_SHEET_PATTERNS.md · Bid and make', bid2,
       'With the last bid in, the panel waits on the first player’s take: nothing to tap while the hand is played. A wrong bid is fixed by tapping its cell.', 460),
  item('3 · What each took', RULED, 'SCORE_SHEET_PATTERNS.md · Bid and make', bid3,
       'Next walks the row again. The cell shows the result as it is typed (here, exactly your bid scores 10 + bid, otherwise 0; the game’s own rule sets it) over the bid. Tapping a played cell reopens what was taken.', 460))

# Count by kind (Canasta, partners): a panel of counts per side, in place of the keypad.
SIDES = ['Gina & Lou', 'Sam & Dad']
GO = [('None', 0), ('100', 100), ('Concealed 200', 200)]
CK1 = (1, ['1,370', '820'])
kind1 = phone_entry(
    score_table(SIDES, [CK1, (2, ['', ''])], sel=(1, 0), totals=['1,370', '820'], leader=0),
    entry_line(ask('Round 2', 'Gina & Lou'), f'<span style="{t("score")}">1,470</span>'),
    kind_panel([('Natural canastas', 500, 1), ('Mixed canastas', 300, 2), ('Red threes', 100, 1)], '100', GO, 170))
kind2 = phone_entry(
    score_table(SIDES, [CK1, (2, ['', ''])], sel=(1, 0), totals=['1,370', '820'], leader=0),
    entry_line(ask('Round 2', 'Gina & Lou', 'card points?'), f'<span style="{t("score", Q)}">250 − 80 = <span style="color: {INK}">170</span></span>'),
    keypad())
kind3 = phone_entry(
    score_table(SIDES, [CK1, (2, ['1,470', ''])], sel=(1, 1), totals=['2,840', '820'], leader=0),
    entry_line(ask('Round 2', 'Sam & Dad'), f'<span style="{t("score")}">465</span>'),
    kind_panel([('Natural canastas', 500, 0), ('Mixed canastas', 300, 1), ('Red threes', 100, 2)], 'None', GO, -35))
entry += row(
  item('Count by kind · 1 · One side’s hand', RULED, 'SCORE_SHEET_PATTERNS.md · Count by kind (drawn 3 Dec, ruled 6 Dec)', kind1,
       'Canasta, partners, a column per side. In place of the keypad, a row per kind: its value, a − count + stepper (the keypad’s side keys), and its points. Going out is a choice. The side’s total for the hand shows on the prompt line as rows change.', 460),
  item('2 · Card points', RULED, 'SCORE_SHEET_PATTERNS.md · Count by kind', kind2,
       'Card points are typed: tapping the box opens the keypad, where − and + do the counting (melded 250, minus 80 left in hand). Next puts the total back in the panel.', 460),
  item('3 · The other side', RULED, 'SCORE_SHEET_PATTERNS.md · Count by kind', kind3,
       'Next settles Gina & Lou’s hand (1,470 in the cell) and moves to Sam & Dad; card points can go negative (−35). Next on the last side closes the round. Tapping a played cell reopens its counts. The panel is taller than the keypad; a Canasta game is a handful of hands, so the table has room.', 460))
f6 = board('Sg-6-Entry.dc.html', 'Style guide · Score entry', 'From SCORE_SHEET_PATTERNS.md (PR #1722): proposed 1 Dec, worked through with Zach 1–3 Dec, ruled 3 Dec; Bid and make and Count by kind ruled 6 Dec. ' + LEGEND, entry, 5780)

# ---------------------------------------------------------------- 7. A team name beside a person's name (RULED 6 Dec: A)
TEAM = {x[0]: x for x in TEAMS}
def optA(name, team):
    return f'<span style="display: inline-flex; align-items: center; gap: 8px">{team_avatar(name, TEAM[team])}<span style="{t("rowTitle")}">{name}</span></span>'
def card(inner, w=390):
    return f'<div style="width: {w}px; box-sizing: border-box; padding: 12px; border-radius: 12px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {M["dark"]["line"]}; display: flex; flex-direction: column; gap: 10px">{inner}</div>'
def match_row(opt, a, b, ta, tb, status):
    side = lambda names, team: '<div style="display: flex; flex-direction: column; gap: 6px">' + ''.join(opt(n, team) for n in names) + '</div>'
    return card(f'<div style="display: flex; align-items: center; justify-content: space-between">{side(a, ta)}<span style="{t("score")}">{status}</span>{side(b, tb)}</div>')
def standings(opt, rows):
    return card(''.join(f'<div style="display: flex; align-items: center; justify-content: space-between">{opt(n, tm)}<span style="{t("score")}">{pts}</span></div>' for n, tm, pts in rows))
def header_cells(opt_kind, cols):
    cells = ''.join(f'<span style="display: flex; flex-direction: column; align-items: center; gap: 4px">{team_avatar(n, TEAM[tm], size=24)}<span style="{t("rowTitle")}">{n}</span></span>' for n, tm in cols)
    return card(f'<div style="display: grid; grid-template-columns: repeat({len(cols)}, 1fr); gap: 4px">{cells}</div>')
RB = [('Gina', 'Red'), ('Lou', 'Red'), ('Sam', 'Blue'), ('Dad', 'Blue')]
YP = [('Gina', 'Yellow'), ('Lou', 'Yellow'), ('Sam', 'Purple'), ('Dad', 'Purple')]
def opt_col(opt, kind, pairs):
    (a1, ta), (a2, _), (b1, tb), (b2, _) = pairs
    return ('<div style="display: flex; flex-direction: column; gap: 12px">'
            + match_row(opt, [a1, a2], [b1, b2], ta, tb, '2 UP')
            + standings(opt, [(a1, ta, '4½'), (b1, tb, '3½'), (a2, ta, '3'), (b2, tb, '2')])
            + header_cells(kind, pairs) + '</div>')
teams_body = (
  row(item('The avatar in the team color', RULED, 'Zach, 6 Dec (P0-98, option A) · ds.team_avatar', opt_col(optA, 'A', RB) + opt_col(optA, 'A', YP),
           'Inside a competition a person’s team shows on their avatar, as today’s trip competitions already do. No photo: the initial on the team color, in the team’s own text color; a photo takes a team-color ring. The name stays Ink, as typed, so it reads the same everywhere. Where nothing else on a row says the team and space is tight (a match row), the avatar shrinks to the team dot. The other option, the name on its team tint, was not chosen.', 860))
)
f7 = board('Sg-7-TeamName.dc.html', 'Style guide · A team name beside a person', 'Ruled 6 Dec (Zach, P0-98): the avatar in the team color. Shown in a 2v2 match card, a standings list and a score table header, with a dark pair (Red, Blue) and a light pair (Yellow, Purple). ' + LEGEND, teams_body, 760)
# ---------------------------------------------------------------- 8. Golf and competition parts (4 Dec) ---------------------------
BLU, RED, ORG = TEAMS[5], TEAMS[0], TEAMS[1]
D = M['dark']
def _band_bar(sa, sb, total, words):
    return (f'<div style="width: 358px; padding: 14px 16px; border-radius: 12px; background: {D["band"]}; display: flex; flex-direction: column; gap: 8px">'
            + clinch_bar(BLU[1], RED[1], sa / total if total else 0, sb / total if total else 0)
            + f'<div style="text-align: center; {t("sub", D["band_quiet"])}">{words}</div></div>')
_lab = lambda x: f'<span style="{t("meta", M["dark"]["quiet"])}">{x}</span>'
_col = lambda *xs: '<div style="display: flex; flex-direction: column; gap: 8px">' + ''.join(xs) + '</div>'
_g = lambda rowhtml: f'<div style="display: flex; align-items: center; gap: 6px">{grip()}<div style="flex: 1; min-width: 0">{rowhtml}</div></div>'
_pt = lambda n: f'<span style="{t("label", M["dark"]["quiet"])}; white-space: nowrap">{n} pts</span>'
_hole = lambda n, mark_html: f'<span style="display: flex; flex-direction: column; align-items: center; gap: 6px; width: 34px">{mark_html}<span style="{t("meta", M["dark"]["quiet"])}">{n}</span></span>'
SCORES = [(2, 4, 'Eagle'), (3, 4, 'Birdie'), (4, 4, 'Par'), (5, 4, 'Bogey'), (6, 4, 'Double')]
MC = [(1, ['Rob', 'Charlie'], ['Tyler', 'Matt'], list('ahabhaahbhbahbhha'), '3&1', None),
      (2, ['Samantha Ortiz-Reyes', 'Sam'], ['Chris', 'Pat O’Donnell'], list('abab'), None, None),
      (3, ['Kate', 'Jo'], ['Lou', 'Dad'], list('hhhh'), None, None),
      (4, ['Tom', 'Jerry'], ['Al', 'Ed'], [], None, '9:40')]
parts = (
  row(item('The clinch bar', RULED, 'Today’s CompetitionHero; Zach, 6 Dec (P0-89) · ds.clinch_bar, ds.hatch', _col(_band_bar(0, 0, 0, 'No points in play yet'), _band_bar(3, 2, 9, 'First to 5 wins'), _band_bar(5, 2, 9, 'First to 5 wins')),
           'On the band, under the two team blocks. Each team’s share of the points in play fills from its own end; the line at halfway stays put, so crossing it is the lead. While a game is live, what it would add runs on as a hatch (see Cup board parts). Under it, one status line in sub. Not a line of text instead (Zach, thread eb478217).', 420),
      item('Team faces, on a team board', DRAWN, 'Competition setup, 4 Dec (thread a7e4dd5b) · ds.face, ds.faces_grid, ds.captain_legend',
           _col(f'<div style="display: flex; justify-content: flex-end; width: 358px">{captain_legend()}</div>',
                f'<div style="width: 358px">' + faces_grid([face('Zach', BLU, True), face('Dad', BLU), face('Mom', RED), face('Kate')]) + '</div>'),
           'A team board’s faces, not a picker (picking people is the People picker, ds.person_face): in the captain’s order, a team member filled with the team’s color; someone on no team is dashed; the captain wears the gold star, explained by the legend at the top right of the Teams tab (thread 75a16feb).', 420),
      item('The grip and Reorder', DRAWN, 'Today’s Reorder toggle, made quiet (threads 2dec52ab, 040eaed7) · ds.grip, ds.reorder_button, ds.list_head',
           _col(f'<div style="width: 358px; padding: 10px; border-radius: 12px; background: {M["dark"]["ground"]}; display: flex; flex-direction: column; gap: 8px">'
                + list_head('Setting up', reorder_button()) + game_row('Trivia', 'Turn on scoring', 'setup', 'any-game', None, _pt(3), action=True) + '</div>',
                f'<div style="width: 358px; padding: 10px; border-radius: 12px; background: {M["dark"]["ground"]}; display: flex; flex-direction: column; gap: 8px">' + list_head('Setting up', reorder_button(True))
                + _g(game_row('Trivia', 'Turn on scoring', 'setup', 'any-game', None, _pt(3), action=True))
                + _g(game_row('Game 3', 'Pick the kind', 'new', 'any-game', None, _pt(2), action=True)) + '</div>'),
           'All Reorder does is show the grips, so it’s a quiet text action at the right end of the list’s first section label, never a button beside Add. On, it reads Done in Pen. Each row gets the six-dot grip and moves within its section; one order for the whole board. The same grip sets a roster’s order.')) +
  row(item('Score marks', RULED, 'Zach, 4 Dec: shapes without color · ds.score_mark', ''.join(_hole(n, score_mark(sc, par)) for sc, par, n in SCORES),
           'How far from par, the printed-card way, in Ink: a double circle for eagle or better, a circle for birdie, plain for par, a square for bogey, a double square for worse. The second line sits outside, so the number keeps its room.', 420),
      item('Glorious holes', RULED, 'Zach, 4 Dec (P0-80) · ds.glorious_mark', ''.join(f'<span style="display: flex; flex-direction: column; align-items: center; gap: 6px"><span style="{t("chip")}; font-size: 12px; height: 26px; display: inline-flex; align-items: center">{n}</span></span>' for n in (14, 15))
           + glorious_mark(16) + glorious_mark(17) + glorious_mark(18)
           + f'<span style="display: inline-flex; align-items: center; gap: 6px; margin-left: 10px; {t("meta", M["dark"]["quiet"])}">{glorious_mark()}Worth double</span>',
           'On the scorecard, a glorious hole’s number sits in an Ink diamond, inside the row’s own height. The hole selector keeps its ×2 tag. Match formats only: stroke play has no glorious holes.', 420),
      item('Outcome entry', DRAWN, 'After today’s OutcomeChoiceRow · ds.outcome_row', _col(
           f'<div style="width: 358px; display: flex; flex-direction: column; gap: 8px">' + outcome_row(['Kate', 'Jo'], ORG, chosen=True) + outcome_row(None, dim=True) + outcome_row(['Lou', 'Dad'], BLU, dim=True) + '</div>'),
           'Hole outcome entry, the default for match play: who won the hole, or Halved. Chosen takes the side’s tint, a ring in its color and a filled check; the other two dim. No OK: the tap saves.')) +
  row(item('The match card', DRAWN, 'Golf boards, 4 Dec (a stack of eight) · ds.match_card, ds.swing_bar, ds.swing_legend, ds.fit_name',
           '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; width: 100%">'
           + ''.join(f'<div style="width: 366px">{match_card(n, a, b, r, ORG, BLU, final=f, tee=tt)}</div>' for n, a, b, r, f, tt in MC)
           + f'<div style="grid-column: 1 / -1">{swing_legend(ORG[1], BLU[1])}</div></div>',
           'Each half holds names with their team’s dot; the middle holds the status in the leading team’s fill (3 UP / thru 15, AS, 3&1 / Final, a tee time, or a dash / Not started); the leader’s half is tinted. Never individual scores: in match play they mean nothing. Long names step down the app’s ladder (Samantha Ortiz-Reyes → S. Ortiz-Reyes). The & of a margin is set in the system face. Under it, the swing bar: a segment per hole in the winner’s color, glorious holes twice as wide.', 800),
      item('A side, one score', DRAWN, 'Zach, 4 Dec: 2v2 by strokes is one score per side · ds.side_score_row',
           f'<div style="width: 358px; border-radius: 12px; overflow: hidden; box-shadow: inset 0 0 0 1px {M["dark"]["line"]}">' + side_score_row(['Samantha Ortiz-Reyes', 'Sam'], ORG, 4) + side_score_row(['Chris', 'Pat O’Donnell'], BLU, chosen=True) + '</div>',
           'A 2v2 side entered by strokes takes one score for the hole, its best ball. Team avatars stacked, names by the ladder; the cell being entered takes the chosen look.', None))
)
f8 = board('Sg-8-GolfComp.dc.html', 'Style guide · Golf and competition parts', 'Parts this week’s drawings carried on their own, moved into ds.py so every board draws the same thing (Zach, thread 3146b688). Two are ruled; the rest are drawn and wait on a ruling. ' + LEGEND, parts, 1560)
# ---------------------------------------------------------------- 9. Game settings parts (P0-101, 4-6 Dec) ----------------------
_ph = lambda inner, w=358: f'<div style="width: {w}px; padding: 10px; box-sizing: border-box; border-radius: 12px; background: {D["ground"]}; display: flex; flex-direction: column; gap: 8px">{inner}</div>'
_card = lambda inner: f'<div style="border-radius: 14px; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {M["dark"]["line"]}; overflow: hidden">{inner}</div>'
USERS_I = '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'
SWORDS_I = '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" x2="19" y1="19" y2="13"/><line x1="16" x2="20" y1="16" y2="20"/><line x1="19" x2="21" y1="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" x2="9" y1="14" y2="18"/><line x1="7" x2="4" y1="17" y2="20"/><line x1="3" x2="5" y1="19" y2="21"/>'
ROT_I = '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'
TRASH_I = '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'
CHECKC_I = '<path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/>'
_blocked = f'<span style="{t("sub", M["light"]["quiet"])}">4 tee times · <b style="color: {PENP}; font-weight: 650">Pick the players</b></span>'
_hole_setting = (f'<span style="flex: 1; display: flex; flex-direction: column"><span style="{t("bodyStrong")}; font-size: 14px">How many holes</span>'
                 f'<span style="{t("sub", M["light"]["quiet"])}">16, 17 and 18</span></span>{stepper(3)}')
_tees = (tee_section('8:30', tee_match_row(1, 'Rob', 'Tyler', ORG, BLU, strokes=('b', 2)) + tee_match_row(2, 'Charlie', 'Matt', ORG, BLU), '4 players')
         + tee_section('8:40', tee_match_row(3, ['Grether', 'Bill'], ['Taj', 'Mingler'], ORG, BLU), '4 players')
         + tee_section('8:50', '', 'No matches yet'))
_on_band = lambda html: f'<div style="width: 390px; border-radius: 12px; overflow: hidden">{html}</div>'
settings_parts = (
  row(item('Settings that are locked', RULED, 'Zach, 29 Dec \u00b7 ds.settings_row(locked), ds.settings_locked',
           _ph(settings_zone('Game management') + settings_row(icon('flag'), 'No course', '18 holes', locked=True) + settings_row(icon('list-checks'), 'Format', 'Stroke play', locked=True)
               + special_rules_row() + settings_locked() + settings_zone('Player management') + btn('Add a player', 'add', 'full', mode='light', locked=True) + settings_locked()),
           'Golf with scores: the course and format can\u2019t change, and in skins nobody can join or leave. The line shows only while something is locked.', 420)) +
  row(item('The settings page: sections and rows', RULED, 'Today’s GameSettingsPage in look D (4 Dec) · ds.settings_zone, ds.settings_row, ds.chevron',
           _ph(settings_zone('Player management') + settings_row(USERS_I, 'Players', 'Both teams · all 6', chevron('down'))
               + settings_row(SWORDS_I, 'Matches', _blocked, chevron('down'), dashed=True)
               + settings_zone('Danger zone', danger=True) + settings_row(ROT_I, 'Reset scores', 'Clears every score. The players stay.', chevron(), tone='waiting')
               + settings_row(TRASH_I, 'Delete game', 'Removes the game and everything in it.', chevron(), tone='danger')),
           'One page in this order: Game management, the Game setup card, Itinerary (in a trip), Player management, Danger zone. A row still missing something is dashed, with its next step in Pen; that is how the page says what is missing. A game on its own puts Finish game last, just above the Danger zone (tone done; Zach, 29 Dec), and saves as you go; in a competition or trip the page has Cancel / Save.', 420),
      item('Total Points and Special rules', RULED, 'Zach, threads 29f24b21, 558da048 and 6 Dec · ds.total_points_row, ds.special_rules_row',
           _ph(total_points_row('Points per match', None, 8) + total_points_row('Points per match', 2, 8, customize=True)
               + special_rules_row() + special_rules_row('Two rounds of ten. Phones face down. Ties go to a sudden-death question.')),
           'Total Points: the title, the derived readout, the stepper; no readout until there is a match. Match play adds Customize: per-match boxes on the match rows, Split evenly to go back. Special rules is optional and instructional when empty; written, it shows its first line and opens the same sheet the game bar opens.', 420),
      item('Game setup', RULED, 'Zach, thread 5bb09f6e, 4 Dec · ds.game_setup_card, ds.setup_row',
           _ph(game_setup_card('blocked', [('How a hole is won', 'Tap the winner'), ('Modifiers', 'Last 3 holes double')]) + game_setup_card('ready')),
           'What can’t change once the game is played. Named in the game list’s words, Setting up or Ready for play, never Live and never Not live. Ready for play stays faint until every required row on the page is filled.')) +
  row(item('Modifiers', RULED, 'Zach, thread def387e8, 6 Dec · ds.modifier_card, ds.switch (switch is drawn)',
           _ph(modifier_card('Last holes count double', 'Every hole at the end is worth two, so a match can swing late.', True, _hole_setting)
               + modifier_card('Moving tee boxes', 'Birdie and you move back a tee; bogey or worse, up one. Par stays put.', False)),
           'A list of cards that stack, each with its switch, named by effect. A modifier’s own setting sits inside its card under a dashed Pen rule. Only Last holes count double exists in code; Moving tee boxes and Sabotage are drawn for later (Later-19).', 420),
      item('Tee times and matches', RULED, 'P0-101, Zach, threads 50297d2f, 703dbec1, 3399d689 · ds.tee_section, ds.tee_match_row, ds.match_name',
           _ph(_card(_tees)),
           'Tee times are headed sections in the one Matches card; + Add match opens the match builder (Singles or Doubles first). A match row: the grip, the names with team dots, vs, the number over 1V1 / 2V2. No ×: Remove match is in the builder. Strokes read like a spread, “+2” with the side that gets them. Drag between tee times, not capped at four.', 420),
      item('Handicap and confirming', RULED, 'Zach, thread 3399d689 and 6 Dec · ds.handicap_section, ds.confirm_card',
           _ph(handicap_section('Rob', ORG, 'Tyler', BLU, 'b', 2, 'Tyler gets strokes on holes 5 and 14')
               + confirm_card('Remove 8:40?', 'Match 3 moves to 8:30.')),
           'A match’s handicap lives in its builder, once both sides are filled; match play has no separate Handicaps row. Removing a match, a tee time or a player asks in place: the question, one line only when something else moves, Cancel and the action in danger.')) +
  row(item('The game bar, no tabs', RULED, 'Zach, 6 Dec · ds.game_bar',
           _col(_lab('Running it, a game on its own'), _on_band(game_bar('Rummy 500', crew=('#167F2F', '⛳'), strip='#167F2F')),
                _lab('Running it, in a competition'), _on_band(game_bar('Day 3 Best Ball', strip='#F56A0B')),
                _lab('A player, not running it'), _on_band(game_bar('Day 3 Best Ball', organizer=False, strip='#F56A0B'))),
           'A game has two places, the scores and its settings, so it never has tabs. The bar: back, the name, Special rules for everyone, the gear for whoever runs it, and on a game of its own the crew dot (tap to set the crew). A player who isn’t running it sees only Special rules.', 460),
      item('The hole strip opens the scorecard', RULED, 'Zach, 6 Dec · ds.hole_strip',
           _col(_ph(hole_strip(7, 4, 385, 13), 390), _ph(hole_strip(16, 4, 380, 2, glorious=True), 390)),
           'Golf’s scorecard moves off the bar: its icon sits left of HOLE n, and tapping the middle of the strip opens it. The arrows still move between holes. A glorious hole keeps its ×2 tag.', 460))
)
f9 = board('Sg-9-GameSettings.dc.html', 'Style guide · Game settings parts', 'The game settings page, tee times, the match builder and the game bar, as Zach ruled them on 4–6 Dec (P0-101), moved into ds.py so the build and every board draw the same thing. ' + LEGEND, settings_parts, 1900)
# ---------------------------------------------------------------- 10. The cup board (P0-89, 6 Dec) ------------------------------
YEL, GRN = TEAMS[2], TEAMS[4]
H2 = [('A', BLU), ('B', RED)]
P4 = [('A', BLU), ('B', RED), ('C', GRN), ('D', YEL)]
def _band(inner, glow=None, h=None, lit=None, tilt=0, top=-30, op=None, clinched=None):
    bg = team_glow(BLU[1], RED[1]) if glow else D['band']
    return (f'<div style="position: relative; overflow: hidden; width: 390px; {"height: " + str(h) + "px; " if h else ""}box-sizing: border-box; padding: 14px 16px; border-radius: 12px; background: {bg}">'
            + trophy_watermark(lit, tilt, top, opacity=op, clinched=clinched) + f'<div style="position: relative; display: flex; flex-direction: column; gap: 8px">{inner}</div></div>')
def _tiles2(a, b, small=None):
    side = lambda tm, n, al, lost: (f'<div style="width: 116px; display: flex; flex-direction: column; gap: 6px; align-items: {al}"><span style="{ARCH}; font-size: 16px; text-transform: uppercase; color: {D["band_text"]}">Team {tm[0][0]}</span>'
                                     f'{team_score(n, tm[1], 60, 36 if lost else 50)}</div>')   # the band's tile is ds.team_score (Zach, 10 Dec)
    return f'<div style="display: flex">{side(H2[0], a, "flex-start", small == "a")}<span style="flex: 1"></span>{side(H2[1], b, "flex-end", small == "b")}</div>'
_status = lambda x: f'<div style="text-align: center; {t("sub", D["band_quiet"])}">{x}</div>'
_light = lambda inner, w=358: f'<div style="width: {w}px; padding: 10px; box-sizing: border-box; border-radius: 12px; background: {D["ground"]}; display: flex; flex-direction: column; gap: 8px">{inner}</div>'
cup_parts = (
  row(item('The trophy, behind the band', RULED, 'Today’s CupTrophy and ClinchCelebration; Zach, 6 Dec · ds.cup_trophy, ds.trophy_watermark, ds.team_glow',
           _col(_lab('At rest, a game live'), _band(_tiles2(2, 2) + clinch_bar(BLU[1], RED[1], 2 / 9, 2 / 9, proj_a=5 / 9) + _status('First to 5 wins'), glow=True),
                _lab('Clinched, a game left'), _band(_tiles2(5, 2) + clinch_bar(BLU[1], RED[1], 5 / 9, 2 / 9) + _status('Team A has clinched · 1 game remains'), glow=True, clinched=BLU[1]),
                _lab('Final'), _band(_tiles2(7, 2, small='b') + clinch_bar(BLU[1], RED[1], 7 / 9, 2 / 9) + _status('Final · Team A wins'), glow=True, lit=BLU[1], tilt=-8)),
           'Today’s trophy, big and behind everything, centred and anchored to the top; the band crops it, and the tab row is see-through so it shows behind the other tabs. The scores flank it in narrower tiles. 0.17 at rest; once 1st is clinched it tints in the clincher’s color (0.3), in either kind of cup (Zach, 7 Dec); at Final it lights in the winner’s color and tips toward them, and the loser’s number steps down. A head-to-head band keeps today’s two-corner team glow. Bill is the engraving until cups can pick one (Later-21).', 420),
      item('Projected if today holds', RULED, 'Today’s CompetitionHero projection tier; Zach, 6 Dec · ds.projection_tier, ds.clinch_bar(proj_a, proj_b), ds.projection_pill',
           _col(_band(clinch_bar(BLU[1], RED[1], 2 / 9, 2 / 9, proj_a=5 / 9) + _status('First to 5 wins') + projection_tier(BLU, 5, 3, RED, 2, 0, 5), top=-400),
                _lab('A live game’s row, in the finished games’ columns'),
                _light(game_row('Trivia', '', 'live', 'any-game', '#C8D6FB', f'<span style="display: flex; gap: {RESULT_GAP}px">' + ''.join(f'<span style="width: {RESULT_COLW}px; display: flex; justify-content: center">{projection_pill(tm[1], v)}</span>' for (n, tm), v in zip(H2, (3, 0))) + '</span>'), 390)),
           'Only while a game is live. On the bar, what the live games would add runs on past each fill as a hatch (banked solid, live hatched, the points cup’s own rule). Under the status line, each side’s projected total, its gain on the team’s fill, and a trophy when it reaches the target. On the board, the live row carries a ▲ pill per team, and no words for it (10 Dec).', 420),
      item('Clinch watch', RULED, 'Today’s PointsHeroTiers; Zach, 6 Dec · ds.points_story, ds.clinch_watch',
           _col(_band(points_story('Two wins from the cup', 'Win any 2 of the 4 left · 3 still alive', BLU, 'Team A')
                      + clinch_watch('<span style="letter-spacing: .14em">CLINCH WATCH</span> · 4 GAMES LEFT', [4, 3, 3, 2], 4, BLU[1], '<b>+4</b> on Team B', [('A', BLU, False), ('B', RED, False), ('C', GRN, False), ('D', YEL, True)]), top=-20),
                _band(points_story('Clinched the cup', '2nd is up for grabs', BLU, 'Team A')
                      + clinch_watch('<span style="letter-spacing: .14em">CLINCH WATCH</span> · 2ND · 2 GAMES LEFT', [4, 3], 3, RED[1], '<b>+3</b> on Team C', [('B', RED, False), ('C', GRN, False), ('D', YEL, True)]), top=-20, clinched=BLU[1])),
           'A points cup has no two scores, so its band tells the story over the trophy, centred: the team, the headline in the title role, the status line in sub. Its clinch bar is Clinch watch: a segment per game left, sized by what the closest chaser could still take; the leader’s fill is its lead; the gold post is the clinch. Once 1st is clinched, the winner leads and the watch moves to the next open place.', 420)) +
  row(item('Finished games', RULED, 'Today’s CompletedRow, GridColumnHeader, CompletedGridCells, CompletedTiles; Zach, 6 Dec · ds.done_row, ds.result_head, ds.result_cells, ds.result_tiles',
           _col(_lab('A head-to-head cup'), _light(result_head(H2) + done_row('Euchre', 'card-game', result_cells(H2, [2, 0])) + done_row('Cornhole', 'yard-game', result_cells(H2, [0, 2])) + done_row('Darts', 'bar-game', result_cells(H2, [1, 1]), last=True), 390),
                _lab('A points cup'), _light(section_label('Final') + done_row('Euchre', 'card-game', result_tiles(P4, [4, 3, 2, 1])) + done_row('Hearts', 'card-game', result_tiles(P4, [3, 3, 2, 0]), last=True), 390),
                _lab('After the fact: in review, re-credited, a side game'),
                _light(result_head(H2) + done_row('Euchre', 'card-game', in_review(2)) + done_row('Hearts', 'card-game', result_tiles(P4, [3, 2, 1, 0]), note=recredit_note('Zach', 'Nov 26'))
                       + done_row('Scrabble', 'any-game', side_result('Mom'), last=True), 390)),
           'On top of the board, as today, and compressed: one flat line each, the glyph small in Quiet, the name in body, a hairline between. Every team’s result, never only the winner’s. Head to head: both teams’ points in 42px columns, 4 apart, under their short names; a number in its team’s color when it scored, a 0 in Quiet. Points cup: a tile per team in the board’s fixed order. The winner’s fill is the same in both (the team color at 32%, a 55% ring), and a tie at the top fills nobody (10 Dec). In review stands in for the whole result, in Waiting; a re-credit is the one second line, under the name; a side game shows its winner.', 420),
      item('Standings and place ribbons', RULED, 'Today’s StandingsRows and PlaceRibbon; Zach, 6 Dec · ds.standing_row, ds.rank_slot, ds.place_ribbon',
           _col(f'<div style="display: flex; gap: 14px; align-items: flex-end">{place_ribbon(1)}{place_ribbon(2)}{place_ribbon(3)}{rank_slot(4, True)}{rank_slot(5)}</div>',
                _light(section_label('Standings') + '<div style="background: #FFFFFF; border-radius: 14px; padding: 4px 0">'
                       + standing_row(1, 'Team A', 'A', BLU, 22, 22, True) + standing_row(2, 'Team B', 'B', RED, 14, 22) + standing_row(3, 'Team C', 'C', GRN, 11, 22) + standing_row(4, 'Team D', 'D', YEL, 3, 22, True) + '</div>', 390)),
           'A points cup’s standings sit above its games. A locked 1st, 2nd or 3rd earns its rosette in gold, silver or bronze metal, never team colors; a locked 4th or below its number in a quiet outlined square; an open place its plain number. The standing row itself is drawn, not yet ruled.', 420),
      item('The game list’s second line', RULED, 'Today’s GameRow subtitle rules; Zach, 6 Dec · ds.game_row',
           _light(list_head('Live', reorder_button()) + game_row('Singles', '2 UP thru 13', 'live', 'match-play', '#C2DEC9', mine=True) + game_row('Trivia', '', 'live', 'any-game', '#C8D6FB')
                  + game_row('Match play', 'Game settings need attention', 'live', 'match-play', '#C2DEC9', action=True)
                  + section_label('Ready for play') + game_row('Darts', '', 'ready', 'bar-game', '#FFF3C5')
                  + section_label('Setting up') + game_row('Bocce', 'Mark ready for play', 'setup', 'yard-game', None, action=True), 390),
           'A row that is one tap target sits a hair above the page (CARD_LIFT, 11 Dec: elevation says tap me); finished rows and lists stay flat. Never invented copy. Live: one line, your own standing if you play in it, nothing otherwise (10 Dec: the ▲ says projected, so Projected results is retired). A head-to-head cup that can’t project gives no reason; when something needs fixing, an organizer sees one line, Game settings need attention, as an action. Ready for play: none, the label says it (pick’em: Open for pick selection). Setting up: the first thing missing, or Mark ready for play. Organizers get Reorder on the first label and + Add another game at the end.', 420))
)
f10 = board('Sg-10-CupBoard.dc.html', 'Style guide · The cup board', 'Today’s trophy, clinch bar, projections, standings and finished games in look D, as Zach ruled them on 6 Dec (P0-89), moved into ds.py so the build and every board draw the same thing. ' + LEGEND, cup_parts, 2030)
# ---------------------------------------------------------------- 5. Not defined yet --------------------------------------------------
# ---------------------------------------------------------------- Sg-11 Icons (Zach, 11 Dec) ----------------------
# One home for every icon: the game glyphs, the app's own lucide set by job, crew marks, person icons. Moved here
# from Sheets so there is one place to look (Zach, 11 Dec: "I don't want there to be two places with competing concepts").
LUCIDE_JOBS = [
  ('Getting around', ['house', 'chevron-left', 'chevron-right', 'chevron-up', 'chevron-down', 'arrow-left', 'arrow-right', 'x', 'more-horizontal',
                      'external-link', 'panel-left-open', 'panel-left-close', 'navigation']),
  ('Doing things', ['plus', 'minus', 'pencil', 'pencil-line', 'trash-2', 'delete', 'eraser', 'search', 'send', 'share', 'settings', 'sliders-horizontal',
                    'refresh-cw', 'rotate-ccw', 'shuffle', 'arrow-up-down', 'arrow-right-left', 'grip-vertical', 'play', 'equal', 'hash',
                    'link', 'link-2', 'link-2-off', 'image-plus', 'house-plus', 'user-plus', 'user-minus', 'bold', 'italic', 'list-ordered']),
  ('Status and alerts', ['check', 'triangle-alert', 'info', 'help-circle', 'ban', 'lock', 'loader-2', 'cloud-off', 'bell', 'bell-ring', 'bell-off',
                         'shield', 'shield-check', 'thumbs-up', 'megaphone', 'radio', 'zap']),
  ('People and messages', ['users', 'user', 'user-circle-2', 'at-sign', 'mail', 'message-circle', 'smartphone', 'key-round', 'newspaper']),
  ('Trips, places and money', ['calendar', 'calendar-days', 'clock', 'history', 'map-pin', 'pin', 'car', 'plane', 'plane-takeoff', 'plane-landing',
                               'luggage', 'hotel', 'building-2', 'wifi', 'utensils', 'receipt', 'banknote', 'dollar-sign', 'scale']),
  ('Scores and competitions', ['trophy', 'medal', 'flag', 'table-2', 'list-checks', 'list-tree', 'clipboard-list', 'scroll-text', 'trending-up',
                               'sparkles', 'lightbulb']),
]
LUCIDE_RETIRED = [('land-plot', 'golf'), ('spade', 'cards'), ('target', 'yard'), ('beer', 'bar'), ('dices', 'any game'), ('dice-5', 'any game'),
                  ('swords', 'match play'), ('coins', 'skins'), ('gamepad-2', 'a game'), ('home', 'same as house'), ('alert-triangle', 'same as triangle-alert')]
def _ic(name, note=None):
    return (f'<span style="display: flex; flex-direction: column; align-items: center; gap: 5px; width: 84px">'
            f'<span style="width: 40px; height: 40px; border-radius: 10px; background: {M["dark"]["ground"]}; color: {INK}; display: inline-flex; align-items: center; justify-content: center">{lu(icon(name), 22)}</span>'
            f'<span style="{t("meta", M["dark"]["quiet"])}; text-align: center; word-break: break-word">{name}</span>'
            + (f'<span style="{t("meta", M["dark"]["quiet"])}; text-align: center">→ {note}</span>' if note else '') + '</span>')
_jobs = ''.join(f'<div style="display: flex; flex-direction: column; gap: 8px"><span style="{t("label", M["dark"]["quiet"])}">{j}</span>'
                f'<div style="display: flex; flex-wrap: wrap; gap: 10px 4px">{"".join(_ic(n) for n in ns)}</div></div>' for j, ns in LUCIDE_JOBS)
_people = ''.join(avatar('x', size=36, icon=n) for n in sorted(f[:-4] for f in os.listdir(MARKS_DIR + 'person')))
icons_body = (
  row(item('Game glyphs', RULED, 'GAME_GLYPHS.md · docs/design/glyphs', ''.join(f'<span style="display: flex; flex-direction: column; align-items: center; gap: 6px; width: 96px">{tile(glyph(g, 26), tn, 48)}<span style="{t("meta", M["dark"]["quiet"])}">{n}</span></span>' for g, n, tn in GAME_GLYPHS),
           'One drawn glyph per game type, Ink on its tint (ruled 16 Nov). An unknown game type falls back to the dice. Never a lucide icon for a game.')) +
  row(item('Series mark', RULED, 'Zach, 8 Dec · 19 Dec · ds.series_mark', '<div style="display: flex; gap: 16px; flex-wrap: wrap">' + ''.join(f'<span style="display: flex; flex-direction: column; align-items: center; gap: 6px"><span style="padding: 14px 18px; border-radius: 14px; background: {bg}; display: flex">{series_mark(g, w, m)}</span>'f'<span style="{t("meta", M["dark"]["quiet"])}">{cap}</span></span>' for g, w, m, bg, cap in (('any-game', 'Series', 'light', '#FFFFFF', 'On a card'), ('any-game', 'Series', 'dark', INK, 'In an Ink header'), ('pickem', 'League', 'light', '#FFFFFF', 'A league, later'))) + '</div>',
           'A series wears its game’s tile stacked three deep, with SERIES under it (LEAGUE for a weekly league). The back tiles are the tint faded over white as solid colors and the ring between tiles is the surface’s own color, so it reads the same on a card and in an Ink header, where the word takes the band’s quiet.')) +
  row(item('Utility icons', RULED, 'lucide-react 1.96.0 · docs/design/icons/lucide · ds.icon()', f'<div style="display: flex; flex-direction: column; gap: 14px; width: 100%">{_jobs}</div>',
           'The icons the app uses today, by job: every lucide icon imported in src/, plus user and utensils, which the redesign’s bottom bar and itinerary tiles add. 2px stroke, the text color, 20 to 22px. Drawings take them from ds.icon() and never draw their own.')) +
  row(item('Retired in the redesign', RULED, 'Zach, 16 Nov (glyphs) · 11 Dec', '<div style="display: flex; flex-wrap: wrap; gap: 10px 4px">' + ''.join(_ic(n, why) for n, why in LUCIDE_RETIRED) + '</div>',
           'Today’s app uses these lucide icons for game types; the drawn glyphs replace them. home and alert-triangle are older names for house and triangle-alert, and both spellings are in the code today: the build uses one name each.')) +
  row(item('Crew marks', RULED, 'Zach, 11 Dec · docs/design/marks/crew', '<div style="display: flex; flex-direction: column; gap: 12px">' + ''.join(
           f'<div style="display: flex; flex-direction: column; gap: 8px"><span style="{t("label", M["dark"]["quiet"])}">{g}</span><div style="display: flex; flex-wrap: wrap; gap: 8px">'
           + ''.join(dot(TEAMS[i % 8][1], n, 36) for i, n in enumerate(ns)) + '</div></div>' for g, ns in CREW_MARKS) + '</div>',
           'A crew’s dot: its color with a filled mark in the color’s own text color. 42 marks in four groups, as Settings shows them. Filled is for crews only.'),
      item('Person icons', RULED, 'Zach, 11 Dec · src/lib/avatarIcons.ts · docs/design/marks/person', f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{_people}</div>',
           'Today’s avatar icons, as line icons, Paper on Ink. Line, never filled, so a face is never mistaken for a crew. The initial stays the default.', 640))
)
f11 = board('Sg-11-Icons.dc.html', 'Style guide · Icons', 'Every icon in the app has one home here: drawn glyphs for game types, the app’s own lucide icons for everything else, filled marks for crews, line icons for people. ' + LEGEND, icons_body, 2310)

# ---------------------------------------------------------------- Sg-12 Play one game (Phase 2) ----------------------
_page = lambda body, w=358: f'<div style="width: {w}px; box-sizing: border-box; padding: 12px; border-radius: 12px; background: {PAGE["ground"]}">{body}</div>'
_band = lambda body, w=358, pad=0: f'<div style="width: {w}px; box-sizing: border-box; padding: {pad}px; border-radius: 12px; overflow: hidden; background: {M["dark"]["band"]}">{body}</div>'
play_parts = (
  row(item('+ Start\u2019s band', RULED, 'p2-Start \u00b7 Zach, 26 and 27 Dec \u00b7 ds.start_header', _band(start_header('Test Crew', '#C2410C', 'home')),
           'The crew chip asks Which crew?, and the logo\u2019s blank is filled in by hand. No X: Cancel is the way out.'),
      item('Who\u2019s playing\u2019s band', RULED, 'p-BlankWho \u00b7 Zach, 19 and 26 Dec \u00b7 ds.who_header', _band(who_header()) + _band(who_header('Rummy 500', strip=CREW_COLORS[1][1], sees='Everyone in Mom, Dad & me can see this game.')) + _band(who_header('Rummy 500', right=f'<span style="padding-right: 8px">{no_crew_dot(plus=False)}</span>', sees='Only you can see this game.')),
           'The game\u2019s tile and its name. Tapping it types over it in place.'),
      item('The + Start layer', RULED, 'p2-Start, d2-Start \u00b7 Zach, 27 Dec \u00b7 ds.start_layer',
           f'<div style="zoom: .6">{start_layer(who_header("Rummy 500"), player_rows(["Gina", "Lou"]), start="Start", wide=True)}</div>',
           'A phone: the whole screen. Wide: a dialog, 480 wide. A click outside does nothing, and the buttons stay put when the middle scrolls.')) +
  row(item('Players behind the gear', RULED, 'p-GameGear \u00b7 Zach, 27 and 31 Dec \u00b7 ds.player_rows', _page(f'<div style="border-radius: 12px; overflow: hidden; background: #FFFFFF">{player_rows(["Gina", "Lou", "Sam"], shut=["Sam"])}</div>'),
           'In the order they sit. The grip moves one; the name opens Remove. The arrow is on a row that opens, and not on one that doesn\u2019t.'),
      item('A finished game', RULED, 'p-GameDone, p2-Tied \u00b7 Zach, 27 Dec \u00b7 ds.result_card', _page(result_card('Kate won', '10 rounds \u00b7 High score wins \u00b7 Dec 27')),
           'Who won, by name. A tie names everyone in it.'),
      item('Something is done', RULED, 'Zach, 1 Jan \u00b7 ds.done_card', _page(done_card('user-check', 'Dave is invited', 'Their invite is on its way.', 'Copy their link')),
           'For when it\u2019s the only thing on the sheet or page and there\u2019s something to do or read next, never above fields still in use. With nothing next, it\u2019s the toast. Never gold.'),
      item('An email being typed', RULED, 'Zach, 1 Jan \u00b7 ds.email_field, ds.added_line, ds.action_pair',
           _page('<div style="display: flex; flex-direction: column; gap: 8px">' + email_field('jo@gmail.com', 'invite') + email_field('jo@gmail.com', 'link') + email_field('dad.r@gmail.com', action='Send again') + added_line('Georgina Craig') + action_pair('Save and send invite') + '</div>'),
           'The line under it says what gets sent when it\u2019s saved, or that you\u2019ll send them their link. After Add, it says what happened.'),
      item('People to invite', RULED, 'Zach, 18 Dec and 1 Jan \u00b7 ds.invite_nudge', _page('<div style="display: flex; flex-direction: column; gap: 10px">' + invite_nudge(2) + invite_nudge(1, follow=True) + '</div>'),
           'Over the list in Members, for an admin. Nobody is emailed until the sheet behind it is sent.'),
      item('Correcting', RULED, 'p-GameCorrect \u00b7 ds.changes_card, ds.correct_buttons, ds.confirm_card',
           _page('<div style="display: flex; flex-direction: column; gap: 12px">' + changes_card() + correct_buttons()
                 + confirm_card('Undo the scoring changes?', 'The scores go back to how the game finished.', 'Undo changes', keep='Keep correcting') + '</div>'),
           'The card is above a finished sheet while its scores are open to change, the buttons under it. Cancel asks in their place, and the keypad\u2019s, when something is different.')) +
  row(item('Signed out', RULED, 'P3-17 \u00b7 Zach, 31 Dec \u00b7 ds.signed_out_card',
           _page('<div style="display: flex; flex-direction: column; gap: 12px">' + signed_out_card() + btn('Done', 'settle', 'full', 'light') + '</div>'),
           'The session ended before something was saved. Right above the button that was pressed, in a sheet above Done, and with no button at the bottom of the screen. It goes when they sign in or leave the page.')) +
  row(item('Asking to finish', RULED, 'p-AskFinish, p-AskedFinish, p-AskFinishOrg \u00b7 ds.person_card',
           _page('<div style="display: flex; flex-direction: column; gap: 8px">'
                 + person_card('Gina', 'No scores since Dec 4', 'Gina is the organizer and can finish the game.', btn('Ask Gina to finish the game', 'outline', mode='light'))
                 + person_card('Gina', 'You asked Gina to finish the game', 'If nobody does, it finishes by itself on Dec 10.')
                 + person_card('Lou', 'Lou wants you to finish the game', 'If you don\u2019t, it finishes by itself on Dec 10.', btn('Finish game'))
                 + person_card('Gina', 'Lou asked Gina to finish the game', 'If nobody does, it finishes by itself on Dec 10.') + '</div>'),
           'Above a live sheet nobody has scored on for three days. A player who can\u2019t finish it asks. Then, in order: who asked, the organizer, and anyone else (with Finish game for a crew admin). It asks first.'),
      item('Your late score lost to a newer one', RULED, 'p2-Newer, p2-NewerMany, p2-NewerCleared \u00b7 Zach, 27 Dec \u00b7 ds.newer_score',
           _page('<div style="display: flex; flex-direction: column; gap: 8px">' + newer_score('Kate changed Mom\u2019s score to 15', 'Round 3. It was 12.', 'Use 12', 'Keep 15', '1 of 3')
                 + newer_score('Mom\u2019s score changed to 15', 'Round 3. It was 12.', 'Use 12', 'Keep 15') + newer_score('Mom\u2019s score was cleared', 'Round 3. It was 12.', 'Use 12', 'Leave empty') + '</div>'),
           'Under the scores, never over the keypad, and only for a score that reached the server late. It stays until it\u2019s answered, the cell gets a new score, or they leave the sheet. With the keypad on that same cell it waits.'),
      item('A live game on Home', RULED, 'p2-Home \u00b7 Zach, 27 Dec \u00b7 ds.game_row(home=True)',
           _page('<div style="display: flex; flex-direction: column; gap: 6px">' + game_row('Rummy 500', 'Mom 138 \u00b7 Zach 112 \u00b7 Dad 97', 'live', 'any-game', '#C8D6FB', strip='#C2410C', home=True, crew='The Porters')
                 + game_row('Thursday night at the lake house', 'Christopher 1240 \u00b7 4 more', 'live', 'any-game', '#C8D6FB', strip='#167F2F', home=True) + '</div>'),
           'The badge ends the name\u2019s line and the standings get the full width. In a cup\u2019s own list the badge stays before the second line.'),
      item('Recent on Home', RULED, 'p2-Home \u00b7 ds.recent_row', _page(recent_row('Rummy 500', 'Dec 27', 'Test Crew') + recent_row('Hearts', 'Dec 27', 'Test Crew', 'card-game', review=True) + recent_row('Scrabble', 'Dec 27', review=True) + recent_row('Darts', 'Dec 26', '', 'bar-game')),
           'The last finished games, each its own row. No second line without a crew. Open for corrections, a game says In review in place of the day, and the day goes under its name if nothing else is there. All games stands at the end of the label\u2019s line when there are more.')) +
  row(item('A row in Your games', RULED, 'p2-YourGames \u00b7 ds.finished_row', _page('<div style="border-radius: 14px; overflow: hidden; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px #CDD2DB">'
                 + finished_row('Rummy', 'Mom and Dad tied \u00b7 Test Crew', 'Dec 13') + finished_row('Hearts', 'Test Crew', '', 'card-game', review=True) + finished_row('Golf', 'Zach and Mom won 3&2 \u00b7 No crew', 'Dec 12', 'match-play', '#C2DEC9', last=True) + '</div>'),
           'Under its month. An older year is said once, in the month\u2019s label. In review, nobody is named as the winner.'),
      item('What a game with no crew asks', RULED, 'p-NoCrewMatch, p-NoCrewNew, p3-AddToExisting \u00b7 ds.offer_card', _page(offer_card('Add it to Mom, Dad & me?', 'Zach, Mom and Dad are all in that crew.', 'Add it') + offer_card('Add it to Mom, Dad & me?', 'Steve stays a guest.', 'Add it', more='Make a new crew instead')),
           'Once it\u2019s finished, to the person whose game it is. Everyone but one in a crew: that crew first. With neither, it asks to make one. Not now is for good, and for a new crew it is for every game.'),
      item('Players', RULED, 'Zach, 29 Dec \u00b7 p-AddToCrew \u00b7 ds.whos_who', _page(pick_head('Players', 'Pick who they are in Test Crew, or leave them as a guest.') + whos_who([('Gina', 'Gina Ruiz'), ('Lu', '')])), 'Under Add this game to a crew, for the crew that\u2019s picked. The crew\u2019s own row says who isn\u2019t in it, and follows what is picked here.')) +
  row(item('A crew\u2019s color', RULED, 'p-CrewFromGame, p-NameCrew \u00b7 ds.color_row', _page(color_row(7)), 'The nine, the default first.'),
      item('A crew\u2019s icon', RULED, 'p-CrewIcon \u00b7 ds.mark_picker', _page(mark_picker('#8B3DFF')), 'The brand\u2019s own is above these, and is called Default.')) +
  row(item('The wordmark', RULED, 'p2-Home \u00b7 ds.wordmark', _band(wordmark(), 200, 16) + _band(wordmark(30), 200, 16), '26 at the top of a phone\u2019s tab, 30 in the side bar.'),
      item('The side bar', RULED, 'd-Home \u00b7 Zach, 27 Dec \u00b7 ds.side_bar', side_bar(), 'From 1280px, beside every page. Only the tabs that work so far.')) +
  row(item('One of your crews', RULED, 'p3-Crews \u00b7 ds.crew_row', _page(crew_row('Mom, Dad & me', '#C2410C', 'home', 'Mom, Dad, Kate \u00b7 played today')), 'On the Crews tab, the last played first.'),
      item('Nothing on in a crew', RULED, 'p3-CrewEmpty \u00b7 ds.quiet_card', _page(quiet_card())),
      item('A game\u2019s crew', RULED, 'p3-CrewDot \u00b7 ds.crew_sheet', _page(crew_sheet('Mom, Dad & me', '#C2410C', 'home')), 'In a sheet, from the crew\u2019s dot on a game.')) +
  row(item('A crew\u2019s stats', RULED, 'p3-CrewStats \u00b7 ds.people_table', _page(people_table(['Played', 'Wins'], [('Zach', [70, 31]), ('Mom', [70, 27])]) + '<div style="height: 12px"></div>' + people_table(['Rounds'], [('Zach', [12]), ('Dad', [9])]))),
      item('A small crew\u2019s History', RULED, 'p3-CrewHistory \u00b7 ds.result_columns', _page(result_columns(['Zach', 'Mom', 'Dad'], [('Hearts', 'Oct 26', [61, 54, 23], [2]), ('Rummy', 'Oct 24', None, []), ('Golf', 'Oct 20', [82, None, 91], []), ('Match play', 'Oct 12', ['3&2', '\u2013', None], [0]), ('Cribbage', 'Guest Antonio won \u00b7 Oct 5', [104, None, None], [])])), 'Up to four people. From five it\u2019s rows. In review, the badge stands in for every score.'))
) + row(
      item('Golf\u2019s steps', RULED, 'p2-GolfHow, p2-GolfWho, p2-GolfOptions \u00b7 Zach, 27 Dec \u00b7 ds.golf_step_header',
           _band(golf_step_header('How to score')) + _band(golf_step_header('Who\u2019s playing', sub='Stroke play \u00b7 Pine Ridge', pencil=True)),
           'Who\u2019s playing\u2019s band, with the step it is on and what has been chosen so far. The pencil only on Who\u2019s playing.'),
      item('The course', RULED, 'p2-GolfHow, p2-GolfHowNoCourse \u00b7 Zach, 27 Dec \u00b7 ds.course_row',
           _page('<div style="display: flex; flex-direction: column; gap: 8px">' + course_row('Pine Ridge Golf Club', 'Blue tees \u00b7 18 holes \u00b7 par 72') + course_row() + '</div>'),
           'Change also goes back to no course. Without one, 9 or 18 holes are chips under it.'),
      item('A hole of golf', RULED, 'p2-GolfScore, d2-GolfScore \u00b7 Zach, 27 Dec \u00b7 ds.golf_player_row, ds.hole_segments',
           _page(hole_strip(7, 4, 385, 13) + hole_segments(6) + f'<div style="margin-top: 10px; border-radius: 12px; overflow: hidden; background: #FFFFFF; box-shadow: inset 0 0 0 1.5px {PAGE["line"]}">'
                 + golf_player_row('Zach', 'thru 7', '+2', 3, 4) + golf_player_row('Mom', 'thru 6', '+4', on=True) + golf_player_row('Dad', 'thru 6', 'E', last=True) + '</div>'),
           'The number beside the box is each player\u2019s own: to par, points in Stableford, or total strokes with no course.')) + row(
      item('A match on its own', RULED, 'p2-MatchHole, p2-MatchWon, p2-MatchScore \u00b7 Zach, 28 Dec \u00b7 ds.match_card, ds.outcome_row, ds.side_score_row',
           _page('<div style="display: flex; flex-direction: column; gap: 8px">' + match_card(1, ['Zach', 'Mom'], ['Dad', 'Kate'], list('aha')) + match_card(1, ['Zach'], ['Dad'], list('ab'))
                 + match_card(1, ['Zach', 'Mom'], ['Dad', 'Kate'], list('bbb'), final='3&2') + outcome_row(['Zach', 'Mom'], chosen=True) + outcome_row(dim=True) + outcome_row(['Dad', 'Kate'], dim=True)
                 + f'<div style="border-radius: 12px; overflow: hidden">{side_score_row(["Zach", "Mom"], score=4)}{side_score_row(["Dad", "Kate"], chosen=True)}</div></div>'),
           'The competition\u2019s card and rows without its teams: no team colors, points or bar. Whichever side leads gets the tint.'),
      item('A hole of skins', RULED, 'p2-Skins, p2-SkinsWon, d2-Skins \u00b7 Zach, 28 Dec \u00b7 ds.skins_line, ds.outcome_row',
           _page('<div style="display: flex; flex-direction: column; gap: 8px">' + skins_line('Hole 7 is worth 3 skins', 'Holes 5 and 6 were tied, so their skins carried over.')
                 + outcome_row(['Zach'], right='3 skins') + outcome_row(['Mom'], right='1 skin') + outcome_row(nobody='Tied') + skins_line('Hole 8 is worth 1 skin') + '</div>'),
           'What the hole is worth, then who won it. Tapping the chosen row again clears it.'),
      item('A finished round', RULED, 'p2-GolfDone, p2-SkinsDone, d2-GolfDone \u00b7 Zach, 28 Dec \u00b7 ds.places_list, ds.place_ribbon',
           _page(places_list([(1, 'Zach', '+9', 81), (2, 'Mom', '+12', 84), (2, 'Dad', '+12', 84), (4, 'Kate', '+20', 92)])),
           'Best first, and ties share a place. No course: strokes without to par. Stableford shows points; skins, skins.')) + row(
      item('The logo\u2019s blank', RULED, 'p2-Start, p2-FirstOpen \u00b7 Zach, 28 Dec \u00b7 ds.logo_blank', _band(logo_blank('a game') + '<br>' + logo_blank('game night', 50), 358, 16),
           'It takes any words. First open says \u201cgame night\u201d for now.'),
      item('The code from the email', RULED, 'p2-SignUpCode \u00b7 Zach, 28 Dec \u00b7 ds.code_field, ds.text_button', _page(code_field('417') + text_button('Send a new code')),
           'Six digits, checked as the last one goes in.'),
      item('Before signing in', RULED, 'p2-SignUp, d2-SignUp \u00b7 Zach, 28 Dec \u00b7 ds.google_button',
           _page(google_button() + text_button('Use a password')),
           'Under the ordinary band at every width, in a column that stays narrow.'))
f12 = board('Sg-12-PlayOneGame.dc.html', 'Style guide \u00b7 Play one game', 'What Phase 2 added: starting a game, its sheet, and what comes after. ' + LEGEND, play_parts, 3560)

opens = [
  ('Desktop', 'Placement approved (D9). Its own pass, with the wireframes brought up to date (Zach, 1 and 3 Dec).'),
]
opn = row(item('Not defined yet: ask before using', OPEN, 'Zach rules; then the part moves into docs/design/canvas/ds.py and onto this page',
          '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px 28px; width: 100%">' + ''.join(f'<div style="display: flex; flex-direction: column; gap: 2px"><span style="{t("rowTitle")}">{n}</span><span style="{t("sub", M["dark"]["quiet"])}">{d}</span></div>' for n, d in opens) + '</div>'))
f5 = board('Sg-5-Open.dc.html', 'Style guide · Not defined yet', 'Anything below has been drawn or discussed but has no rule. Using it anywhere new is a question for Zach, not a decision to make in a drawing.', opn, 300)
print('\n'.join([f1, f2, f3, f4, f5, f6, f7, f8, f9, f10, f11, f12]))

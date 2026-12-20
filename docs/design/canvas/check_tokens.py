"""Compare docs/design/BRAND_TOKENS.md's @theme block with ds.py, the source it is written from, and check every
color pair the parts draw against its contrast minimum (PAIRS).

Run: python3 docs/design/canvas/check_tokens.py   (exit 1 and a list on any difference)

Every token in the block must be named in EXPECTED below, and every EXPECTED name must be in the block, so a token
added to one side only fails too. A value is compared after uppercasing hex and dropping spaces.
"""
import os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import ds  # noqa: E402

D = ds.MODES['dark']   # the one look (P0-116): Ink bands, the cool page
TEAM = {n.lower(): (fill, text, tint) for n, fill, text, tint in ds.TEAMS}
CREW = {n.lower(): v for n, v in ds.CREW_COLORS}
S = ds.STATUS

EXPECTED = {
    'ink': ds.INK, 'paper': ds.PAPER, 'pen': ds.PEN, 'pen-text': ds.PENP, 'on-pen': ds.INK,
    'page': D['ground'], 'card': D['card'], 'raised': D['raised'], 'line': D['line'], 'quiet': D['quiet'],
    'faint': ds.FAINT, 'float': ds.FLOAT, 'float-line': ds.FLOAT_LINE,
    'band': D['band'], 'band-text': D['band_text'], 'band-quiet': D['band_quiet'], 'band-line': D['band_line'],
    'band-card': D['band_card'], 'band-raised': D['band_raised'], 'band-pen': D['pen_text'],
    'chosen': ds.CHOSEN_FILL, 'mine': ds.MINE_FILL, 'mine-line': ds.MINE_LINE,
    'live': ds.LIVE['light'][0], 'on-live': ds.LIVE['light'][1], 'band-live': ds.LIVE['band'][0], 'on-band-live': ds.LIVE['band'][1],
    'won': ds.WON['fill'], 'on-won': ds.WON['text'], 'won-text': ds.WON['text_light'], 'band-won-text': ds.WON['text_band'],
    'halved': ds.HALVED, 'crew-default': ds.CREW_DEFAULT[0],
    'shadow-card-lift': ds.CARD_LIFT, 'shadow-dialog': '0 12px 40px rgba(16,18,31,.35)',
}
for kind in ('waiting', 'danger'):
    for part in ('text', 'wash', 'line'):
        EXPECTED[f'{kind}-{part}'] = S[kind][part]
        EXPECTED[f'band-{kind}-{part}'] = S[kind]['band_' + part]
for n, (fill, text, tint) in TEAM.items():
    EXPECTED[f'team-{n}'], EXPECTED[f'on-team-{n}'], EXPECTED[f'team-{n}-tint'] = fill, text, tint
for n, v in CREW.items():
    EXPECTED[f'crew-{n}'] = v
for place, (light, mid, deep) in ds.MEDALS.items():
    EXPECTED[f'medal-{place}-light'], EXPECTED[f'medal-{place}'], EXPECTED[f'medal-{place}-deep'] = light, mid, deep

# Every color is checked for the job it does (Zach, 20 Dec: a new color comes with its checks). WCAG 2.2: text 4.5:1,
# large text (18.66px bold or 24px) and a mark a person must see to use the part (a dot, a ring, an outline) 3:1.
# (fg, bg, minimum, job). A new color is not added to ds.py until its rows are here and pass.
TEAMS8 = [n.lower() for n, _, _, _ in ds.TEAMS]
CREWS8 = [n.lower() for n, _ in ds.CREW_COLORS]
PAIRS = [
    *[('ink', bg, 4.5, 'text') for bg in ('page', 'card', 'raised', 'float', 'chosen', 'mine')],
    *[('quiet', bg, 4.5, 'second-line text') for bg in ('page', 'card', 'raised', 'float')],
    ('pen-text', 'card', 4.5, 'Pen as text on white'), ('pen-text', 'page', 4.5, 'Pen as text on the page'),
    ('pen-text', 'chosen', 4.5, "a chosen chip's outline and check"),
    ('on-pen', 'pen', 4.5, 'text on a settle button'),
    *[(fg, 'band', 4.5, 'text in a band') for fg in ('band-text', 'band-quiet', 'band-pen', 'band-won-text')],
    ('band-text', 'band-card', 4.5, 'text on a card inside a band'), ('band-quiet', 'band-card', 4.5, 'quiet text on a band card'),
    ('on-live', 'live', 4.5, 'the Live badge'), ('on-band-live', 'band-live', 4.5, 'the Live badge in a band'),
    ('on-won', 'won', 4.5, 'text on gold'), ('won-text', 'card', 4.5, 'gold as text on white'),
    *[(f'{k}-text', bg, 4.5, f'{k} text') for k in ('waiting', 'danger') for bg in ('card', 'page', f'{k}-wash')],
    *[(f'band-{k}-text', bg, 4.5, f'{k} text in a band') for k in ('waiting', 'danger') for bg in ('band', f'band-{k}-wash')],
    *[(f'{k}-line', 'card', 3.0, f'a {k} outline') for k in ('waiting', 'danger')],
    *[(f'on-team-{n}', f'team-{n}', 4.5, 'a score on its team fill') for n in TEAMS8],
    *[('ink', f'team-{n}-tint', 4.5, 'an Ink glyph or number on a tint') for n in TEAMS8],
    *[('#FFFFFF', f'crew-{n}', 3.0, 'the white crew icon') for n in CREWS8 + ['default']],
    *[(f'crew-{n}', 'band', 3.0, 'a crew dot in a band') for n in CREWS8 + ['default']],
]


def lum(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + .05) / (min(la, lb) + .05)


def check_pairs(tokens):
    errors = []
    for fg, bg, need, job in PAIRS:
        a = fg if fg.startswith('#') else tokens.get(fg); b = tokens.get(bg)
        if not a or not b: errors.append(f'pair names a missing token: {fg} on {bg}'); continue
        r = contrast(a, b)
        if r < need: errors.append(f'{fg} on {bg}: {r:.2f}:1, needs {need} ({job})')
    return errors


# shadow-dialog has no ds constant: it is written inline in ds.name_dialog. Check it is still there.
SRC = open(os.path.join(HERE, 'ds.py')).read()


def norm(v):
    v = re.sub(r'\s+', '', v)
    return re.sub(r'#[0-9a-fA-F]{3,6}', lambda m: m.group(0).upper(), v)


def main(path=os.path.join(HERE, '..', 'BRAND_TOKENS.md')):
    text = open(path).read()
    block = re.search(r'@theme \{(.*?)\n\}', text, re.S)
    if not block:
        print('no @theme block in', path); return 1
    body = re.sub(r'/\*.*?\*/', '', block.group(1), flags=re.S)
    got = {m.group(2) or m.group(3): m.group(4).strip() for m in re.finditer(r'--(color-([a-z0-9-]+)|(shadow-[a-z-]+)):\s*([^;]+);', body)}
    errors = []
    for k in sorted(set(got) | set(EXPECTED)):
        if k not in got: errors.append(f'missing from BRAND_TOKENS.md: {k} (ds.py has {EXPECTED[k]})')
        elif k not in EXPECTED: errors.append(f'not in ds.py: {k} = {got[k]}')
        elif norm(got[k]) != norm(EXPECTED[k]): errors.append(f'{k}: BRAND_TOKENS.md {got[k]} != ds.py {EXPECTED[k]}')
    errors += check_pairs({k: v for k, v in got.items() if v.startswith('#')})
    if norm(EXPECTED['shadow-dialog']) not in norm(SRC):
        errors.append('shadow-dialog: no longer written in ds.py; update EXPECTED')
    for e in errors: print(e)
    print(f'{len(got)} tokens read, {len(PAIRS)} color pairs checked, {len(errors)} problems')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))

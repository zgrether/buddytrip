"""Compare docs/design/BRAND_TOKENS.md's @theme block with ds.py, the source it is written from.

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
    if norm(EXPECTED['shadow-dialog']) not in norm(SRC):
        errors.append('shadow-dialog: no longer written in ds.py; update EXPECTED')
    for e in errors: print(e)
    print(f'{len(got)} tokens read, {len(errors)} differences')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))

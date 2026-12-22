# Design docs

Product and UX decisions for the redesign (crews, the game loop, Home, trips in crews).
Written by Claude in design sessions with Zach; specs for Claude Code are built from these
and from the Workflow Wireframes canvas (its Prototype page is the source of truth for screens).

| Doc | What it holds |
|---|---|
| `REDESIGN_PLAN.md` | Features ranked, scale, journey audit, decisions log (D1…), build phases, which model when |
| `SCORE_SHEET_PATTERNS.md` | The abstractable score sheet: entry patterns on one shell |
| `FUTURE_PATTERNS.md` | Leagues, the TV board, judged events (later) |
| `ITINERARY_REDESIGN.md` | Phase 6 brief for the Itinerary: today's code, known problems, open questions (decisions are in REDESIGN_PLAN.md D29) |
| `BRAND.md` | Put Me Down For: name, logo, palette, type, copy rules, what changes in the app |
| `canvas/` | The style guide's recipes (`ds.py`) and the script that renders the brand kit's Style guide page; the one reference for how the app looks |
| `TYPOGRAPHY.md` | The type ruleset for look D: three faces, the roles (use a role, never a size), case, color pairs, the agent checklist |
| `PRODUCT_SCOPE.md` | The finished app in plain words, for brand and marketing |

The build specs drawn from these are in `docs/specs/`; v1's design docs are in `docs/v1/`.


## Keeping these in sync

- **This repo is the source of truth** for every doc, these included.
- Claude changes design docs through a pull request on a `claude/…` branch; Zach reviews and
  merges. Nothing here is edited anywhere else first.
- There are no copies anywhere else: the claude.ai project holds none, on purpose (`docs/HANDOFF.md`).
- `history/` keeps how the brand was decided (palette reasoning, naming, positioning, the first
  marketing set). Not rules: where it disagrees with `BRAND.md`, `BRAND_TOKENS.md` or `ds.py`, they win.

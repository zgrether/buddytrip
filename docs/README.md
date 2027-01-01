# Docs

| Folder | What it holds |
|---|---|
| [`guide/`](guide/PLAYING_A_GAME.md) | How to use the app, for players: playing a game, [joining a crew](guide/JOINING_A_CREW.md) and [who's in a crew](guide/WHO_IS_IN_A_CREW.md). |
| [`dev/`](dev/PLAYING_A_GAME.md) | How the app is built, a page for each of the guide's. New developers start here. |
| [`design/`](design/README.md) | The redesign: decisions by D-number (`REDESIGN_PLAN.md`), brand, tokens, type, the parts library (`canvas/ds.py`), glyphs, logo, marks; `history/` for how the brand was decided |
| `specs/` | Build specs for Claude Code, one per phase (`CREWS_FOUNDATION.md` is Phase 1, `GAME_LOOP.md` Phase 2, `CREW_PAGES.md` Phase 3) |
| `audits/` | The audits the rebuild is built on: scale, reachability, the data move (each with the brief it was run from), and the load test (`LOAD_TEST.md`) |
| `ops/` | How the domain, auth redirects, email and the worker are wired; what an open tab does across a deploy; the runbook for the move from v1; the watch list of scale and cost limits; the stack and its support dates |
| [`v1/`](v1/README.md) | How v1 works: references its code still points at. Delete each as the rebuild replaces that code |
| `HANDOFF.md` | For a Claude picking up the project: who does what, where the truth is, how the work moves |
| `LESSONS.md` | v1's full rulebook, kept for its stories; `CLAUDE.md` governs |

**Retired on 22 Dec** (on the `v1` branch and in git history; read with `git show v1:<path>`): `AUDIT_REPORT.md`,
`BRACKET_RETROSPECTIVE.md`, `LIGHT_MODE_SURVEY.md`, `NAV_AUDIT.md`, `RUNBOOK-TRIP-WEEK.md`,
`TRIP_WEEK_PHASE0.md`, `docs/PHASE0-composable-primitives*.md`, `_archive/`, and the June `design/` handoff
folder. Each was a finished audit, report, runbook or one-off design handoff with nothing left to act on.

New docs go in one of these folders, never at the repo root. A spec or report written for one build either
moves to its home when it lands or is deleted once the build is done.

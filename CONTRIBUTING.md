# Contributing

Start with [README.md](README.md) to run the app. The working rules, for agents and people alike, are in
[`CLAUDE.md`](CLAUDE.md); this page is the short version.

- **Branch off `main`**; a ruleset blocks direct commits. One feature per branch, one commit per task.
- **Open a PR against `main`**; CI (Vitest and the merge-blocking Playwright specs) must be green to merge.
- **Done** means built, tested, committed, `npx tsc --noEmit` clean, lint clean, no console errors, and the
  first look at any new screen asked for.
- **Migrations** are files in `supabase/migrations/` that replay from an empty database. Zach applies them to
  production by hand, only after they merge; check which project your machine is linked to first.
- **What to build next** comes from the D-numbers in `docs/design/REDESIGN_PLAN.md`, the spec in `docs/specs/`
  and the Rebuild Board.

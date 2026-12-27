# Picking up this project

For a Claude starting fresh on Put Me Down For: a new session, a new model, or a chat that can't see the last
one. `CLAUDE.md` tells you how to build; this tells you who does what, where the truth is, and how the work
moves. Read both, then the current phase on the Rebuild Board.

## One copy of everything

**The repo is the only copy.** Docs, decisions, specs and the parts library live here, on `main` (or on the
branch of an open PR, until it merges). Nothing is mirrored into the claude.ai project, on purpose: copies drift,
and decisions made from a stale copy were the most expensive mistake of v1.

- Read a doc from the repo at the moment you need it, not from memory of an earlier read.
- If you can't reach the repo, say so in your first line and stop. Don't answer from what a doc probably says.
- A decision isn't made until it's in the repo (a D-number in `docs/design/REDESIGN_PLAN.md`, or the spec) or
  on the Board. A decision that lives only in a chat is lost when the chat ends.

## Who does what

| Who | Does |
|---|---|
| **Zach** | Decides. Rules on design and permissions questions (when unsure, the way Microsoft Teams does it), merges every PR, runs every production migration, owns the accounts (Vercel, Supabase, GitHub, domains). Nothing goes to Claude Code without his OK. |
| **The PM Claude** (design, specs, review) | Draws on the Workflow Wireframes canvas from the parts in `docs/design/canvas/ds.py`, writes specs in `docs/specs/`, keeps the Board, triages issues at each phase gate (CLAUDE.md, "Issues and the Board"), reviews Claude Code's PRs. |
| **Claude Code** (the builder) | One task per session from a spec, on Zach's machine or in the cloud. Opus 5.5 for a Phase 0 report and architecture, Sonnet 5.5 for bounded tasks. Starts with a Phase 0 report and stops for Zach. |

**The loop:** Zach and the PM Claude design → the PM Claude writes or updates the spec → Zach OKs it →
Claude Code writes a Phase 0 report and stops → Zach OKs → Claude Code builds, a commit per task, and asks Zach
to look at each new screen at first render → the PM Claude reviews the PR → Zach merges and runs any migration.

## Where things are

| What | Where |
|---|---|
| Rules for building, environments, words | `CLAUDE.md` |
| Zach's decisions, by D-number | `docs/design/REDESIGN_PLAN.md` |
| The current phase's spec | `docs/specs/` (Phase 1: `CREWS_FOUNDATION.md`; Phase 2: `GAME_LOOP.md`) |
| Every doc, by folder | `docs/README.md` |
| What's done, what's next, every open issue's plan | **Rebuild Board**, artifact `22443fde-83fa-4d16-abd6-306afd9813df` |
| Every drawn screen | **Workflow Wireframes** canvas, artifact `e17a4737-614d-460c-952c-d99203105274` |
| Brand, style guide, logo, glyph boards | **Brand kit** canvas, artifact `b4fa2d70-65ff-444e-9916-c2498c81870a` |
| Zach's preferences and how he likes to work | Project memory in the claude.ai project (about the person, so it isn't in the repo) |

## Working on the artifacts

- **Read the live copy before you write.** Others write to these too. Merge your change onto what's there now;
  never publish an old local copy over it.
- **The Board** is a dataset (`datasets/items`, one JSON list of items with `id`, `phase`, `title`, `status`,
  `owner`, `source`, `link`, `note`, `added`). To change it: upload the new `items.json` as an asset, `db_write`
  a merge with `ifVersion` and `{source: {format: 'json', kind: 'file', name: 'items.json', url}, updated}`,
  then delete the old asset.
- **The canvas:** every drawing change comes with labeled before and after images of each changed screen, so
  Zach can compare without hunting. Build screens from `ds.py` parts only; a part that isn't there gets ruled
  first. Retire a screen by prefixing its title RETIRED, not by deleting it.
- **Comments:** reply in the comment's own thread, and don't resolve a thread Zach hasn't seen the answer in.
- Say a change was "updated", not "published".

## How Zach wants it

- Short, plain, US spelling. Decisions explained with the reason, so he can push back. "Unconfirmed" is a fine
  answer; a confident guess isn't.
- Rules are defaults, not commandments. Push back when you know better, and don't add a rule after one incident.
- Cost matters: no new paid service or plan change without his OK and the monthly number.
- Read today's app before redrawing a flow. Improve what exists; don't redesign it from scratch.
- Security: email is private and for identity only; production queries are read-only; never print credentials
  or decrypt env values; no personal data in audits or reports; the BBMI backup stays outside the repo.

## The current state

Not written here, because it goes stale: it's the Board's current phase, the open PRs, and the open issues.
Check all three before your first reply.

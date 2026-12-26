# Put Me Down For

A mobile-first scoreboard for crews who play together: golf, cards, any game, with trips, competitions and
history. This is the rebuild of BuddyTrip; the frozen v1 app is on the `v1` branch and still serves bbmi.app.

**Stack:** Next.js 16 (App Router) · React · TypeScript · Tailwind v4 · tRPC v11 · TanStack Query v5 · Supabase
(Postgres, Auth, Realtime) · Zod · Vitest · Playwright · Vercel.

## Run it locally

You need Node (see `.nvmrc`), npm, and Docker running for the local Supabase stack. The Supabase CLI comes as a
dev dependency (`npx supabase …`).

```bash
npm install
cp .env.example .env.local    # the defaults point at the local stack
scripts/start-local-supabase.sh seed   # boots the local stack, applies the migrations, adds test data, writes .env.test
npm run dev                   # http://localhost:3000
```

The script is bash: on Windows run it from Git Bash or WSL. The test logins are at the top of
[`supabase/seed.sql`](supabase/seed.sql). Local sign-in emails land in the local mailbox at http://127.0.0.1:54324. Tests run against the same local
stack: `npm test` (Vitest) and `npm run test:e2e` (Playwright; run `npx playwright install chromium` once).

## Where things are

| | |
|---|---|
| How to work in this repo (agents and people) | [`CLAUDE.md`](CLAUDE.md), [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Decisions, specs, design, audits | [`docs/`](docs/README.md) |
| The data shape | [`supabase/migrations/`](supabase/migrations) |

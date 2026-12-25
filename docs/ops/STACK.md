# The stack: what we use, why, and until when

Every major choice, with the reason we hold it and when its support ends. Patch and minor updates arrive weekly from
Dependabot (`.github/dependabot.yml`). Major versions need a reason and are decided at the stack review, every two
months: read this page, check each support date and advisory, and update it in the same PR as any change.

Last reviewed: 25 Dec 2026.

| Piece | Version | Why we use it | Support ends | Next step |
|---|---|---|---|---|
| Node | 24.x | Vercel's runtime; current LTS | Apr 2028 | none |
| Next.js | 15.5 | The app framework, on Vercel | Security releases end 31 Jan 2027 | Move to 16 (stack refresh, Phase 1) |
| React | 18.3 | Next's UI library | No releases since Apr 2024 | Move to 19 with Next 16 |
| TypeScript | 5.9 | Types across client, server and tests | Only the latest line gets fixes | 6.0 in the stack refresh, then 7 (native, about 10x faster) |
| ESLint | 9 | Lint gate in CI | npm marks 9 deprecated | 10 with Next 16 |
| Tailwind | 4 | Styling, tokens from `BRAND_TOKENS.md` | current | none |
| tRPC | 11 | Typed API between app and server | `@trpc/react-query` gets bug fixes only and goes in tRPC 12 | Move to `@trpc/tanstack-react-query` before 12 |
| TanStack Query | 5 | Client cache under tRPC | current | none |
| Zod | 4 | Input validation | current | none |
| Supabase (supabase-js, CLI 2) | 2 | Postgres, auth, realtime | current | CLI 3 at a review; CI pins the CLI in `ci.yml` |
| @supabase/ssr | 0.12 | Auth cookies in Next | 0.x, so minors can break | none |
| Vitest | 4 | Unit and database tests | current | 5 at a review |
| Playwright | 1.x | Browser tests | current | none |
| lucide-react | 0.577 | The rebuild's icon set (`ds.icon`) | 1.x is current | 1.x before Phase 2 screens |
| @tabler/icons-react | 3 | v1 only, 4 files | | Goes as the rebuild replaces those screens |
| @dnd-kit core/sortable | 6 / 10 | v1 reordering | No releases since Dec 2024; the author moved to `@dnd-kit/react` | Decide when the reorder screens are rebuilt |
| next-themes | 0.4 | Light and dark | No releases since Mar 2025 | Check with Next 16 |
| GitHub Actions | majors in the workflows | CI and the migrations workflow | per action | Check for new majors at each review: Dependabot doesn't open them |

## Held back on purpose

`package.json` `overrides` pins these until the stack refresh moves them deliberately:

- **vite 7.3.1.** Vitest 4.1 accepts Vite 8, which replaces the `esbuild` option in `vitest.config.mts`.
- **eslint-plugin-react-hooks 7.0.1.** 7.1 adds rules (`refs`, `set-state-in-effect` and others) that flag 47 places in
  v1 code. The rebuild's code should meet them, so the refresh turns them on.

Dependabot also leaves `@supabase/ssr` minors to the review: it is 0.x, so a minor can break, and it carries the
sign-in cookies.

## Known and accepted

- **`src/middleware.ts` keeps its name through Next 16**, which calls it `proxy.ts` and warns about the old name.
  `proxy.ts` always runs on Node, and this file runs on nearly every request, so the move is its own task: #1771.
- **PostCSS inside Next 15** (one high advisory) is fixed only by Next 16. It runs at build time on our own CSS.
- **`v1` (bbmi.app) stays on Next 15.5.12** with its advisories, by Zach's choice on 25 Dec 2026: it has no active users
  and is retired at cutover. Its data is guarded by the database's access rules, not by middleware.

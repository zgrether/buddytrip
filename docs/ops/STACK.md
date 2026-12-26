# The stack: what we use, why, and until when

Every major choice, with the reason we hold it and when its support ends. Patch and minor updates arrive weekly from
Dependabot (`.github/dependabot.yml`). Major versions need a reason and are decided at the stack review, every two
months: read this page, check each support date and advisory, and update it in the same PR as any change.

Last reviewed: 26 Dec 2026, at the end of the stack refresh.

| Piece | Version | Why we use it | Support ends | Next step |
|---|---|---|---|---|
| Node | 24.x | Vercel's runtime; current LTS | Apr 2028 | none |
| Next.js | 16.5 | The app framework, on Vercel | current | `proxy.ts` (#1771) |
| React | 19.3 | Next's UI library. Pages run the copy inside Next; unit tests run this one, so keep them on the same minor | current | none |
| TypeScript | 6.0 | Types across client, server and tests | 7 is current | 7 (native, about 10x faster) once typescript-eslint supports it |
| ESLint | 10 | Lint gate in CI | current | none |
| Tailwind | 4 | Styling, tokens from `BRAND_TOKENS.md` | current | none |
| tRPC | 11 | Typed API between app and server | `@trpc/react-query` gets bug fixes only and goes in tRPC 12 | Move to `@trpc/tanstack-react-query` before 12 |
| TanStack Query | 5 | Client cache under tRPC | current | none |
| Zod | 4 | Input validation | current | none |
| Supabase (supabase-js, CLI 2) | 2 | Postgres, auth, realtime | current | CLI 3 at a review. The CLI picks the Postgres the tests run on: when `package-lock.json` moves it, move the pins in `ci.yml` (two) and `prod-migrations.yml` too (#1751) |
| @supabase/ssr | 0.12 | Auth cookies in Next | 0.x, so minors can break | none |
| Vitest | 4 | Unit and database tests | current | 5 at a review |
| Playwright | 1.x | Browser tests | current | none |
| lucide-react | 1.96 | The rebuild's icon set (`ds.icon`) | current | Copy the redrawn icons to `docs/design/icons` with any update |
| @tabler/icons-react | 3 | v1 only, 4 files | | Goes as the rebuild replaces those screens |
| @dnd-kit core/sortable | 6 / 10 | v1 reordering | No releases since Dec 2024; the author moved to `@dnd-kit/react` | Decide when the reorder screens are rebuilt |
| next-themes | 0.4 | Light and dark | No releases since Mar 2025; works with Next 16 | none |
| GitHub Actions | majors in the workflows | CI and the migrations workflow | per action | Check for new majors at each review: Dependabot doesn't open them |

## Held back on purpose

- **TypeScript stays on 6.** Next runs with 7, but typescript-eslint doesn't load it, so lint would stop working.
- **17 v1 files skip four React lint rules** (`eslint.config.mjs` lists both). The list only shrinks, as the rebuild
  replaces the files.

Dependabot leaves `@supabase/ssr` minors to the review: it is 0.x, so a minor can break, and it carries the
sign-in cookies.

## Known and accepted

- **`npm ci` warns that three lint plugins don't list ESLint 10** (`import`, `jsx-a11y`, `react`, all brought by
  `eslint-config-next`). They run on it. The warnings end when the plugins update.
- **`src/middleware.ts` keeps its name through Next 16**, which calls it `proxy.ts` and warns about the old name.
  `proxy.ts` always runs on Node, and this file runs on nearly every request, so the move is its own task: #1771.
- **Next 16 sends about 30 kB more JavaScript per page than 15 did** (27 to 36 kB gzipped, 26 Dec 2026). It is Next's
  rewritten router and its React, not our code, and no setting takes it out: turning off the router's three new options
  saves 0.3 kB. Moving between pages makes the same requests as before.

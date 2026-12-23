import { defineConfig } from "vitest/config";
import path from "path";
import { loadTestEnv } from "./src/__tests__/helpers/testEnv";
import { PARKED_VITEST } from "./src/__tests__/parkedTests";

// `.env.test` (the local Supabase stack) ahead of `.env.local` (the app's own
// environment, which points at prod so `next dev` shows real data). Real env
// vars beat both, which is how CI's ephemeral stack wins.
//
// Shared with `global-setup.ts` deliberately: the guard that refuses a non-local
// database reads whatever this resolves to, and a guard reading a different
// resolution than the clients use cannot see what it is guarding.
loadTestEnv(__dirname);

export default defineConfig({
  // Match the Next app's automatic JSX runtime so component .tsx files (which omit
  // `import React`) render under react-dom/server in tests (the row-pattern
  // primitives are the first such test).
  esbuild: { jsx: "automatic" },
  test: {
    environment: "node",
    // Server-router tests run against the shared REMOTE Supabase project and do
    // many sequential round-trips per test (setPairings → setHandicap → score
    // entries → finish). Under CI load a single round-trip can spike to several
    // seconds, tipping a heavy test past the old 30s default and flaking the
    // merge gate (e.g. matches.test.ts "closed-out 3&2"). 60s gives real
    // headroom; a genuinely hung test still fails, just 30s later.
    testTimeout: 60_000,
    // Hooks (beforeAll: createTrip → addTripMember → createCompetition) hit the SAME
    // shared remote Supabase and the SAME CI-load latency spikes as tests, but vitest
    // defaults hookTimeout to 10s — so under concurrent load (every new integration suite
    // adds a beforeAll) the setup hooks flake the gate ("Hook timed out in 10000ms" on
    // games.saveConfig / matches) while the 60s tests pass. Match it to testTimeout; a
    // genuinely hung hook still fails, just with real headroom.
    hookTimeout: 60_000,
    /**
     * `**\/*.measure.test.ts` — instrumentation, not a gate.
     *
     * These files PRINT numbers and assert nothing (`grep -c 'expect('` on both:
     * zero), drive real writes in loops, and one of them needs a live Realtime
     * socket. `broadcastAmplification.measure.test.ts` has said in its own header
     * since it was written that it is "excluded from the default suite by
     * filename" — it was NOT: the default include glob matches `*.test.ts`, so
     * CI has been running it all along. Same shape as Playwright's `MEASURE=1`
     * gate on its measurement projects; this makes the vitest side match the
     * claim rather than leaving the claim false.
     *
     * `MEASURE=1` opts them back in — the SAME switch the Playwright config uses
     * for its measurement projects, so there is one thing to remember rather than
     * two. (vitest's CLI `--exclude` APPENDS to this list rather than replacing
     * it, so a per-run flag cannot undo an exclusion; it has to be the config.)
     *
     *     MEASURE=1 npx vitest run src/server/routers/slowPaths.measure.test.ts
     */
    exclude: [
      "e2e/**",
      "node_modules/**",
      // Waiting for their code to be carried to the new schema; the list says how it empties.
      ...PARKED_VITEST,
      ...(process.env.MEASURE ? [] : ["**/*.measure.test.ts"]),
    ],
    globalSetup: ["src/__tests__/helpers/global-setup.ts"],
    // Mirror Playwright's CI retry (playwright.config.ts: `process.env.CI ? 2 : 0`).
    // Post-Step-0 the whole suite hits ONE local Supabase PostgREST/Kong, which can
    // transiently 502 ("invalid response from upstream") under peak concurrency — a
    // test that would pass on a second attempt. Retry only in CI so local runs still
    // fail fast (a retry there would mask real failures during TDD); retries fire only
    // on failure, so the happy path is unaffected. (#638)
    // The 502's cause is now known (#1527): Kong reusing its upstream connections.
    // CI turns that off right after `supabase start`; locally, global setup refuses
    // to run until it is off (`assertKongReuseOff`), and prints the command.
    //
    // A retry that PASSES prints nothing in the default reporter, so this line
    // used to absorb failures invisibly — the 502s for months. `retryReporter`
    // names every retried test (summary line always, plus annotations and a job
    // summary table in Actions). Once that count has stayed at zero for a while,
    // this retry has no known job left and should go.
    retry: process.env.CI ? 2 : 0,
    reporters: ["default", "./src/__tests__/helpers/retryReporter.ts"],
    /**
     * EVERY RUN IS SHUFFLED — files and the tests inside them (#1527).
     *
     * A fixed order hid dozens of files whose tests read state an earlier test
     * had left (the #1527 sweep lists them): a game created by the case above, a claim the previous case made, a
     * cup the first case built. They passed only because they always ran in the
     * order they were written. With a new order every run, a test that leans on
     * another fails on some runs, so a new dependency cannot settle in quietly.
     *
     * Vitest prints the seed at the top of the run:
     *
     *     Running tests with seed "1790902716050"
     *
     * and the same order comes back with
     *
     *     npx vitest run --dir src --sequence.seed=1790902716050
     *
     * A failure that appears under one seed and not another is an ORDER
     * dependency until proven otherwise. The proof is a rerun at the SAME seed:
     * if a different test fails in the identical order, it is the transient
     * gateway 502 (#1527), which an order dependency cannot be.
     */
    sequence: { shuffle: true },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});

import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";
import { TEST_EMAIL_KEY } from "./src/__tests__/helpers/emailKey";
import { PARKED_E2E } from "./src/__tests__/parkedTests";

// Load .env.local for local runs (NEXT_PUBLIC_SUPABASE_URL, service key, etc.).
// In CI these come from job env (GitHub secrets); a missing .env.local is a
// silent no-op, so this is safe in both places.
loadEnv({ path: ".env.local" });

const STORAGE_STATE = "e2e/.auth/owner.json";

/**
 * Where the app under test is served.
 *
 * Defaults to :3000 — unchanged for CI and for an ordinary local run. The
 * override exists so a MEASUREMENT run can serve a PRODUCTION build on a free
 * port while a dev server already holds :3000; measuring `next dev` measures the
 * dev server's on-demand compilation rather than the app. Inert unless set.
 */
const PORT = process.env.E2E_PORT ?? "3000";
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  // Waiting for their screens to be carried to the new schema (parkedTests.ts). Until then what runs is the
  // sign-in: a real login through the real page, against the new database.
  testIgnore: PARKED_E2E.map((f) => f.replace(/^e2e\//, "**/")),
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // `retryReporter` always prints one `[retries] N e2e tests needed a retry`
  // line (and, in CI, an annotation + job-summary row per retried test): a test
  // that only passes on retry is otherwise green and invisible (#1552, #1590).
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }], ["./e2e/retryReporter.ts"]]
    : [["html"], ["./e2e/retryReporter.ts"]],
  use: {
    baseURL: BASE_URL,
    // CI records each test's FIRST attempt and keeps the trace only if it failed.
    // `on-first-retry` recorded the retry, which is the attempt that PASSES, so a
    // test that failed once and then passed never left a trace of the failure:
    // 15 of 81 runs after #1590 did exactly that and left nothing to read (#1655).
    trace: process.env.CI ? "retain-on-first-failure" : "on-first-retry",
  },
  projects: [
    // Logs in as test-owner once and saves the session; the critical-path
    // project depends on it so it starts already-authenticated (the middleware
    // does a server-side getUser() that route-mocks can't satisfy).
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      // The merge-blocking CI gate: the real-UI scoring SPINES — stroke
      // (critical-path), match-play (the reference format the config-checklist
      // + future formats build on), and the SIDE GAME (PR 6: a game with no
      // competition, created → live → scored → finalized → winner shown — the
      // spec that would have caught side games reading as stuck). The other
      // e2e/*.spec.ts files are the deferred mocked set (Issue #29) and match no
      // project, so they don't run. `play-one-game` is the rebuild's own loop,
      // `live-game` the same game on two phones, `unsaved-scores` a bad connection, `golf-round` golf,
      // `signed-out` everything before there is an account, `game-crew` a game that gets a crew,
      // `crew-pages` the Crews tab and a crew's page, `crew-settings` its settings, archiving and deleting,
      // `crew-members` who is in it, `crew-adding` bringing people in,
      // `addresses` every address, signed in and out, `session-ended` a session that ends somewhere else, and
      // `stop-emails` "don't email me again", and `invite` an invite's link to the crew.
      name: "critical-path",
      testMatch: /(critical-path|match-play|side-game|play-one-game|live-game|unsaved-scores|golf-round|signed-out|game-crew|crew-pages|crew-settings|crew-members|crew-adding|crew-sending|addresses|session-ended|stop-emails|invite)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
      dependencies: ["setup"],
    },
    // Instrumentation, not a gate. CI runs a BARE `npx playwright test`, which
    // runs every REGISTERED project — so measurement specs are registered only
    // under MEASURE=1 and do not exist to the runner otherwise. They print
    // numbers rather than asserting them, and they drive real lifecycle writes
    // in a loop, which is not something a merge gate should be doing.
    ...(process.env.MEASURE
      ? [
          {
            name: "verify-game-surface",
            testMatch: /game-surface-verify\.spec\.ts/,
            use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
            dependencies: ["setup"],
          },
          {
            name: "measure",
            testMatch: /correction-latency\.spec\.ts/,
            use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
            dependencies: ["setup"],
          },
          {
            // The three slow paths (Home / correct / save-scoring-changes),
            // instrumented at identical marks so before-and-after are comparable.
            name: "measure-slow-paths",
            testMatch: /slow-paths-latency\.spec\.ts/,
            use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
            dependencies: ["setup"],
          },
        ]
      : []),
  ],
  webServer: {
    // CI runs the prebuilt app (the workflow does `npm run build` first) so
    // there's no flaky on-demand route compilation mid-test; locally, dev is
    // fine and reuses an already-running server.
    // `E2E_PORT` also selects the PROD server: the only reason to move off :3000
    // is to measure a production build, and `next dev` on a custom port would
    // defeat the point of moving.
    command: process.env.CI || process.env.E2E_PORT ? `npm run start -- --port ${PORT}` : "npm run dev",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { EMAIL_HASH_KEY: TEST_EMAIL_KEY },
  },
});

import { test as setup } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { resolve } from "path";

/**
 * Auth setup — runs once before the critical-path test. Logs in as each
 * test login through the REAL login UI so @supabase/ssr writes the session
 * cookie the middleware's server-side getUser() accepts, then saves the session
 * to storageState. The critical-path project depends on this and reuses it, so
 * it starts already-authenticated (route-mocking can't satisfy the server-side
 * auth check — that's what kept the old e2e specs from ever reaching /trips/*).
 */

/** The second one is for the tests with two phones (twoPhones.ts). */
const LOGINS = [
  { email: "test-owner@buddytrip.app", name: "Test Owner", file: "owner.json" },
  { email: "test-planner@buddytrip.app", name: "Test Planner", file: "planner.json" },
];
const PASSWORD = "BuddyTripTest2026!"; // same shared test password as vitest global-setup

for (const { email, name, file } of LOGINS) setup(`authenticate as ${name}`, async ({ page }) => {
  // 1. Ensure the login exists on the project (idempotent) — the same user
  //    vitest's global-setup creates. Self-contained so the E2E CI job doesn't
  //    depend on the vitest job having run first.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("E2E auth setup needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in env");
  }
  const admin = createClient(url, serviceKey);
  const { data: list, error: listErr } = await admin.auth.admin.listUsers();
  if (listErr) throw new Error(`Failed to list users: ${listErr.message}`);
  let id = list?.users?.find((u) => u.email === email)?.id;
  if (!id) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { name },
    });
    if (error) throw new Error(`Failed to create ${email}: ${error.message}`);
    id = data.user.id;
  }
  // They have chosen their name, so signing in doesn't ask for it.
  const named = await admin.from("accounts").update({ display_name: name }).eq("id", id);
  if (named.error) throw new Error(`Failed to name ${email}: ${named.error.message}`);

  // 2. Log in through the UI (the real signInWithPassword path).
  await page.goto("/login");
  await page.getByRole("button", { name: "Use a password" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  // 3. Home, by way of /welcome: the cookie is set and the server accepts it.
  await page.waitForURL("/", { timeout: 30_000 });

  // 4. Persist the session for the dependent project.
  await page.context().storageState({ path: resolve(__dirname, ".auth", file) });
});

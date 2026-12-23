/**
 * Vitest globalSetup — creates shared persistent test users and signs them in.
 *
 * Architecture:
 *   - 4 shared users (owner, planner, member, outsider) — created idempotently
 *   - signInWithPassword called exactly 4 times per run (once per user)
 *   - Tokens saved to .test-auth.json for test files to read
 *   - Users persist across runs — never deleted
 *   - Test isolation comes from unique crews, not unique users
 *   - The access-rule tests don't use these at all: each gets a database of its own (src/__tests__/db/guardDb.ts)
 */

import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "fs";
import { resolve } from "path";
import { assertLocalTestDatabase } from "./assertLocalTestDatabase";
import { assertKongReuseOff } from "./assertKongReuseOff";
import { loadTestEnv, resolvedSupabaseUrl } from "./testEnv";
import { sweepLeakedCrews } from "./sweepLeakedCrews";
import { buildGuardTemplate, dropGuardDatabases } from "../db/guardTemplate";

// The SAME loader `vitest.config.mts` uses — `.env.test` (local stack) ahead of
// `.env.local` (the app's own environment, which points at prod). Two callers
// resolving the environment separately is how the guard below ends up judging
// something other than what the clients are built from.
loadTestEnv(resolve(__dirname, "../../.."));

const SUPABASE_URL = resolvedSupabaseUrl()!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const AUTH_FILE = resolve(__dirname, "../../../.test-auth.json");

export interface SharedUser {
  id: string;
  email: string;
  access_token: string;
  refresh_token: string;
}

export interface AuthData {
  owner: SharedUser;
  planner: SharedUser;
  member: SharedUser;
  outsider: SharedUser;
}

const USERS = [
  { key: "owner", email: "test-owner@buddytrip.app", name: "Test Owner" },
  { key: "planner", email: "test-planner@buddytrip.app", name: "Test Planner" },
  { key: "member", email: "test-member@buddytrip.app", name: "Test Member" },
  { key: "outsider", email: "test-outsider@buddytrip.app", name: "Test Outsider" },
] as const;

const PASSWORD = "BuddyTripTest2026!";

/** When this run began: the teardown sweep only touches rows created after it. */
let RUN_STARTED_AT: string | null = null;

export async function setup() {
  // BEFORE any client is built, and before the first write. This is the single
  // chokepoint every run passes through, which is why the guard lives here
  // rather than in `test-setup.ts` (per-file) or in a convention nobody can
  // enforce. See `assertLocalTestDatabase` for what it caught.
  assertLocalTestDatabase(SUPABASE_URL);
  // Then the local Kong: a stack restart silently turns its connection reuse back
  // on, and writes start failing as 502s (#1527). CI checks this in its own step.
  assertKongReuseOff(SUPABASE_URL);
  RUN_STARTED_AT = new Date().toISOString();

  const admin = createClient(SUPABASE_URL, SERVICE_KEY);
  const result: Record<string, SharedUser> = {};

  // List all users once, outside the loop
  const { data: existing, error: listError } = await admin.auth.admin.listUsers();
  if (listError) {
    throw new Error(
      `Failed to list users: ${listError.message}. ` +
      `If "Legacy API keys are disabled", update SUPABASE_SERVICE_ROLE_KEY to the new format from your Supabase dashboard.`
    );
  }

  for (const u of USERS) {
    let userId: string | undefined;
    const found = existing?.users?.find((x) => x.email === u.email);

    if (found) {
      userId = found.id;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: u.email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { name: u.name },
      });
      if (error) {
        const hint = error.message.includes("Legacy API keys")
          ? " Update SUPABASE_SERVICE_ROLE_KEY to the new format from your Supabase dashboard."
          : "";
        throw new Error(`Failed to create ${u.key}: ${error.message}.${hint}`);
      }
      userId = data.user.id;
    }

    // Sign in (exactly 1 call per user)
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SERVICE_KEY },
      body: JSON.stringify({ email: u.email, password: PASSWORD }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Failed to sign in ${u.key}: ${res.status} ${body}`);
    }
    const session = await res.json();

    result[u.key] = {
      id: userId!,
      email: u.email,
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    };
  }

  writeFileSync(AUTH_FILE, JSON.stringify(result));
  console.log("[global-setup] Signed in 4 shared test users");

  buildGuardTemplate();
}

export async function teardown() {
  if (!RUN_STARTED_AT) return;
  dropGuardDatabases();

  // The shared users persist across runs. What a run CREATED does not (#1516): find it, say what it was, and
  // remove it. In CI a leak FAILS the run, so a new one is loud; locally a run may have been interrupted.
  const leaked = await sweepLeakedCrews(createClient(SUPABASE_URL, SERVICE_KEY), RUN_STARTED_AT);
  if (leaked.length > 0) {
    const message =
      `[global-teardown] ${leaked.length} crew(s) survived their file's cleanup (removed now):\n  ` + leaked.join("\n  ");
    if (process.env.CI) throw new Error(message);
    console.warn(message);
  }
}

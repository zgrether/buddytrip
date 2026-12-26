#!/usr/bin/env node
// Move script, part 1 (P1-26): v1's crews and people into the new database. docs/ops/MOVE.md is the runbook.
//
//   node scripts/move/move.mjs plan      read v1, write nothing, print counts (the default)
//   node scripts/move/move.mjs apply     logins, then everything else in one transaction, then the checks
//   node scripts/move/move.mjs verify    the checks alone
//
// Prints counts and ids. Never a name, an email or a password hash.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { buildPlan } from "./plan.mjs";
import { applyPlan, moveLogins, readMarks, readV1, verify } from "./db.mjs";

const V1_REF = "nezhuwyfirrbmyojpiyx";
const PMDF_REF = "rvmzwmvrdurzoblqplll";
const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/**
 * How to open a database. The local stack is plain. Anything else is always TLS, checked against Supabase's CA
 * certificate and the host's name, whatever the connection string says: `pg` leaves TLS off for Supabase's
 * string as copied, and Supabase accepts that. Without the certificate there is no run.
 * @param {string} url
 * @param {Record<string, string | undefined>} env
 * @param {(file: string, encoding: "utf8") => string} [read]
 */
export function pgConfig(url, env, read = readFileSync) {
  const u = new URL(url);
  if (LOCAL.has(u.hostname)) return { connectionString: url };
  const file = env.MOVE_SUPABASE_CA;
  if (!file) throw new Error(`REFUSING: ${u.hostname} is not local and MOVE_SUPABASE_CA is not set. It is the path of Supabase's CA certificate (docs/ops/MOVE.md)`);
  const ca = read(file, "utf8");
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error(`REFUSING: ${file} is not a certificate`);
  // An ssl setting in the string would win over the one given here, so none is left in it.
  for (const key of [...u.searchParams.keys()]) if (/^ssl|^uselibpqcompat$/i.test(key)) u.searchParams.delete(key);
  return { connectionString: u.toString(), ssl: { ca, rejectUnauthorized: true } };
}

/** Where the run reads and writes. Throws rather than guess: the wrong target here is real people's data. */
export function resolveTargets(env, args) {
  const need = (k) => { if (!env[k]) throw new Error(`${k} is not set`); return env[k]; };
  const v1 = need("MOVE_V1_DB_URL"), db = need("MOVE_TARGET_DB_URL"), api = need("MOVE_TARGET_API_URL");
  const key = need("MOVE_TARGET_SERVICE_KEY");
  if (v1 === db) throw new Error("REFUSING: v1 and the target are the same database");
  for (const [label, value] of [["MOVE_TARGET_DB_URL", db], ["MOVE_TARGET_API_URL", api]]) {
    if (value.includes(V1_REF)) throw new Error(`REFUSING: ${label} points at v1`);
    const { hostname: host, protocol } = new URL(value);
    if (LOCAL.has(host)) continue;
    if (label === "MOVE_TARGET_API_URL" && protocol !== "https:") throw new Error(`REFUSING: ${label} is not local and not https`);
    if (!args.includes("--target=pmdf")) throw new Error(`REFUSING: ${label} is not the local stack. The cutover run says --target=pmdf`);
    if (!value.includes(PMDF_REF)) throw new Error(`REFUSING: ${label} is neither the local stack nor PMDF`);
  }
  return { v1, db, api, key };
}

function printPlan(plan) {
  const c = plan.counts;
  for (const [key, n] of Object.entries(c.crews)) {
    console.log(`${key}: ${n.people} people (${n.members} members, ${n.invited} invited, ${n.admins} admins)`);
    console.log(`  left behind: ${n.noEmail} with no email, ${n.excluded} excluded, ${n.deleted} deleted accounts`);
  }
  console.log(`logins to move: ${c.logins}`);
  console.log(`accounts on no carried trip, not moved: ${c.accountsOnNoCarriedTrip}`);
  console.log(`excluded test accounts: ${c.accountsExcluded}`);
  console.log(`v1 logins with no account row, not moved: ${c.loginsWithoutAccountRow}`);
  console.log(`icons cleared (Leaf, Sprout, Rock): ${c.iconsCleared}`);
  console.log(`photos kept in v1's storage: ${c.avatarUrlsOnV1Storage}`);
  console.log(`game seats held by people with no email, for part 2: ${c.noEmailSeatsForPart2}`);
  for (const s of plan.stops) console.log(`STOP: ${s}`);
}

async function main(args) {
  const command = args.find((a) => !a.startsWith("--")) ?? "plan";
  if (!["plan", "apply", "verify"].includes(command)) throw new Error(`unknown command "${command}"`);
  const t = resolveTargets(process.env, args);
  const excludeFile = process.env.MOVE_EXCLUDE_FILE ?? ".move/exclude.json";
  if (!existsSync(excludeFile)) throw new Error(`${excludeFile} is missing. It lists the test accounts to leave behind: {"accounts": ["<v1 id>"]}`);
  const exclude = new Set(JSON.parse(readFileSync(excludeFile, "utf8")).accounts);

  const v1 = new pg.Client(pgConfig(t.v1, process.env));
  const target = new pg.Client(pgConfig(t.db, process.env));
  await v1.connect();
  await target.connect();
  try {
    const plan = buildPlan(await readV1(v1), { exclude, marks: await readMarks(target) });
    const skippedFile = `${dirname(excludeFile)}/skipped.json`;
    mkdirSync(dirname(skippedFile), { recursive: true });
    writeFileSync(skippedFile, JSON.stringify(plan.skipped, null, 2));
    printPlan(plan);
    console.log(`who was left behind, by id: ${skippedFile} (local only)`);
    if (plan.stops.length) throw new Error(`${plan.stops.length} stops. Nothing was written.`);
    if (command === "plan") return;

    if (command === "apply") {
      const admin = createClient(t.api, t.key, { auth: { persistSession: false, autoRefreshToken: false } });
      const logins = await moveLogins(admin, target, plan);
      console.log(`logins: ${logins.created} created, ${logins.skipped} already there`);
      console.log("written:", JSON.stringify(await applyPlan(target, plan)));
    }
    const failed = await verify(target, plan, { exclude });
    for (const f of failed) console.log(`FAILED: ${f}`);
    if (failed.length) throw new Error(`${failed.length} checks failed`);
    console.log("all checks passed");
  } finally {
    await v1.end();
    await target.end();
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replaceAll("\\", "/").split("/").pop())) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}

// The worker in a busy round (P1-28): how long a job waits to be claimed, and how long one run takes against Vercel's
// 60 seconds. It runs the app's own `runWorker`. LOCAL ONLY (lib.mjs refuses any other host).
//
//   node --env-file=.env.test scripts/load/worker.mjs busy      about 4 minutes; needs the stack
//   node --env-file=.env.test scripts/load/worker.mjs slow      about 2 minutes; the database is pretended
//
// `busy`: 20 competitions at once, 12 scores a second between them for two minutes. Each score queues its standings the
// way the trigger does: one job waiting per competition, however many scores. The standings calculation is P5-04's, so
// a stand-in takes its time: 50, 250 or 1,000 ms. The worker starts as today (once a minute), then as a nudge would
// start it (after each score). Only the second needs all three sizes: on the schedule the wait is the minute.
// `slow`: every call to the database takes as long as named. 20 s is where the worker's own client gives up.
import { fileURLToPath } from "node:url";
import pg from "pg";
import { rolldown } from "rolldown";
import { admin, assertLocal, summarize } from "./lib.mjs";

assertLocal();
const root = fileURLToPath(new URL("../../", import.meta.url));
const bundle = await rolldown({ input: `${root}src/server/lib/worker.ts`, platform: "node", resolve: { alias: { "@": `${root}src` } }, logLevel: "silent" });
const file = `${root}node_modules/.cache/load-worker.mjs`;
await bundle.write({ file, format: "esm", codeSplitting: false });
const { runWorker } = await import(file);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (o) => console.log(JSON.stringify(o));
if (process.argv[2] === "slow") await slow();
else await busy();

async function busy() {
  const STAGES = 20;
  const PER_SECOND = 12;
  const db = new pg.Client({ connectionString: process.env.LOAD_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres" });
  await db.connect();
  const service = admin();
  const play = async ({ start, computeMs, seconds }) => {
    await db.query("DELETE FROM events");
    const runs = [];
    const busyRuns = new Set();
    const run = () => {
      const t0 = performance.now();
      const p = runWorker(service, { standings_compute: () => sleep(computeMs) }).then((r) => r.done + r.failed && runs.push(performance.now() - t0));
      busyRuns.add(p.finally(() => busyRuns.delete(p)));
      return p;
    };
    const schedule = start === "schedule" ? setInterval(run, 60_000) : null;
    let scores = 0;
    for (const end = Date.now() + seconds * 1000; Date.now() < end; scores++) {
      await db.query("SELECT private.enqueue('standings_compute', '{}', $1)", [`load-${Math.floor(Math.random() * STAGES)}`]);
      if (start === "nudge") void run();
      await sleep(1000 / PER_SECOND);
    }
    clearInterval(schedule);
    await sleep(computeMs + 500);
    await Promise.all(busyRuns);
    await run(); // what came in after the last one: not counted
    const { rows } = await db.query("SELECT extract(epoch FROM claimed_at - run_after) * 1000 AS ms FROM events WHERE status = 'done' ORDER BY id");
    say({ start, computeMs, scores, jobs: rows.length, waitMs: summarize(rows.map((r) => Number(r.ms))), runMs: summarize(runs) });
  };
  await play({ start: "schedule", computeMs: 250, seconds: 125 });
  for (const computeMs of [50, 250, 1000]) await play({ start: "nudge", computeMs, seconds: 25 });
  // Everything due at once: a day the worker was off.
  await db.query("DELETE FROM events");
  await db.query("INSERT INTO events (kind, dedupe_key) SELECT 'standings_compute', 'load-' || n FROM generate_series(1, 200) n");
  const t0 = performance.now();
  const r = await runWorker(service, { standings_compute: () => sleep(1000) });
  say({ start: "200 jobs of 1,000 ms at once", ...r, runMs: Math.round(performance.now() - t0) });
  await db.query("DELETE FROM events");
  await db.end();
}

async function slow() {
  // A job that takes `calls` calls of its own before the one that ends it, and `other` ms outside the database.
  const jobs = { standings: { calls: 2, other: 0 }, email: { calls: 2, other: 10_000 } };
  const one = async (kind, callMs) => {
    let left = 500;
    const answer = { claim_events: () => (left > 0 ? Array.from({ length: 10 }, () => ({ id: left--, kind: "standings_compute", payload: {}, status: "claimed", attempts: 1 })) : []), finish_event: () => "done" };
    const client = { rpc: async (name) => (await sleep(callMs), { data: answer[name]?.() ?? null, error: null }) };
    const { calls, other } = jobs[kind];
    const t0 = performance.now();
    const r = await runWorker(client, { standings_compute: async (db) => { for (let i = 0; i < calls; i++) await db.rpc("work"); await sleep(other); } })
      .catch((e) => ({ done: 0, gaveUp: e.message }));
    return { kind, callMs, ...r, runSeconds: +((performance.now() - t0) / 1000).toFixed(1) };
  };
  const all = Object.keys(jobs).flatMap((kind) => [100, 1000, 5000, 8000, 15_000, 19_000].map((ms) => one(kind, ms)));
  for (const r of await Promise.all(all)) say({ ...r, past60: r.runSeconds > 60 });
}

// Load test: people scoring live games while others watch them, through the app's own procedures.
//
//   node --env-file=.env.test scripts/load/load.mjs --scorers 4 --watchers 20 --duration 60 --hole-every 20
//   node --env-file=.env.test scripts/load/load.mjs --reads       (the pages, one at a time, 40 times each)
//
// Local, or the one throwaway copy lib.mjs names; it refuses any other database. Needs seed-bulk.sql, and the app built
// for that database and served here at LOAD_APP_URL (http://localhost:3210). docs/audits/LOAD_TEST.md has the commands.
// Against the copy only saves and reads are measured: a cloud thread can't hold the live connection, or reach the
// database to count its messages, jobs and connections.
//
//   scorer   Every --hole-every seconds enters a foursome's hole, 4 scores about a second apart, with `play.setScore`.
//            Four scorers to a game, as many games as that takes (up to 9). A real hole is about 12 minutes.
//            Like the app, a save that fails is sent again up to 4 times (0.5, 1, 2, 4 s): `failed` counts first
//            tries that failed, `lost` the saves that never landed.
//   watcher  Joins the game's private topic, reads the game once with `play.get`, and keeps it up to date from the
//            messages, as `useLiveGame` does. Watcher i watches game i mod games. At the end its copy must equal a
//            fresh read, cell for cell.
//   board    With --boards n, that many more hold the competition's topic and the game list's page.
//
// Exits 1 when the run breaches BAR. Break it on purpose before believing a pass: stop PostgREST mid-run with
// `docker stop supabase_rest_buddytrip`.
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { ANON_KEY, CUP, crew, liveGame, liveSeat, signIn, summarize, SUPABASE_URL, target, trpcMutation, trpcQuery, userEmail } from "./lib.mjs";

const LOCAL = target() === "local";
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? dflt : process.argv[i + 1];
};
const DB = arg("db-container", "supabase_db_buddytrip");
const sql = (q) => execFileSync("docker", ["exec", DB, "psql", "-U", "postgres", "-X", "-q", "-At", "-c", q], { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bump = (obj, k) => (obj[k] = (obj[k] ?? 0) + 1);

if (process.argv.includes("--reads")) await reads();
else await round();

async function reads() {
  const today = new Date().toISOString().slice(0, 10);
  const pages = [
    ["Home, 5,000 finished games", 3, "home.get", { today }],
    ["Home, one competition", 60, "home.get", { today }],
    ["a crew's games, 5,000", 3, "lists.crewGames", { crewId: crew(5000), status: "complete", limit: 30 }],
    ["a crew's games, 408", 150, "lists.crewGames", { crewId: crew(408), status: "complete", limit: 30 }],
    ["one game, 288 scores", 3, "play.get", { gameId: "10ad0004-0000-4000-8000-000000010001" }],
  ];
  for (const [what, n, path, input] of pages) {
    const session = await signIn(userEmail(n));
    const scans = () => sql("SELECT pg_stat_clear_snapshot(); SELECT string_agg(relname || ':' || seq_scan, ' ' ORDER BY relname) FROM pg_stat_user_tables WHERE relname IN ('games', 'home_items', 'score_entries')").split("\n").pop();
    await trpcQuery(session, path, input);
    if (LOCAL) await sleep(1500); // the counters are written about once a second
    const before = LOCAL && scans();
    const ms = [];
    for (let i = 0; i < 40; i++) {
      const r = await trpcQuery(session, path, input);
      if (!r.ok) throw new Error(`${what}: ${r.status} ${r.error}`);
      ms.push(r.ms);
    }
    if (LOCAL) await sleep(1500);
    console.log(what, JSON.stringify(summarize(ms)), !LOCAL ? "" : before === scans() ? "no full scan" : `FULL SCANS ${before} -> ${scans()}`);
  }
}

async function round() {
  const SCORERS = Number(arg("scorers", 4));
  const WATCHERS = LOCAL ? Number(arg("watchers", 20)) : 0;
  const BOARDS = LOCAL ? Number(arg("boards", 0)) : 0;
  const DURATION_S = Number(arg("duration", 60));
  const HOLE_EVERY_S = Number(arg("hole-every", 20));
  const GAMES = Math.min(9, Math.ceil(SCORERS / 4));
  const BAR = { errorRate: 0.01, writeP95: 1000, readP95: 2000, delivery: 0.99 };
  const stats = { writes: [], firstTryFailed: 0, lost: 0, status: {}, reads: [], readFailed: 0, messages: 0, delay: [], subscribeFailed: 0, connections: 0 };
  const games = Array.from({ length: GAMES }, (_, i) => liveGame(i + 1));
  if (LOCAL) sql(`DELETE FROM score_entries WHERE game_id IN (${games.map((g) => `'${g}'`)}); DELETE FROM realtime.messages; DELETE FROM events`);

  const sessions = [];
  for (let n = 1; n <= Math.min(200, SCORERS + WATCHERS + BOARDS); n += 10) {
    sessions.push(...(await Promise.all(Array.from({ length: Math.min(10, SCORERS + WATCHERS + BOARDS - n + 1) }, (_, k) => signIn(userEmail(n + k))))));
  }
  const session = (i) => sessions[i % sessions.length];

  // ── watchers ──
  const clients = [];
  const sentAt = new Map();
  const cellKey = (g, p, u) => `${g}|${p}|${u}`;
  const join = async (s, topic, onMessage) => {
    const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    clients.push(client);
    await client.realtime.setAuth(s.accessToken);
    const joined = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 15_000);
      client.channel(topic, { config: { private: true } }).on("broadcast", { event: "changed" }, (m) => onMessage(m.payload)).subscribe((status) => {
        if (!["SUBSCRIBED", "CHANNEL_ERROR", "TIMED_OUT"].includes(status)) return;
        clearTimeout(timer);
        resolve(status === "SUBSCRIBED");
      });
    });
    if (!joined) stats.subscribeFailed++;
  };
  const readGame = async (s, gameId) => {
    const r = await trpcQuery(s, "play.get", { gameId });
    if (r.ok) stats.reads.push(r.ms);
    else stats.readFailed++;
    return new Map((r.data?.scores ?? []).map((c) => [cellKey(gameId, c.unitId, c.label), c.value]));
  };
  const copies = [];
  const watcher = async (i) => {
    const [s, gameId] = [session(SCORERS + i), games[i % GAMES]];
    const copy = { gameId, cells: new Map() };
    await join(s, `game:${gameId}`, (m) => {
      if (m.kind !== "scores") return;
      stats.messages++;
      for (const c of m.cells) {
        const key = cellKey(gameId, c.playerId, c.unit);
        copy.cells.set(key, c.value);
        const sent = sentAt.get(`${key}|${c.value}`);
        if (sent) stats.delay.push(performance.now() - sent);
      }
    });
    copy.cells = await readGame(s, gameId);
    copies.push(copy);
  };
  const all = [...Array.from({ length: WATCHERS }, (_, i) => () => watcher(i)), ...Array.from({ length: BOARDS }, (_, i) => () => join(session(SCORERS + WATCHERS + i), `competition:${CUP}`, () => {}))];
  for (let i = 0; i < all.length; i += 20) await Promise.all(all.slice(i, i + 20).map((f) => f()));
  if (LOCAL) sql("DELETE FROM realtime.messages");

  // ── scorers ──
  let running = true;
  let saved = 0;
  const save = async (s, cell) => {
    const input = { ...cell, enteredAt: new Date().toISOString() }; // a retry sends the first try's time (migration 010)
    const key = cellKey(input.gameId, input.playerId, input.label);
    sentAt.set(`${key}|${input.value}`, performance.now());
    for (let tries = 0; ; tries++) {
      const r = await trpcMutation(s, "play.setScore", input);
      if (r.ok) return void (saved++, stats.writes.push(r.ms));
      if (tries === 0) stats.firstTryFailed++;
      bump(stats.status, `${r.status} ${r.error ?? ""}`.trim());
      if (tries === 4) return void stats.lost++;
      await sleep(500 * 2 ** tries);
    }
  };
  const scorer = async (i) => {
    const [game, four] = [Math.floor(i / 4) % GAMES, i % 4];
    await sleep((i * HOLE_EVERY_S * 1000) / SCORERS); // the groups spread over the interval
    for (let n = 0; running; n++) {
      const t0 = Date.now();
      const saves = [];
      for (let k = 1; k <= 4 && running; k++) {
        // The second time round the course every value is another one.
        saves.push(save(session(i), { gameId: games[game], playerId: liveSeat(game + 1, four * 4 + k), label: String((n % 18) + 1), value: 3 + Math.floor(n / 18) }));
        await sleep(900);
      }
      await Promise.all(saves);
      await sleep(Math.max(0, HOLE_EVERY_S * 1000 - (Date.now() - t0)));
    }
  };
  const sampler = (async () => {
    while (LOCAL && running) {
      stats.connections = Math.max(stats.connections, Number(sql("SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend'")));
      await sleep(2000);
    }
  })();
  const tasks = Array.from({ length: SCORERS }, (_, i) => scorer(i));
  await sleep(DURATION_S * 1000);
  running = false;
  await Promise.all([...tasks, sampler]);
  await sleep(2000);

  // ── what came of it ──
  const rows = (q) => (LOCAL ? sql(q).split("\n").filter(Boolean) : []);
  const topics = rows("SELECT split_part(topic, ':', 1) || ' ' || (payload ->> 'kind') || ' ' || count(*) FROM realtime.messages GROUP BY split_part(topic, ':', 1), payload ->> 'kind' ORDER BY 1");
  const [scoreMessages] = rows("SELECT count(*) FROM realtime.messages WHERE payload ->> 'kind' = 'scores'").map(Number);
  const jobs = rows("SELECT kind || ' ' || status || ' ' || count(*) FROM events GROUP BY kind, status");
  const fresh = new Map(await Promise.all(games.map(async (g) => [g, await readGame(session(0), g)])));
  const same = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
  const stale = copies.filter((c) => !same(c.cells, fresh.get(c.gameId))).length;
  await Promise.all(clients.map((c) => c.removeAllChannels().catch(() => {})));

  const [writes, read] = [summarize(stats.writes), summarize(stats.reads)];
  const expected = copies.reduce((sum, c) => sum + Number(sql(`SELECT count(*) FROM realtime.messages WHERE topic = 'game:${c.gameId}' AND payload ->> 'kind' = 'scores'`)), 0);
  const delivery = WATCHERS ? stats.messages / expected : 1;
  const errorRate = (stats.firstTryFailed + stats.readFailed) / (saved + stats.lost + stats.reads.length + stats.readFailed);
  const breaches = [
    !saved && "nothing was saved",
    errorRate > BAR.errorRate && `first tries failed: ${(errorRate * 100).toFixed(1)}%`,
    stats.lost && `${stats.lost} saves lost`,
    writes.p95 > BAR.writeP95 && `save p95 ${writes.p95} ms`,
    read.p95 > BAR.readP95 && `read p95 ${read.p95} ms`,
    stats.subscribeFailed && `${stats.subscribeFailed} could not join`,
    !(delivery >= BAR.delivery) && `delivered ${(delivery * 100).toFixed(1)}%`,
    stale && `${stale} watchers' copies differ from a fresh read`,
    LOCAL && scoreMessages !== saved && `${scoreMessages} score messages for ${saved} saves`,
  ].filter(Boolean);
  console.log(JSON.stringify({
    scenario: { scorers: SCORERS, watchers: WATCHERS, boards: BOARDS, games: GAMES, durationS: DURATION_S, holeEveryS: HOLE_EVERY_S },
    saves: { ...writes, perSecond: +(saved / DURATION_S).toFixed(2), firstTryFailed: stats.firstTryFailed, lost: stats.lost, status: stats.status },
    reads: { ...read, failed: stats.readFailed },
    live: { delivered: +delivery.toFixed(4), msFromTapToWatcher: summarize(stats.delay), staleCopies: stale, topics, couldNotJoin: stats.subscribeFailed },
    jobs, postgresConnectionsPeak: stats.connections, verdict: breaches.length ? "FAIL" : "PASS", breaches,
  }, null, 1));
  process.exit(breaches.length ? 1 : 0);
}

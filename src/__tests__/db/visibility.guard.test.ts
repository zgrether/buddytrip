import { describe, expect } from "vitest";
import { breakFunction, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, newGame, SCORE, seat, world, writeStandings, type World } from "./world";

/** Section 16, rows 10, 32, 33 and 34: what an outsider reads, and what a read costs. */

/** Read by every login, on purpose. */
const SHARED = ["api_usage_daily", "courses"];
/** Read by no login. */
const CLOSED = ["events", "push_send_log"];

/** A row in every table, all of them readable by ann. */
async function fillEveryTable(db: GuardDb, w: World) {
  const token = "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link')";
  await db.as(w.ann, token, [w.crew]);
  await db.sql("INSERT INTO app_admins VALUES ($1)", [w.ann.id]);
  await db.sql("INSERT INTO account_settings (account_id) VALUES ($1) ON CONFLICT DO NOTHING", [w.ann.id]);
  await db.as(w.ann, "SELECT register_push('https://push.test/ann', 'k', 'a')");
  await db.service("SELECT record_api_call('golf', 5)");
  await db.sql("INSERT INTO courses (name, par, handicap_index, source) VALUES ('C', '[]', '[]', 'manual')");
  await db.sql("INSERT INTO push_send_log (trigger, type_key) VALUES ('t', 't')");
  const name = id();
  await db.as(w.bob, "INSERT INTO competition_names (id, competition_id, name) VALUES ($1, $2, 'Kid')", [name, w.comp]);

  const g = w.compGame;
  await db.sql("INSERT INTO cleared_cells (game_id, cleared_at) VALUES ($1, now())", [g]);
  const s = w.seat[g];
  const [group, match, slate, ent] = [id(), id(), id(), id()];
  await goLive(db, g);
  await db.sql("INSERT INTO play_groups (id, game_id) VALUES ($1, $2)", [group, g]);
  await db.sql("INSERT INTO game_matches (id, game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3, $4)", [match, g, s.bob, s.cat]);
  await db.as(w.bob, SCORE, [g, s.cat, "1", 4]);
  await db.sql("INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, 1, 'halved')", [g, match]);
  await db.sql("INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result) VALUES ($1, $2, 1, 'tied')", [g, group]);
  await db.sql("INSERT INTO pickem_games (game_id, picks_opened_at, picks_locked_at) VALUES ($1, now(), now())", [g]);
  await db.sql("INSERT INTO pickem_slate_games (id, game_id, display_order, away_team, home_team) VALUES ($1, $2, 0, 'A', 'B')", [slate, g]);
  await db.sql("INSERT INTO pickem_picks (game_id, slate_game_id, player_id, pick) VALUES ($1, $2, $3, 'home')", [g, slate, s.cat]);
  await db.sql("INSERT INTO bracket_entrants (id, game_id, seed) VALUES ($1, $2, 1)", [ent, g]);
  await db.sql("INSERT INTO bracket_entrant_members (entrant_id, player_id, game_id) VALUES ($1, $2, $3)", [ent, s.cat, g]);
  await db.sql("INSERT INTO bracket_matches (game_id, round, slot, entrant_a_id) VALUES ($1, 1, 1, $2)", [g, ent]);
  await db.as(w.bob, "INSERT INTO game_results (game_id, player_id, value_kind) VALUES ($1, $2, 'rank')", [g, s.cat]);
  await db.as(w.bob, "UPDATE games SET status = 'complete' WHERE id = $1", [g]);
  await db.sql("INSERT INTO game_recredits (batch_id, game_id, competition_id, person_id, before, after) VALUES (gen_random_uuid(), $1, $2, $3, '{}', '{}')", [g, w.comp, w.p.cat]);
  await writeStandings(db, w.stage, [{ team_id: w.red, position: 1 }]);
}

/**
 * Twenty thousand games: a crew of 5,000, a crew of 400, and the rest spread over 500 crews of about 30. The
 * spread matters: with the rest in one crew, the planner takes the average crew to be a third of the table and
 * scans it, which says something about the fixture and nothing about the app.
 */
async function volume(db: GuardDb) {
  const w = await world(db);
  const small = await db.oneAs<string>(w.ann, "SELECT create_crew('Small')");
  await db.sql("INSERT INTO crews (name) SELECT 'Other ' || n FROM generate_series(1, 500) n");
  // A vacuumed table answers from its index alone, and the counter below doesn't count that.
  await db.sql("ALTER TABLE games SET (autovacuum_enabled = false)");
  await db.sql("ALTER TABLE games DISABLE TRIGGER USER");
  const fill = "INSERT INTO games (crew_id, game_type_id, name) SELECT $1, 'gtt_stroke_play', 'G' || n FROM generate_series(1, $2::int) n";
  await db.sql(fill, [w.crew, 5000]);
  await db.sql(fill, [small, 400]);
  await db.sql("INSERT INTO games (crew_id, game_type_id, name) SELECT c.id, 'gtt_stroke_play', 'G' || n FROM crews c, generate_series(1, 30) n WHERE c.name LIKE 'Other %'");
  await db.sql("ALTER TABLE games ENABLE TRIGGER USER");
  await db.sql("ANALYZE");
  const played = async (crew: string) => {
    const g = await newGame(db, w.ann, { crew_id: crew });
    const s = await seat(db, g, { person_id: await db.one("SELECT id FROM people WHERE crew_id = $1 AND account_id = $2", [crew, w.ann.id]) });
    await goLive(db, g);
    await db.as(w.ann, "INSERT INTO score_entries (game_id, player_id, unit_label, value) SELECT $1, $2, n::text, 4 FROM generate_series(1, 288) n", [g, s]);
    return g;
  };
  return { ...w, bigGame: await played(w.crew), smallGame: await played(small) };
}
/**
 * What a statement really read from `games`, nested functions included, by the database's own count: the
 * difference it makes to the counters, both read in its own transaction (they are flushed between transactions).
 */
async function gamesRead(db: GuardDb, by: Login, text: string) {
  const counter = (sum: string) => `COALESCE((SELECT ${sum} FROM pg_stat_xact_user_tables WHERE relid = 'games'::regclass), 0)`;
  const scans = counter("seq_scan");
  const rows = counter("seq_tup_read + COALESCE(idx_tup_fetch, 0)");
  const { rows: read } = await db.as(by, [
    `SELECT set_config('guard.scans', ${scans}::text, true), set_config('guard.rows', ${rows}::text, true)`,
    text,
    `SELECT (${scans} - current_setting('guard.scans')::bigint)::int AS scans, (${rows} - current_setting('guard.rows')::bigint)::int AS rows`,
  ]);
  return read[0] as { scans: number; rows: number };
}

describe("what a login reads", () => {
  rule(
    "10: an outsider reads nothing of the crew",
    async (db) => {
      const w = await world(db);
      await fillEveryTable(db, w);
      const tables = (await db.sql<{ t: string }>("SELECT relname AS t FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm') ORDER BY 1")).map((r) => r.t);
      for (const t of tables) {
        // The columns a login may name: one it may not is no login's to read (row 166).
        const cols = await db.sql<{ c: string }>("SELECT attname AS c FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND has_column_privilege('authenticated', attrelid, attnum, 'SELECT')", [t]);
        const read = async (l: Login) => (await db.rowsAs<{ row: string }>(l, `SELECT to_jsonb(x)::text AS row FROM (SELECT ${cols.map((r) => r.c).join(", ") || "*"} FROM ${t}) x`)).map((r) => r.row);
        if (CLOSED.includes(t)) {
          await expect(read(w.ann), `${t}: no login reads it`).rejects.toMatchObject({ code: "42501" });
          continue;
        }
        const crews = await read(w.ann);
        expect(crews.length, `${t}: the crew's admin has a row to read`).toBeGreaterThan(0);
        if (SHARED.includes(t)) continue;
        const outsiders = new Set(await read(w.eve));
        expect(crews.filter((r) => outsiders.has(r)), `${t}: the outsider reads none of them`).toEqual([]);
      }
    },
    [
      { name: "one table is open", mutate: run("ALTER POLICY bracket_matches_select ON bracket_matches USING (true)"), fails: "bracket_matches: the outsider reads none" },
      { name: "a new table nobody put a row in", mutate: run("CREATE TABLE zebra (id int)", "GRANT SELECT ON zebra TO authenticated"), fails: "zebra: the crew's admin has a row to read" },
    ],
  );

  rule(
    "33: the two forms of the rule agree",
    async (db) => {
      const w = await world(db);
      // A second competition, unopened, with cat in it and holding no job.
      const hidden = await db.oneAs<string>(w.bob, "SELECT create_competition($1, 'Hidden', 'cup', 'head_to_head')", [w.crew]);
      await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1, $2, $3)", [hidden, w.p.cat, w.crew]);
      await newGame(db, w.bob, { crew_id: w.crew, competition_id: hidden, stage_id: await db.one("SELECT id FROM competition_stages WHERE competition_id = $1", [hidden]) });
      const games = (await db.sql("SELECT id FROM games ORDER BY name, id")).map((r) => r.id);
      const seen: Record<string, number> = {};
      for (const l of [w.ann, w.bob, w.cat, w.dan, w.fay, w.gus, w.eve]) {
        const rows = await db.rowsAs<{ id: string; point: boolean; in_set: boolean }>(
          l,
          "SELECT g AS id, private.can_see_game(g) AS point, g IN (SELECT private.visible_game_ids()) AS in_set FROM unnest($1::uuid[]) g",
          [games],
        );
        expect(rows.filter((r) => r.point !== r.in_set), `${l.name}: the point check and the set agree`).toEqual([]);
        seen[l.name] = rows.filter((r) => r.point).length;
      }
      // Six games: a trip's two, a competition's one, a hidden one, a crew's one, cat's own.
      expect(seen, "and each sees what they should").toEqual({ Ann: 4, Bob: 5, Cat: 5, Dan: 1, Fay: 1, Gus: 1, Eve: 0 });
    },
    [
      { name: "point: drafts count", mutate: breakFunction("private.can_see_game_row(uuid,uuid,uuid,uuid)", " AND tp.invited_at IS NOT NULL", ""), fails: "Gus: the point check" },
      { name: "point: every competition is open", mutate: breakFunction("private.can_open_competition(uuid)", "c.opened_at IS NOT NULL", "true"), fails: "Cat: the point check" },
      { name: "point: trips aren't asked about", mutate: breakFunction("private.can_see_game_row(uuid,uuid,uuid,uuid)", "IF p_trip_id IS NOT NULL THEN", "IF false THEN"), fails: "Dan: the point check" },
      { name: "set: trip games are the crew's", mutate: breakFunction("private.visible_game_ids()", "WHERE g.trip_id IS NULL AND g.competition_id IS NULL", "WHERE g.competition_id IS NULL"), fails: "the point check" },
      { name: "set: drafts count", mutate: breakFunction("private.my_trip_ids()", " AND tp.invited_at IS NOT NULL", ""), fails: "Gus: the point check" },
      { name: "set: every competition is open", mutate: breakFunction("private.my_open_competition_ids()", "c.opened_at IS NOT NULL", "true"), fails: "Cat: the point check" },
    ],
  );
});

describe("what a read costs, at 20,000 games", () => {
  rule(
    "32: a read never scans games",
    async (db) => {
      const w = await volume(db);
      const visible = await gamesRead(db, w.gus, "SELECT count(*) FROM private.visible_game_ids()");
      expect(visible.scans, "the set of games I can see").toBe(0);
      expect(visible.rows, "(it read my crew's games)").toBeGreaterThan(4999);
      const scores = await gamesRead(db, w.gus, `SELECT count(*) FROM score_entries WHERE game_id = '${w.bigGame}'`);
      expect(scores.scans, "one game's scores").toBe(0);
      expect(scores.rows, "and works the set out once, not per row").toBeLessThan(6000);
    },
    [
      {
        name: "an arm is IN (SELECT …)",
        mutate: breakFunction("private.visible_game_ids()", "g.crew_id = ANY (ARRAY(SELECT private.my_crew_ids()))", "g.crew_id IN (SELECT private.my_crew_ids())"),
        fails: "the set of games I can see",
      },
    ],
  );

  rule(
    "34: a write asks about one game",
    async (db) => {
      const w = await volume(db);
      const put = (g: string) => gamesRead(db, w.ann, `UPDATE score_entries SET value = 5 WHERE game_id = '${g}' AND unit_label::int <= 144`);
      const [small, big] = [await put(w.smallGame), await put(w.bigGame)];
      expect([small.scans, big.scans], "nothing it sets off scans games").toEqual([0, 0]);
      const add = await gamesRead(db, w.ann, `INSERT INTO score_entries (game_id, player_id, unit_label, value) SELECT '${w.bigGame}', id, 'x' || n, 4 FROM game_players, generate_series(1, 288) n WHERE game_id = '${w.bigGame}'`);
      expect(add.scans, "nor on the way in").toBe(0);
      // The SELECT policy lists what ann can see, 5,400 games, twice for either write: for the rows as they were and
      // as they will be. The write policy runs for each of the 144 rows, and must not.
      expect(Math.max(small.rows, big.rows), "144 rows don't each list the crew's games").toBeLessThan(2 * 5400 + 144 * 20);
      expect(Math.abs(big.rows - small.rows), "and a big crew costs what a small one does").toBeLessThan(100);
    },
    [
      {
        name: "the write check lists them",
        mutate: breakFunction("private.score_access(uuid)", "IF NOT private.can_see_game_row(g.crew_id, g.trip_id, g.competition_id, g.owner_account_id) THEN", "IF NOT g.id IN (SELECT private.visible_game_ids()) THEN"),
        fails: "don't each list the crew's games",
      },
      {
        name: "a trigger joins the changed rows to games",
        mutate: breakFunction(
          "private.queue_standings()",
          "FROM public.games g\n            WHERE g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c)) AND",
          "FROM changed c JOIN public.games g ON g.id = c.game_id\n            WHERE",
        ),
        fails: "nothing it sets off scans games",
      },
    ],
  );
});

import { Client } from "pg";
import { describe, expect } from "vitest";
import { breakFunction, rule, run, type GuardDb } from "./guardDb";
import { databaseUrl } from "./guardTemplate";
import { goLive, id, newGame, SCORE, world } from "./world";

/** Section 16, rows 86 to 88: what queues a compute, and what the worker may do with one (P1-18, P1-21). */

const COMPUTE = "events WHERE kind = 'standings_compute'";
interface Claim {
  id: number;
  attempts: number;
  status: string;
}
const claim = async (db: GuardDb) => (await db.service("SELECT id, attempts, status FROM claim_events(50)")).rows as unknown as Claim[];
const write = async (db: GuardDb, e: Claim, team: string, points: number) =>
  (await db.service("SELECT write_standings($1, $2, $3) AS ok", [e.id, e.attempts, JSON.stringify([{ team_id: team, points }])])).rows[0].ok;
const finishEvent = async (db: GuardDb, e: Claim, error: string | null = null) =>
  (await db.service("SELECT finish_event($1, $2, $3) AS status", [e.id, e.attempts, error])).rows[0].status;

describe("what queues a compute", () => {
  rule(
    "86: everything the standings are worked out from",
    async (db) => {
      const w = await world(db);
      const g = w.compGame;
      const [bob, cat] = [w.seat[g].bob, w.seat[g].cat];
      const group = await db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [g]);
      await db.sql("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3)", [g, bob, cat]);
      const slate = await db.one<string>("INSERT INTO pickem_slate_games (game_id, display_order, away_team, home_team) VALUES ($1, 0, 'A', 'B') RETURNING id", [g]);
      const queues = async (text: string, params: unknown[] = []) => {
        await db.sql("DELETE FROM events");
        await db.sql(text, params);
        return (await db.sql(`SELECT payload ->> 'stageId' AS stage FROM ${COMPUTE}`)).map((r) => r.stage);
      };
      const inGame: [string, string, unknown[]][] = [
        ["a match result by hand", "UPDATE game_matches SET result = 'a_win' WHERE game_id = $1", [g]],
        ["a match's points", "UPDATE game_matches SET point_value = 2 WHERE game_id = $1", [g]],
        ["a player's handicap", "UPDATE game_players SET handicap_strokes = 4 WHERE id = $1", [cat]],
        ["a player's team in the game", "UPDATE game_players SET team_id = $2 WHERE id = $1", [cat, w.red]],
        ["a group's handicap", "UPDATE play_groups SET handicap_strokes = 2 WHERE id = $1", [group]],
        ["the game's modifiers", `UPDATE games SET modifiers = '{"a": 1}' WHERE id = $1`, [g]],
        ["the game's config", `UPDATE games SET config = '{"a": 1}' WHERE id = $1`, [g]],
        ["the game's points", "UPDATE games SET points_total = 5 WHERE id = $1", [g]],
        ["the game's status", "UPDATE games SET status = 'active', scoring_enabled = true WHERE id = $1", [g]],
        ["a pick", "INSERT INTO pickem_picks (game_id, slate_game_id, player_id, pick) VALUES ($1, $2, $3, 'home')", [g, slate, cat]],
        ["a team trade", "UPDATE team_members SET team_id = $2 WHERE person_id = $1", [w.p.cat, w.blue]],
        ["someone off a team", "DELETE FROM team_members WHERE person_id = $1", [w.p.cat]],
        ["a new team", "INSERT INTO teams (competition_id, name, short_name, color) VALUES ($1, 'Greens', 'GRN', 'green')", [w.comp]],
        ["the tiebreak order", "UPDATE competitions SET tiebreak_order = ARRAY['x'] WHERE id = $1", [w.comp]],
        ["the stage's config", `UPDATE competition_stages SET config = '{"a": 1}' WHERE id = $1`, [w.stage]],
      ];
      for (const [what, text, params] of inGame) expect(await queues(text, params), `${what} queues one`).toEqual([w.stage]);

      // What doesn't count: the board's order, a game in no competition, and the standings themselves.
      expect(await queues("UPDATE games SET display_order = 3 WHERE id = $1", [g]), "the order on the board doesn't").toEqual([]);
      expect(await queues("UPDATE games SET config = '{\"a\": 1}' WHERE id = $1", [w.crewGame]), "nor a game in no competition").toEqual([]);
      expect(await queues("UPDATE competition_stages SET standings_computed_at = now() WHERE id = $1", [w.stage]), "nor writing them").toEqual([]);

      const other = await db.one<string>("INSERT INTO competition_stages (competition_id, kind, position) VALUES ($1, 'standings', 2) RETURNING id", [w.comp]);
      const unplayed = await newGame(db, w.bob, { crew_id: w.crew, competition_id: w.comp, stage_id: w.stage });
      expect((await queues("UPDATE games SET stage_id = $2 WHERE id = $1", [unplayed, other])).sort(), "a game that moves stage counts in both").toEqual([w.stage, other].sort());
      expect((await queues("DELETE FROM team_members WHERE competition_id = $1", [w.comp])).sort(), "a team counts in every stage").toEqual([w.stage, other].sort());
    },
    [
      { name: "a result by hand isn't noticed", mutate: run("DROP TRIGGER standings_upd ON game_matches"), fails: "a match result by hand" },
      { name: "a game's setup isn't noticed", mutate: run("DROP TRIGGER standings_upd ON games"), fails: "a player's handicap" },
      { name: "a pick isn't noticed", mutate: run("DROP TRIGGER standings_ins ON pickem_picks"), fails: "a pick" },
      { name: "a trade isn't noticed", mutate: run("DROP TRIGGER standings_upd ON team_members"), fails: "a team trade" },
      { name: "a rule isn't noticed", mutate: run("DROP TRIGGER standings ON competitions"), fails: "the tiebreak order" },
      { name: "only the first stage", mutate: breakFunction("private.queue_standings_for_competition()", "ORDER BY x.id", "ORDER BY x.position LIMIT 1"), fails: "a team counts in every stage" },
    ],
  );
});

describe("the worker's claim", () => {
  rule(
    "87: no change is lost, and no older compute overwrites a newer one",
    async (db) => {
      const w = await world(db);
      const g = w.compGame;
      await goLive(db, g);
      await db.sql("DELETE FROM events");
      const points = () => db.one("SELECT points FROM competition_standings WHERE stage_id = $1", [w.stage]);

      // A score that is still being saved holds the waiting compute; a second scorer doesn't wait for the first.
      await db.as(w.cat, SCORE, [g, w.seat[g].cat, "1", 4]);
      const saving = new Client({ connectionString: databaseUrl(db.name) });
      await saving.connect();
      try {
        await saving.query("BEGIN");
        await saving.query(SCORE, [g, w.seat[g].cat, "2", 4]);
        await db.sql("SET lock_timeout = '2s'");
        await db.as(w.bob, SCORE, [g, w.seat[g].bob, "1", 5]);
        await db.sql("RESET lock_timeout");
        expect(await claim(db), "not claimed while a score is being saved").toEqual([]);
        await saving.query("COMMIT");
      } finally {
        await saving.end();
      }
      const [first] = await claim(db);
      expect(first?.status, "claimed once it is saved").toBe("claimed");

      // A score after the claim queues its own compute, which waits for the first one to end.
      await db.as(w.bob, SCORE, [g, w.seat[g].bob, "2", 5]);
      expect(await db.one(`SELECT count(*) FROM ${COMPUTE} AND status = 'queued'`), "a later score queues another").toBe(1);
      expect(await claim(db), "which waits its turn").toEqual([]);
      expect(await write(db, first, w.red, 1), "the first writes").toBe(true);
      expect(await finishEvent(db, first)).toBe("done");
      const [second] = await claim(db);
      expect(second?.id, "then the later one goes").toBeGreaterThan(first.id);
      expect(await write(db, second, w.red, 2)).toBe(true);
      expect(await write(db, first, w.red, 1), "the first can't write again").toBe(false);
      expect(await points(), "the newer standings stay").toBe(2);

      // A worker that went quiet: its claim is taken over, and it can neither write nor finish.
      await db.sql("UPDATE events SET claimed_at = now() - interval '6 minutes' WHERE id = $1", [second.id]);
      const [again] = await claim(db);
      expect([again?.id, again?.attempts], "a quiet claim is taken over").toEqual([second.id, second.attempts + 1]);
      expect(await write(db, second, w.red, 9), "the quiet worker can't write").toBe(false);
      expect(await finishEvent(db, second), "or finish").toBeNull();
      expect(await points()).toBe(2);
    },
    [
      { name: "a change doesn't hold the event", mutate: breakFunction("private.enqueue(text,jsonb,text,timestamptz)", " FOR KEY SHARE", ""), fails: "not claimed while a score is being saved" },
      { name: "two at once", mutate: breakFunction("public.claim_events(integer)", "AND NOT EXISTS", "AND true OR NOT EXISTS"), fails: "which waits its turn" },
      { name: "a write doesn't need its claim", mutate: breakFunction("public.write_standings(bigint,integer,jsonb)", "AND e.status = 'claimed' AND e.attempts = p_attempt", ""), fails: "the first can't write again" },
      { name: "any attempt may write", mutate: breakFunction("public.write_standings(bigint,integer,jsonb)", " AND e.attempts = p_attempt", ""), fails: "the quiet worker can't write" },
      { name: "any attempt may finish", mutate: breakFunction("public.finish_event(bigint,integer,text)", " AND e.attempts = p_attempt", ""), fails: "or finish" },
    ],
  );

  rule(
    "88: a failed event goes again, up to five times, unless a newer one stands for it",
    async (db) => {
      const queue = (key: string) => db.sql("SELECT private.enqueue('standings_compute', '{}', $1)", [key]);
      const row = async (e: Claim) => (await db.sql("SELECT status, last_error, round(extract(epoch FROM run_after - now())) AS wait FROM events WHERE id = $1", [e.id]))[0];
      const key = id();
      await queue(key);
      let e!: Claim;
      for (const wait of [30, 60, 120, 240]) {
        [e] = await claim(db);
        expect(await finishEvent(db, e, "boom"), "a failed one goes back").toBe("queued");
        const now = await row(e);
        expect(now.last_error).toBe("boom");
        expect(Math.abs(Number(now.wait) - wait), `after ${wait} seconds (got ${now.wait})`).toBeLessThanOrEqual(5);
        expect(await claim(db), "and not before").toEqual([]);
        await db.sql("UPDATE events SET run_after = now() - interval '1 second' WHERE id = $1", [e.id]);
      }
      [e] = await claim(db);
      expect([e.attempts, await finishEvent(db, e, "boom")], "the fifth failure is the last").toEqual([5, "dead"]);
      expect(await claim(db)).toEqual([]);

      const both = id();
      await queue(both);
      [e] = await claim(db);
      await queue(both);
      expect(await finishEvent(db, e, "boom"), "a newer one does its work").toBe("done");
      expect((await claim(db)).map((c) => c.id > e.id), "and is next").toEqual([true]);
    },
    [
      { name: "goes again at once", mutate: breakFunction("public.finish_event(bigint,integer,text)", "interval '30 seconds'", "interval '0 seconds'"), fails: "after 30 seconds" },
      { name: "never given up", mutate: breakFunction("public.finish_event(bigint,integer,text)", "WHEN p_attempt >= 5 THEN 'dead'", ""), fails: "the fifth failure is the last" },
      { name: "a newer one is a crash", mutate: breakFunction("public.finish_event(bigint,integer,text)", "WHEN unique_violation", "WHEN division_by_zero"), fails: "duplicate key" },
    ],
  );
});

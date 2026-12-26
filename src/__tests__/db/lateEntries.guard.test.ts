import { describe, expect } from "vitest";
import { breakFunction, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, newGame, seat, world } from "./world";

/**
 * Section 16, rows 103 to 107: an older entry never replaces a newer one, however late it arrives (migration 010).
 * A first try that fails and one that is slow look the same from here: the older entry arrives last.
 */

/** Seconds from the start of the test's round, which began ten minutes ago. A server's clock and a phone's agree. */
const start = Date.now() - 600_000;
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString();

/** One cell of each of the three tables, saved and cleared the way the app does. */
interface Cell {
  what: string;
  table: string;
  game: string;
  /** Two values the cell can hold. */
  values: [string, string];
  save: (value: string, when: string) => string;
  clear: (when: string) => string;
}
const stored = (db: GuardDb, c: Cell) => db.sql(`SELECT ${c.table === "score_entries" ? "value::text" : "result"} AS v FROM ${c.table} WHERE game_id = $1`, [c.game]).then((rows) => rows.map((r) => r.v).join() || "empty");
const send = (db: GuardDb, by: Login, text: string) => refusal(db.as(by, text));
const reset = (g: string, when: string) => `SELECT reset_game('${g}', '${when}')`;
const facts = (db: GuardDb, g: string) =>
  db.sql("SELECT status, started_at IS NOT NULL AS started, (SELECT count(*) FROM events WHERE kind = 'standings_compute') AS jobs, (SELECT count(*) FROM realtime.messages) AS messages FROM games WHERE id = $1", [g]).then((r) => r[0]);

/** Games in the crew's competition, so that a save would queue standings. Bob runs them. */
async function cells(db: GuardDb) {
  const w = await world(db);
  const inCup = { crew_id: w.crew, competition_id: w.comp, stage_id: w.stage };
  const stroke = w.compGame;
  const cat = w.seat[stroke].cat;
  const match = await newGame(db, w.bob, { ...inCup, game_type_id: "gtt_match_play", entry_mode: "outcome" });
  const sides = [await seat(db, match, { person_id: w.p.cat }), await seat(db, match, { person_id: w.p.bob })];
  const m = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [match, ...sides]);
  const skins = await newGame(db, w.bob, { ...inCup, game_type_id: "gtt_skins" });
  const group = await db.one<string>("INSERT INTO play_groups (id, game_id) VALUES ($1, $2) RETURNING id", [id(), skins]);
  const winner = await seat(db, skins, { person_id: w.p.cat, play_group_id: group });
  for (const g of [stroke, match, skins]) await goLive(db, g);
  const all: Cell[] = [
    {
      what: "a score", table: "score_entries", game: stroke, values: ["4", "5"],
      save: (v, t) => `INSERT INTO score_entries (game_id, player_id, unit_label, value, entered_at) VALUES ('${stroke}', '${cat}', '7', ${v}, '${t}')
        ON CONFLICT (game_id, player_id, unit_label) DO UPDATE SET value = EXCLUDED.value, entered_at = EXCLUDED.entered_at`,
      clear: (t) => `SELECT clear_entry('${stroke}', '7', '${t}', p_player_id => '${cat}')`,
    },
    {
      what: "a hole winner", table: "match_hole_outcomes", game: match, values: ["side_a", "halved"],
      save: (v, t) => `INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result, entered_at) VALUES ('${match}', '${m}', 7, '${v}', '${t}')
        ON CONFLICT (match_id, hole_number) DO UPDATE SET result = EXCLUDED.result, entered_at = EXCLUDED.entered_at`,
      clear: (t) => `SELECT clear_entry('${match}', '7', '${t}', p_match_id => '${m}')`,
    },
    {
      what: "a skin", table: "skins_hole_outcomes", game: skins, values: ["won", "tied"],
      save: (v, t) => `INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result, winner_player_id, entered_at) VALUES ('${skins}', '${group}', 7, '${v}', ${v === "won" ? `'${winner}'` : "NULL"}, '${t}')
        ON CONFLICT (grouping_id, hole_number) DO UPDATE SET result = EXCLUDED.result, winner_player_id = EXCLUDED.winner_player_id, entered_at = EXCLUDED.entered_at`,
      clear: (t) => `SELECT clear_entry('${skins}', '7', '${t}', p_grouping_id => '${group}')`,
    },
  ];
  return { w, all, seats: { stroke: cat, sides, winner } };
}

describe("an older entry", () => {
  rule(
    "103: never replaces a newer one",
    async (db) => {
      const { w, all } = await cells(db);
      for (const c of all) {
        const [old, now] = c.values;
        expect(await send(db, w.bob, c.save(now, at(20))), `${c.what}: the correction`).toBe("accepted");
        await db.sql("DELETE FROM events"); // one that is queued already would hide another
        const before = await facts(db, c.game);
        expect(await send(db, w.bob, c.save(old, at(10))), `${c.what}: the older one is taken without an error`).toBe("accepted");
        expect(await stored(db, c), `${c.what}: the newer one stays`).toBe(now);
        expect(await send(db, w.bob, c.save(now, at(20))), `${c.what}: the same entry again`).toBe("accepted");
        expect(await send(db, w.bob, c.save(old, at(20))), `${c.what}: another at the same moment`).toBe("accepted");
        expect(await stored(db, c), `${c.what}: the stored one wins a tie`).toBe(now);
        expect(await facts(db, c.game), `${c.what}: no message, no job`).toEqual(before);
        expect(await send(db, w.bob, c.save(old, at(30)))).toBe("accepted");
        expect(await stored(db, c), `${c.what}: a newer one is saved`).toBe(old);
      }
      // Two requests at the same moment, the older one held until the newer one has landed, and the other way round.
      const [c] = all;
      expect(await db.together([w.bob, c.save("5", at(50))], [w.cat, c.save("4", at(40))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "at once, the newer first").toBe("5");
      expect(await db.together([w.bob, c.save("6", at(60))], [w.cat, c.save("7", at(70))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "at once, the older first").toBe("7");
      // Code that sends no time: its save counts as made now.
      await db.as(w.bob, `UPDATE score_entries SET value = 8 WHERE game_id = '${c.game}'`);
      expect(await stored(db, c)).toBe("8");
      expect(await send(db, w.bob, c.save("4", at(80)))).toBe("accepted");
      expect(await stored(db, c), "a save with no time is the newest").toBe("8");
    },
    [
      { name: "the last to arrive wins", mutate: run("DROP TRIGGER entry_order_upd ON score_entries"), fails: "a score: the newer one stays" },
      { name: "for holes", mutate: run("DROP TRIGGER entry_order_upd ON match_hole_outcomes"), fails: "a hole winner: the newer one stays" },
      { name: "for skins", mutate: run("DROP TRIGGER entry_order_upd ON skins_hole_outcomes"), fails: "a skin: the newer one stays" },
      { name: "a tie goes to the last", mutate: breakFunction("private.entry_order()", "NEW.entered_at <= OLD.entered_at", "NEW.entered_at < OLD.entered_at"), fails: "wins a tie" },
      { name: "the old row is written again", mutate: breakFunction("private.entry_order()", "THEN NULL ELSE NEW END", "THEN OLD ELSE NEW END"), fails: "no message, no job" },
      { name: "a save with no time keeps the old one", mutate: noop("private.entry_stamp()"), fails: "a save with no time" },
    ],
  );

  rule(
    "104: never brings a cleared cell back, and a cleared cell is empty",
    async (db) => {
      const { w, all, seats } = await cells(db);
      for (const c of all) {
        const [old, now] = c.values;
        await db.as(w.bob, c.save(old, at(10)));
        expect((await facts(db, c.game)).started, `${c.what}: the game has started`).toBe(true);
        expect(await send(db, w.bob, c.clear(at(20)))).toBe("accepted");
        expect(await stored(db, c), `${c.what}: cleared`).toBe("empty");
        await db.sql("DELETE FROM events");
        const blank = await facts(db, c.game);
        expect(blank.started, `${c.what}: the game hasn't started any more`).toBe(false);
        expect(await send(db, w.bob, c.save(old, at(15))), `${c.what}: a late one is taken without an error`).toBe("accepted");
        expect(await stored(db, c), `${c.what}: and stays cleared`).toBe("empty");
        expect(await send(db, w.bob, c.clear(at(20))), `${c.what}: the same clear again`).toBe("accepted");
        expect(await facts(db, c.game), `${c.what}: neither sends or queues anything, or starts the game`).toEqual(blank);
        expect(await send(db, w.bob, c.save(now, at(30)))).toBe("accepted");
        expect(await stored(db, c), `${c.what}: a new one is saved`).toBe(now);
        expect(await send(db, w.bob, c.clear(at(25)))).toBe("accepted");
        expect(await stored(db, c), `${c.what}: an older clear leaves it`).toBe(now);
        expect(await send(db, w.bob, c.clear(at(40)))).toBe("accepted");
      }
      const key = (g: string) => db.oneAs<string>(w.bob, "SELECT game_scores_key($1)", [g]);
      const fresh = await newGame(db, w.bob, { crew_id: w.crew });
      expect(await key(all[0].game), "its scores are nobody's scores").toBe(await key(fresh));
      expect(await send(db, w.bob, `DELETE FROM game_matches WHERE game_id = '${all[1].game}'`), "the match can go").toBe("accepted");
      for (const p of [seats.stroke, ...seats.sides, seats.winner]) expect(await send(db, w.bob, `DELETE FROM game_players WHERE id = '${p}'`), "the player can go").toBe("accepted");
      expect(await db.one("SELECT count(*) FROM cleared_cells"), "with what was cleared: only the group's is left").toBe(1);
    },
    [
      { name: "clears aren't remembered", mutate: breakFunction("private.entry_order()", "c.game_id = NEW.game_id", "false"), fails: "a score: and stays cleared" },
      { name: "for holes", mutate: breakFunction("private.entry_order()", "c.match_id = v_match", "false"), fails: "a hole winner: and stays cleared" },
      { name: "for skins", mutate: breakFunction("private.entry_order()", "c.grouping_id = v_grouping", "false"), fails: "a skin: and stays cleared" },
      { name: "a clear takes whatever is there", mutate: breakFunction("public.clear_entry(uuid,text,timestamptz,uuid,uuid,uuid,uuid)", "AND s.entered_at <= p_entered_at", ""), fails: "a score: an older clear leaves it" },
      { name: "a clear counts as played", mutate: breakFunction("private.game_is_blank(uuid)", "SELECT NOT EXISTS", "SELECT NOT EXISTS (SELECT 1 FROM public.cleared_cells z WHERE z.game_id = p_game_id) AND NOT EXISTS", 1), fails: "hasn't started any more" },
      { name: "and holds the player", mutate: breakFunction("private.seat_played(uuid)", "EXISTS (SELECT 1 FROM public.score_entries s", "EXISTS (SELECT 1 FROM public.cleared_cells z WHERE z.player_id = gp.id) OR EXISTS (SELECT 1 FROM public.score_entries s"), fails: "the player can go" },
    ],
  );

  rule(
    "105: a clear or a reset at the same moment",
    async (db) => {
      const { w, all: [c] } = await cells(db);
      // The cell is empty each time, so nothing but the lock makes the second wait.
      expect(await db.together([w.bob, c.clear(at(20))], [w.cat, c.save("4", at(10))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "a clear, and an older score behind it").toBe("empty");
      expect(await db.together([w.cat, c.save("4", at(30))], [w.bob, c.clear(at(40))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "a score, and the clear behind it").toBe("empty");
      expect(await db.together([w.bob, reset(c.game, at(60))], [w.cat, c.save("4", at(50))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "a reset, and an older score behind it").toBe("empty");
      expect(await db.together([w.cat, c.save("4", at(70))], [w.bob, reset(c.game, at(80))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "a score, and the reset behind it").toBe("empty");
      expect(await db.together([w.bob, reset(c.game, at(90))], [w.cat, c.save("5", at(100))])).toEqual(["accepted", "accepted"]);
      expect(await stored(db, c), "a reset, and a newer score behind it").toBe("5");
    },
    [
      { name: "no lock on the cell", mutate: breakFunction("private.hold_cell(uuid,uuid,text)", "PERFORM pg_advisory_xact_lock(1010, hashtext(p_of || ':' || p_unit) & 255);", ""), fails: "a clear, and an older score behind it" },
      { name: "no hold on the game", mutate: breakFunction("private.hold_cell(uuid,uuid,text)", "PERFORM 1 FROM public.games g WHERE g.id = p_game_id FOR KEY SHARE;", ""), fails: "a reset, and an older score behind it" },
    ],
  );

  rule(
    "106: a reset removes what came before it, once (#1795)",
    async (db) => {
      const { w, all } = await cells(db);
      for (const c of all) {
        const [old, now] = c.values;
        await db.as(w.bob, c.save(old, at(10)));
        await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [c.game]);
        await db.sql("UPDATE games SET finished_at = $2 WHERE id = $1", [c.game, at(15)]);
        expect(await send(db, w.bob, reset(c.game, at(20)))).toBe("accepted");
        expect([await stored(db, c), (await facts(db, c.game)).status, (await facts(db, c.game)).started], `${c.what}: gone, and the game is open and unplayed`).toEqual(["empty", "active", false]);
        expect(await send(db, w.bob, c.save(old, at(15)))).toBe("accepted");
        expect(await stored(db, c), `${c.what}: one from before it is refused`).toBe("empty");
        expect(await send(db, w.bob, c.save(now, at(30)))).toBe("accepted");
        const played = await facts(db, c.game);
        expect(await send(db, w.bob, reset(c.game, at(20))), `${c.what}: the same reset again`).toBe("accepted");
        expect([await stored(db, c), await facts(db, c.game)], `${c.what}: it removes nothing new`).toEqual([now, played]);
        // A first try so slow that a score came in before it.
        expect(await send(db, w.bob, reset(c.game, at(25)))).toBe("accepted");
        expect([await stored(db, c), (await facts(db, c.game)).started], `${c.what}: a slow reset leaves what is newer`).toEqual([now, true]);
        await db.sql("INSERT INTO game_results (game_id, player_id, value_kind, position) SELECT game_id, id, 'rank', 1 FROM game_players WHERE game_id = $1 LIMIT 1", [c.game]);
        await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [c.game]);
        expect(await send(db, w.bob, reset(c.game, at(20))), `${c.what}: again, once it is finished`).toBe("accepted");
        expect([(await facts(db, c.game)).status, await db.one("SELECT count(*) FROM game_results WHERE game_id = $1", [c.game])], `${c.what}: the finished game keeps its result`).toEqual(["complete", 1]);
        expect(await send(db, w.bob, reset(c.game, at(35))), `${c.what}: a reset asked for before the finish`).toBe("55000 setup_changed");
      }
      expect(await send(db, w.cat, reset(all[0].game, at(40))), "a player resets nothing").toBe("42501");
    },
    [
      { name: "a reset takes everything", mutate: breakFunction("public.reset_game(uuid,timestamptz)", "AND entered_at <= v_at", "", 3), fails: "a slow reset leaves what is newer" },
      { name: "it isn't remembered", mutate: breakFunction("public.reset_game(uuid,timestamptz)", "INSERT INTO public.cleared_cells (game_id, cleared_at) VALUES (p_game_id, v_at);", ""), fails: "one from before it is refused" },
      { name: "it runs again", mutate: breakFunction("public.reset_game(uuid,timestamptz)", "c.cleared_at >= v_at) THEN RETURN", "false) THEN RETURN"), fails: "again, once it is finished" },
      { name: "it undoes a later finish", mutate: breakFunction("public.reset_game(uuid,timestamptz)", "g.finished_at > v_at", "false"), fails: "a reset asked for before the finish" },
    ],
  );

  rule(
    "107: a time ahead of ours is refused, and nobody else's cell is touched",
    async (db) => {
      const { w, all } = await cells(db);
      const ahead = (s: number) => new Date(Date.now() + s * 1000).toISOString();
      for (const c of all) {
        const [v] = c.values;
        for (const text of [c.save(v, ahead(300)), c.clear(ahead(300)), reset(c.game, ahead(300))]) expect(await send(db, w.bob, text), `${c.what}: five minutes ahead`).toBe("55000 clock_ahead");
        expect(await send(db, w.bob, c.save(v, ahead(20))), `${c.what}: a few seconds is a phone's clock`).toBe("accepted");
        expect(await send(db, w.bob, c.save(v, ahead(300))), `${c.what}: nor over one that is there`).toBe("55000 clock_ahead");

        await db.as(w.bob, c.clear(ahead(30)));
        for (const text of [c.clear(at(10)), c.save(v, at(10))]) expect(await send(db, w.eve, text), `${c.what}: an outsider learns only no`).toBe("42501");
        expect(await send(db, w.dan, c.clear(at(10))), `${c.what}: nor someone who isn't in it`).toBe("42501");
        expect(await db.rowsAs(w.eve, "SELECT * FROM cleared_cells"), "an outsider sees no clears").toEqual([]);
        expect((await db.rowsAs(w.cat, "SELECT * FROM cleared_cells")).length, "a player does").toBeGreaterThan(0);
      }
      const [c] = all;
      const other = c.clear(at(10)).replace(/p_player_id => '[^']*'/, `p_player_id => '${w.seat[c.game].bob}'`);
      expect(await send(db, w.cat, other), "a player clears only their own").toBe("42501");
      expect(await send(db, w.cat, `INSERT INTO cleared_cells (game_id, cleared_at) VALUES ('${c.game}', now())`), "and writes no clears by hand").toBe("42501");
    },
    [
      { name: "any time will do", mutate: breakFunction("private.check_entry_time(timestamptz)", "interval '1 minute'", "interval '1 day'"), fails: "five minutes ahead" },
      { name: "anyone clears", mutate: breakFunction("public.clear_entry(uuid,text,timestamptz,uuid,uuid,uuid,uuid)", "v_may IS NOT TRUE", "false"), fails: "an outsider learns only no" },
      { name: "a late save tells an outsider", mutate: breakFunction("private.entry_order()", "AND private.can_see_game(NEW.game_id)", ""), fails: "an outsider learns only no" },
      { name: "clears are everyone's", mutate: run("ALTER POLICY cleared_cells_select ON cleared_cells USING (true)"), fails: "an outsider sees no clears" },
    ],
  );
});

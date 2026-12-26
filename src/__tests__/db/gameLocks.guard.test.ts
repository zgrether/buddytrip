import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, newGame, SCORE, seat, world, type World } from "./world";

/** Section 16, rows 72 to 80: a game once it has scores (migration 003). */

const UPSERT = (game: string, player: string, unit: string, value: number) =>
  `INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ('${game}', '${player}', '${unit}', ${value})
   ON CONFLICT (game_id, player_id, unit_label) DO UPDATE SET value = EXCLUDED.value`;
const HOLE = "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, $3, 'side_a')";
const RESULT = "INSERT INTO game_results (game_id, player_id, value_kind, position) VALUES ($1, $2, 'rank', 1)";

const version = (db: GuardDb, g: string) => db.one<number>("SELECT setup_version FROM games WHERE id = $1", [g]);
const count = (db: GuardDb, table: string, g: string) => db.one<number>(`SELECT count(*) FROM ${table} WHERE game_id = $1`, [g]);
const save = (db: GuardDb, by: Login, g: string, v: number, setup: object) =>
  refusal(db.as(by, "SELECT save_game_setup($1, $2, $3)", [g, v, JSON.stringify(setup)]));
const scoresKey = (db: GuardDb, by: Login, g: string) => db.oneAs<string>(by, "SELECT game_scores_key($1)", [g]);
const finish = (db: GuardDb, by: Login, g: string, v: number, key: string, results: object[], matches: object[] = []) =>
  refusal(db.as(by, "SELECT finish_game($1, $2, $3, $4, $5)", [g, v, key, JSON.stringify(results), JSON.stringify(matches)]));

/** Cat's crew game, live: cat has a score, bob and dan have none. */
async function started(db: GuardDb, w: World) {
  const g = w.crewGame;
  await goLive(db, g);
  await db.as(w.cat, SCORE, [g, w.seat[g].cat, "1", 4]);
  return { g, s: w.seat[g] };
}

/** A live game of cat's between two groups or two players, with one hole of it played. */
async function match(db: GuardDb, w: World) {
  const g = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_match_play", entry_mode: "outcome" });
  const [a, b, c] = [await seat(db, g, { person_id: w.p.cat }), await seat(db, g, { person_id: w.p.dan }), await seat(db, g, { person_id: w.p.bob })];
  const m = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [g, a, b]);
  await goLive(db, g);
  return { g, a, b, c, m };
}

describe("once there are scores", () => {
  rule(
    "72: a player with a score stays",
    async (db) => {
      const w = await world(db);
      const { g, s } = await started(db, w);
      const drop = (p: string) => refusal(db.as(w.cat, "DELETE FROM game_players WHERE id = $1", [p]));
      expect(await drop(s.cat), "with a score of her own").toBe("55000 game_has_scores");
      expect(await count(db, "score_entries", g), "and the score is still there").toBe(1);
      expect(await drop(s.bob), "one with none can go").toBe("accepted");
      expect(await refusal(db.as(w.cat, "UPDATE game_players SET handicap_strokes = 9 WHERE id = $1", [s.cat])), "a handicap changes mid-game").toBe("accepted");

      const m = await match(db, w);
      await db.as(w.cat, HOLE, [m.g, m.m, 1]);
      expect(await drop(m.b), "in a match with a hole played").toBe("55000 game_has_scores");
      expect(await refusal(db.as(w.cat, "DELETE FROM game_matches WHERE id = $1", [m.m])), "nor does the match go").toBe("55000 game_has_scores");
      expect(await refusal(db.as(w.cat, "UPDATE game_matches SET side_b_player_id = $2 WHERE id = $1", [m.m, m.c])), "or change its sides").toBe("55000 game_has_scores");
      expect(await refusal(db.as(w.cat, "UPDATE game_matches SET point_value = 2 WHERE id = $1", [m.m])), "its points may").toBe("accepted");

      const k = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_skins" });
      const [one, two] = [id(), id()];
      await db.as(w.cat, "INSERT INTO play_groups (id, game_id) VALUES ($1, $3), ($2, $3)", [one, two, k]);
      const inOne = await seat(db, k, { person_id: w.p.cat, play_group_id: one });
      const alsoOne = await seat(db, k, { person_id: w.p.dan, play_group_id: one });
      const inTwo = await seat(db, k, { person_id: w.p.bob, play_group_id: two });
      await goLive(db, k);
      await db.as(w.cat, "INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result, winner_player_id) VALUES ($1, $2, 1, 'won', $3)", [k, one, inOne]);
      const move = (p: string, to: string) => refusal(db.as(w.cat, "UPDATE game_players SET play_group_id = $2 WHERE id = $1", [p, to]));
      expect(await drop(alsoOne), "in a group with skins played, won or not").toBe("55000 game_has_scores");
      expect([await move(alsoOne, two), await move(inTwo, one)], "nobody leaves or joins that group").toEqual(["55000 game_has_scores", "55000 game_has_scores"]);
      expect(await refusal(db.as(w.cat, "DELETE FROM play_groups WHERE id = $1", [one])), "nor does the group go").toBe("55000 game_has_scores");
      expect(await refusal(db.as(w.cat, "DELETE FROM play_groups WHERE id = $1", [two])), "an unplayed one can").toBe("accepted");
      expect(await refusal(db.as(w.cat, "SELECT delete_game($1)", [g])), "the whole game can still be deleted").toBe("accepted");
    },
    [
      { name: "no lock on seats", mutate: run("DROP TRIGGER seat_lock ON game_players"), fails: "with a score of her own" },
      { name: "no lock on matches", mutate: run("DROP TRIGGER match_lock ON game_matches"), fails: "nor does the match go" },
      { name: "no lock on groups", mutate: run("DROP TRIGGER group_lock ON play_groups"), fails: "nor does the group go" },
      { name: "holes don't count", mutate: breakFunction("private.seat_played(uuid)", "public.match_hole_outcomes o WHERE o.match_id = m.id", "public.match_hole_outcomes o WHERE false"), fails: "in a match with a hole played" },
      { name: "the group doesn't count", mutate: breakFunction("private.seat_played(uuid)", "OR private.group_played(gp.play_group_id)", ""), fails: "won or not" },
      { name: "groups are swapped freely", mutate: breakFunction("private.seat_lock()", "private.group_played(OLD.play_group_id) OR private.group_played(NEW.play_group_id)", "false"), fails: "nobody leaves or joins" },
    ],
  );

  rule(
    "73: how the game scores stays",
    async (db) => {
      const w = await world(db);
      const g = w.crewGame;
      const course = await db.one<string>("INSERT INTO courses (name, par, handicap_index, source) VALUES ('C', '[]', '[]', 'manual') RETURNING id");
      const set = (sql: string, by: Login = w.cat) => refusal(db.as(by, `UPDATE games SET ${sql} WHERE id = '${g}'`));
      const scoring = [`config = '{"scoringType":"stableford"}'`, `course_id = '${course}'`, "scorecard_schema = '{}'", "entry_mode = 'outcome'", "game_type_id = 'gtt_skins'"];
      await goLive(db, g);
      expect(await set(scoring[0]), "live, with no scores, it can change").toBe("accepted");
      await db.as(w.cat, SCORE, [g, w.seat[g].cat, "1", 4]);
      for (const c of [`config = '{}'`, ...scoring.slice(1)]) expect(await set(c), `with a score, not ${c.split(" ")[0]}`).toBe("55000 game_has_scores");
      expect(await set(`config = '{"scoringType":"stableford","note":1}', name = 'New', modifiers = '{"x":{}}'`), "the rest can").toBe("accepted");
      await db.as(w.cat, "DELETE FROM score_entries WHERE game_id = $1", [g]);
      expect(await set(`config = '{}'`), "and all of it again once the scores are gone").toBe("accepted");

      const m = await match(db, w);
      const glorious = (holes: number | null) =>
        refusal(db.as(w.cat, "UPDATE games SET modifiers = $2 WHERE id = $1", [m.g, JSON.stringify(holes ? { glorious_holes: { holes } } : {})]));
      await db.as(w.cat, HOLE, [m.g, m.m, 14]);
      expect(await glorious(4), "holes still to come may count double").toBe("accepted");
      expect(await glorious(5), "a hole already played may not").toBe("55000 glorious_played");
      await db.as(w.cat, HOLE, [m.g, m.m, 15]);
      expect(await glorious(null), "nor stop counting double").toBe("55000 glorious_played");
    },
    [
      { name: "no lock", mutate: noop("private.game_lock()"), fails: "with a score, not config" },
      { name: "only the scoring type", mutate: breakFunction("private.game_lock()", "NEW.course_id, ", "OLD.course_id, "), fails: "with a score, not course_id" },
      { name: "all of config is locked", mutate: breakFunction("private.game_lock()", "COALESCE(NEW.config ->> 'scoringType', 'traditional')", "NEW.config::text"), fails: "the rest can" },
      { name: "glorious is free", mutate: breakFunction("private.game_lock()", "v_now <> v_was", "false"), fails: "a hole already played may not" },
      { name: "only the new window counts", mutate: breakFunction("private.game_lock()", "GREATEST(v_was, v_now)", "v_now"), fails: "nor stop counting double" },
    ],
  );

  rule(
    "74: a finished game holds until it is reopened",
    async (db) => {
      const w = await world(db);
      const { g, s } = await started(db, w);
      await db.as(w.cat, RESULT, [g, s.cat]);
      const set = (sql: string) => refusal(db.as(w.cat, `UPDATE games SET ${sql} WHERE id = '${g}'`));
      expect(await set("status = 'complete'")).toBe("accepted");
      const tries: [string, string][] = [
        ["a handicap", `UPDATE game_players SET handicap_strokes = 3 WHERE id = '${s.cat}'`],
        ["a new player", `INSERT INTO game_players (game_id, person_id) VALUES ('${g}', '${w.p.gus}')`],
        ["a player with no score", `DELETE FROM game_players WHERE id = '${s.bob}'`],
        ["a group", `INSERT INTO play_groups (game_id) VALUES ('${g}')`],
        ["a match", `INSERT INTO game_matches (game_id) VALUES ('${g}')`],
        ["its settings", `UPDATE games SET config = '{"a":1}' WHERE id = '${g}'`],
        ["the stored result", `UPDATE game_results SET position = 2 WHERE game_id = '${g}'`],
        ["deleting the result", `DELETE FROM game_results WHERE game_id = '${g}'`],
      ];
      for (const [what, sql] of tries) expect(await refusal(db.as(w.cat, sql)), `finished: not ${what}`).toBe("55000 game_finished");
      expect(await set("name = 'Renamed', rules_for_today = 'Note'"), "its name and note may change").toBe("accepted");
      expect(await refusal(db.as(w.eve, `INSERT INTO game_players (game_id, name) VALUES ('${g}', 'X')`)), "an outsider learns only no").toBe("42501");
      expect(await set("corrections_open = true"), "it can be reopened").toBe("accepted");
      for (const [what, sql] of tries.slice(0, 3)) expect(await refusal(db.as(w.cat, sql)), `reopened: ${what}`).toBe("accepted");
      expect(await set("config = '{\"scoringType\":\"stableford\"}'"), "how it scores still doesn't").toBe("55000 game_has_scores");
    },
    [
      { name: "finished means nothing", mutate: breakFunction("private.game_is_final(uuid)", "g.status = 'complete'", "false"), fails: "finished: not a handicap" },
      { name: "settings stay open", mutate: breakFunction("private.game_lock()", "v_final AND (NEW.config", "false AND (NEW.config"), fails: "finished: not its settings" },
      { name: "results stay open", mutate: run("DROP TRIGGER result_lock ON game_results"), fails: "finished: not the stored result" },
      { name: "reopening opens nothing", mutate: breakFunction("private.game_is_final(uuid)", " AND NOT g.corrections_open", ""), fails: "reopened: a handicap" },
      { name: "it tells anyone", mutate: breakFunction("private.hold_game(uuid)", "NOT private.can_manage_game(p_game_id)", "false"), fails: "an outsider learns only no" },
    ],
  );
});

describe("all or nothing", () => {
  rule(
    "75: saving the setup",
    async (db) => {
      const w = await world(db);
      const { g, s } = await started(db, w);
      const row = (who: "bob" | "cat" | "dan", more: object = {}) => ({ id: s[who], personId: w.p[who], ...more });
      const seats = () => db.sql("SELECT p.name, gp.handicap_strokes AS strokes FROM game_players gp JOIN people p ON p.id = gp.person_id WHERE game_id = $1 ORDER BY 1", [g]);
      const v1 = await version(db, g);
      await db.as(w.cat, UPSERT(g, s.cat, "2", 5));
      expect(await version(db, g), "a score doesn't move the version").toBe(v1);
      expect(await save(db, w.dan, g, v1, { name: "Mine" }), "a player doesn't save it").toBe("42501");

      // Dan out, gus in, cat's strokes: cat's seat and scores are the same rows.
      const gus = id();
      expect(await save(db, w.cat, g, v1, { name: "Round 2", players: [row("bob"), row("cat", { strokes: 7 }), { id: gus, personId: w.p.gus }] })).toBe("accepted");
      expect(await seats(), "the players are now the list sent").toEqual([{ name: "Bob", strokes: null }, { name: "Cat", strokes: 7 }, { name: "Gus", strokes: null }]);
      expect(await count(db, "score_entries", g), "and no score was touched").toBe(2);
      expect(await db.one("SELECT name FROM games WHERE id = $1", [g])).toBe("Round 2");

      const v2 = await version(db, g);
      expect(await save(db, w.cat, g, v1, { name: "Old copy" }), "a save from an old copy is refused").toBe("55000 setup_changed");
      expect(await save(db, w.cat, g, v2, { name: "Half", players: [row("bob")] }), "leaving out someone with scores is too").toBe("55000 game_has_scores");
      expect(await db.one("SELECT name FROM games WHERE id = $1", [g]), "and nothing of that save stays").toBe("Round 2");
      expect(await version(db, g)).toBe(v2);
      expect(await save(db, w.cat, g, v2, { players: [{ id: s.cat, personId: w.p.dan }, row("bob"), { id: gus, personId: w.p.gus }] }), "a seat isn't handed to someone else").toBe("55000 key_changed");
      const theirs = w.seat[w.ownGame].cat;
      expect(await save(db, w.cat, g, v2, { players: [row("bob"), row("cat"), { id: theirs, name: "Cat" }] }), "nor taken from another game").toBe("55000 key_changed");

      // Each part moves the version when it changes on its own too.
      let last = v2;
      for (const sql of [
        `UPDATE game_players SET handicap_strokes = 1 WHERE id = '${s.bob}'`,
        `INSERT INTO play_groups (game_id) VALUES ('${g}')`,
        `INSERT INTO game_matches (game_id) VALUES ('${g}')`,
        `UPDATE game_matches SET side_a_player_id = '${s.bob}' WHERE game_id = '${g}'`,
        `DELETE FROM game_matches WHERE game_id = '${g}'`,
        `UPDATE games SET rules_for_today = 'x' WHERE id = '${g}'`,
      ]) {
        await db.as(w.cat, sql);
        const now = await version(db, g);
        expect(now, `moved by: ${sql.slice(0, 24)}`).toBeGreaterThan(last);
        last = now;
      }
    },
    [
      { name: "no version check", mutate: breakFunction("public.save_game_setup(uuid,integer,jsonb)", "g.setup_version IS DISTINCT FROM p_version", "false"), fails: "a save from an old copy" },
      { name: "anyone who sees it saves it", mutate: run("ALTER FUNCTION save_game_setup(uuid, integer, jsonb) SECURITY DEFINER"), fails: "a player doesn't save it" },
      { name: "it replaces every seat", mutate: breakFunction("public.save_game_setup(uuid,integer,jsonb)", "DELETE FROM public.game_players x\n     WHERE x.game_id = p_game_id AND NOT EXISTS", "DELETE FROM public.game_players x\n     WHERE x.game_id = p_game_id OR NOT EXISTS"), fails: "expected '55000 game_has_scores' to be 'accepted'" },
      { name: "seats change hands", mutate: breakFunction("public.save_game_setup(uuid,integer,jsonb)", "(x.game_id, x.person_id, x.competition_name_id) IS DISTINCT FROM (p_game_id, n.\"personId\", n.\"nameId\")", "false"), fails: "a seat isn't handed" },
      { name: "parts don't move the version", mutate: noop("private.setup_part_changed()", "RETURN NULL"), fails: "moved by: UPDATE game_players" },
      { name: "re-pairing doesn't", mutate: noop("private.setup_match_changed()", "RETURN NULL"), fails: "moved by: UPDATE game_matches" },
    ],
  );

  rule(
    "76: turning scoring on needs a game to score",
    async (db) => {
      const w = await world(db);
      const on = async (g: string, setup: object = {}) => save(db, w.cat, g, await version(db, g), { ...setup, scoring: true });
      const game = (type: string | null) => newGame(db, w.cat, { crew_id: w.crew, game_type_id: type });
      const state = (g: string) => db.sql("SELECT status, scoring_enabled AS scoring, pairings_published_at IS NOT NULL AS published FROM games WHERE id = $1", [g]);
      const [p, q] = [id(), id()];
      const players = [{ id: p, personId: w.p.cat }, { id: q, personId: w.p.dan }];

      const stroke = await game("gtt_stroke_play");
      expect(await on(stroke), "nobody in it").toBe("55000 game_not_ready");
      expect(await on(stroke, { players }), "with players").toBe("accepted");
      expect(await state(stroke)).toEqual([{ status: "active", scoring: true, published: true }]);
      expect(await save(db, w.cat, stroke, await version(db, stroke), { scoring: false })).toBe("accepted");
      expect(await state(stroke), "and off again").toEqual([{ status: "pending", scoring: false, published: false }]);

      const match = await game("gtt_match_play");
      const [a, b] = [id(), id()];
      const pair = [{ id: a, personId: w.p.cat }, { id: b, personId: w.p.dan }];
      expect(await on(match, { players: pair, matches: [{ id: id(), aPlayerId: a }] }), "a match with one side").toBe("55000 game_not_ready");
      expect(await on(match, { players: pair, matches: [{ id: id(), aPlayerId: a, bPlayerId: b }] }), "with both").toBe("accepted");
      expect(await db.one("SELECT status FROM game_matches WHERE game_id = $1", [match]), "its matches open with it").toBe("active");

      const [k, grp] = [await game("gtt_skins"), id()];
      expect(await on(k, { players: [{ id: id(), personId: w.p.cat }] }), "skins with no groups").toBe("55000 game_not_ready");
      expect(await on(k, { groups: [{ id: grp }], players: [{ id: id(), personId: w.p.cat, groupId: grp }] }), "with one").toBe("accepted");
      expect(await on(await game(null), { players: [{ id: id(), personId: w.p.cat }] }), "with no game picked").toBe("55000 game_not_ready");
      // A game in no crew: names, one of them the login's own.
      expect(await on(w.ownGame, { players: [{ id: w.seat[w.ownGame].cat, name: "Cat" }, { id: id(), name: "Pat" }] }), "a game in no crew").toBe("accepted");
    },
    [
      { name: "anything goes live", mutate: breakFunction("public.save_game_setup(uuid,integer,jsonb)", "IF NOT v_ready THEN", "IF false THEN"), fails: "nobody in it" },
      { name: "one side is enough", mutate: breakFunction("public.save_game_setup(uuid,integer,jsonb)", " OR COALESCE(m.side_b_player_id, m.side_b_group_id) IS NULL", ""), fails: "a match with one side" },
    ],
  );

  rule(
    "77: finishing",
    async (db) => {
      const w = await world(db);
      const { g, s } = await started(db, w);
      const v = await version(db, g);
      const key = await scoresKey(db, w.cat, g);
      const results = [{ playerId: s.cat, valueKind: "rank", rawScore: 4, position: 1 }];
      const status = (game: string) => db.one("SELECT status FROM games WHERE id = $1", [game]);
      expect(await finish(db, w.dan, g, v, key, results), "a player doesn't finish it").toBe("42501");
      await db.as(w.dan, UPSERT(g, s.dan, "1", 3));
      expect(await finish(db, w.cat, g, v, key, results), "a score came in since").toBe("55000 scores_changed");
      const key2 = await scoresKey(db, w.cat, g);
      await db.as(w.dan, UPSERT(g, s.dan, "1", 6));
      expect(await finish(db, w.cat, g, v, key2, results), "or changed").toBe("55000 scores_changed");
      const key3 = await scoresKey(db, w.cat, g);
      await db.as(w.cat, "UPDATE game_players SET handicap_strokes = 2 WHERE id = $1", [s.dan]);
      expect(await finish(db, w.cat, g, v, key3, results), "or the setup did").toBe("55000 setup_changed");
      const v2 = await version(db, g);
      expect(await finish(db, w.cat, g, v2, key3, [...results, { playerId: s.cat, valueKind: "rank" }]), "results that don't fit").toBe("23505");
      expect([await status(g), await count(db, "game_results", g)], "leave nothing behind").toEqual(["active", 0]);
      expect(await finish(db, w.cat, g, v2, key3, results)).toBe("accepted");
      expect([await status(g), await count(db, "game_results", g)], "finished, with its results").toEqual(["complete", 1]);
      expect(await finish(db, w.cat, g, v2, key3, results), "and only once").toBe("55000 game_finished");
      await db.as(w.cat, "UPDATE games SET corrections_open = true WHERE id = $1", [g]);
      expect(await finish(db, w.cat, g, v2, key3, [{ playerId: s.dan, valueKind: "rank", position: 1 }]), "a correction finishes it again").toBe("accepted");
      expect(await db.sql("SELECT player_id FROM game_results WHERE game_id = $1", [g]), "with the new results alone").toEqual([{ player_id: s.dan }]);
      expect(await db.one("SELECT corrections_open FROM games WHERE id = $1", [g])).toBe(false);

      const m = await match(db, w);
      await db.as(w.cat, HOLE, [m.g, m.m, 1]);
      await finish(db, w.cat, m.g, await version(db, m.g), await scoresKey(db, w.cat, m.g), [], [{ id: m.m, status: "complete", result: "a_win", margin: "1 up" }]);
      expect(await db.sql("SELECT status, result, margin FROM game_matches WHERE id = $1", [m.m]), "a match's result with it").toEqual([{ status: "complete", result: "a_win", margin: "1 up" }]);
      expect(await db.one("SELECT game_scores_key($1)", [g]), "nobody signed in reads no key").toBeNull();
    },
    [
      { name: "anyone who sees it finishes it", mutate: run("ALTER FUNCTION finish_game(uuid, integer, text, jsonb, jsonb) SECURITY DEFINER"), fails: "a player doesn't finish it" },
      { name: "scores aren't checked", mutate: breakFunction("public.finish_game(uuid,integer,text,jsonb,jsonb)", "public.game_scores_key(p_game_id) IS DISTINCT FROM p_scores_key", "false"), fails: "a score came in since" },
      { name: "a changed value isn't a change", mutate: breakFunction("public.game_scores_key(uuid)", "s.value, ", ""), fails: "or changed" },
      { name: "the setup isn't checked", mutate: breakFunction("public.finish_game(uuid,integer,text,jsonb,jsonb)", "g.setup_version IS DISTINCT FROM p_version", "false"), fails: "or the setup did" },
    ],
  );

  rule(
    "78: a reset",
    async (db) => {
      const w = await world(db);
      const { g, s } = await started(db, w);
      const reset = (by: Login, game: string) => refusal(db.as(by, "SELECT reset_game($1)", [game]));
      const state = (game: string) => db.sql("SELECT status, started_at IS NULL AS unstarted, finished_at IS NULL AS unfinished FROM games WHERE id = $1", [game]);
      const fresh = [{ status: "active", unstarted: true, unfinished: true }];
      await db.as(w.cat, RESULT, [g, s.cat]);
      await db.as(w.cat, "UPDATE games SET status = 'complete' WHERE id = $1", [g]);
      expect(await reset(w.dan, g), "a player doesn't").toBe("42501");
      expect(await reset(w.cat, g), "whoever runs it does, finished or not").toBe("accepted");
      expect([await count(db, "score_entries", g), await count(db, "game_results", g)], "no scores and no results").toEqual([0, 0]);
      expect(await count(db, "game_players", g), "everyone is still in it").toBe(3);
      expect(await state(g), "and it is as if never started").toEqual(fresh);

      const m = await match(db, w);
      await db.as(w.cat, HOLE, [m.g, m.m, 1]);
      await db.as(w.cat, "UPDATE game_matches SET result = 'a_win', status = 'complete' WHERE id = $1", [m.m]);
      await db.as(w.cat, "UPDATE games SET status = 'complete' WHERE id = $1", [m.g]);
      await reset(w.cat, m.g);
      expect(await count(db, "match_hole_outcomes", m.g), "no holes").toBe(0);
      expect(await db.sql("SELECT status, result FROM game_matches WHERE id = $1", [m.m]), "the match is open again").toEqual([{ status: "active", result: null }]);
      expect(await state(m.g)).toEqual(fresh);
    },
    [
      { name: "anyone resets", mutate: breakFunction("public.reset_game(uuid,timestamptz)", " AND private.can_manage_game(x.id)", ""), fails: "a player doesn't" },
      { name: "it runs as the caller", mutate: run("ALTER FUNCTION reset_game(uuid, timestamptz) SECURITY INVOKER"), fails: "finished or not" },
      { name: "holes are forgotten", mutate: breakFunction("public.reset_game(uuid,timestamptz)", "DELETE FROM public.match_hole_outcomes WHERE game_id = p_game_id AND entered_at <= v_at;", ""), fails: "no holes" },
    ],
  );
});

describe("taken off, or gone (D49)", () => {
  rule(
    "79: seats with scores stay, the rest go",
    async (db) => {
      const w = await world(db);
      const s = w.seat;
      const left = async (person: string) => (await db.sql<{ game_id: string }>("SELECT game_id FROM game_players WHERE person_id = $1", [person])).map((r) => r.game_id);
      const off = (table: string, col: string, thing: string, p: string) => refusal(db.as(w.bob, `DELETE FROM ${table} WHERE ${col} = $1 AND person_id = $2`, [thing, p]));

      // Cat has a score in one of the trip's games and not in the other.
      await goLive(db, w.tripGame);
      await db.as(w.cat, SCORE, [w.tripGame, s[w.tripGame].cat, "1", 4]);
      expect(await off("trip_people", "trip_id", w.trip, w.p.cat), "a score never keeps anyone on a trip").toBe("accepted");
      const games = await left(w.p.cat);
      expect(games, "the seat with a score stays").toContain(w.tripGame);
      expect(await count(db, "score_entries", w.tripGame), "with its score").toBe(1);
      expect(games, "the unplayed one goes").not.toContain(w.tripCompGame);
      expect(games, "games off the trip aren't touched").toEqual(expect.arrayContaining([w.compGame, w.crewGame]));

      expect(await off("competition_people", "competition_id", w.comp, w.p.cat)).toBe("accepted");
      expect(await left(w.p.cat), "out of Who's in, out of its unplayed games").not.toContain(w.compGame);

      // Dan leaves the crew with a match under way in one game and nothing in the other.
      const m = await match(db, w);
      await db.as(w.cat, HOLE, [m.g, m.m, 1]);
      expect(await refusal(db.as(w.dan, "SELECT remove_person($1)", [w.p.dan]))).toBe("accepted");
      expect(await left(w.p.dan), "leaving the crew: only the match being played").toEqual([m.g]);
      expect(await db.one("SELECT state FROM people WHERE id = $1", [w.p.dan])).toBe("former");

      // Someone invited, in a game nobody has played: nothing is left to keep a name for.
      await seat(db, w.crewGame, { person_id: w.p.ivy });
      expect(await refusal(db.as(w.ann, "SELECT remove_person($1)", [w.p.ivy]))).toBe("accepted");
      expect(await db.sql("SELECT 1 FROM people WHERE id = $1", [w.p.ivy]), "an invited person with no results is gone").toEqual([]);
    },
    [
      { name: "nothing is vacated", mutate: noop("private.seats_vacated()", "RETURN NULL"), fails: "the unplayed one goes" },
      { name: "scored seats go too", mutate: breakFunction("private.vacate_seats(uuid,uuid,uuid)", "OR private.seat_played(v_seat)", ""), fails: "the seat with a score stays" },
      { name: "off the trip is off everything", mutate: breakFunction("private.vacate_seats(uuid,uuid,uuid)", "p_trip_id IS NULL OR g.trip_id = p_trip_id", "true"), fails: "games off the trip" },
      { name: "leaving isn't watched", mutate: run("DROP TRIGGER seats_vacated ON people"), fails: "leaving the crew" },
      { name: "the invited keep their seats", mutate: breakFunction("private.person_leaves(uuid)", "IF p.state <> 'member' THEN PERFORM private.vacate_seats", "IF false THEN PERFORM private.vacate_seats"), fails: "with no results is gone" },
    ],
  );
});

describe("two phones at once", () => {
  rule(
    "80: the same cell, and the setup against scores",
    async (db) => {
      const w = await world(db);
      const g = w.crewGame;
      const s = w.seat[g];
      await goLive(db, g);
      const v0 = await version(db, g);
      const saving = (v: number, setup: object) => `SELECT save_game_setup('${g}', ${v}, '${JSON.stringify(setup)}')`;
      const without = (...out: string[]) => ({ players: (["bob", "cat", "dan"] as const).filter((n) => !out.includes(n)).map((n) => ({ id: s[n], personId: w.p[n] })) });
      const cell = (p: string) => db.sql("SELECT value FROM score_entries WHERE player_id = $1", [p]);

      expect(await db.together([w.cat, UPSERT(g, s.cat, "1", 4)], [w.cat, UPSERT(g, s.cat, "1", 5)]), "the same cell: both save").toEqual(["accepted", "accepted"]);
      expect(await cell(s.cat), "as one score, the later one").toEqual([{ value: 5 }]);
      expect(await db.together([w.cat, UPSERT(g, s.dan, "1", 3)], [w.dan, UPSERT(g, s.dan, "1", 6)]), "from two people").toEqual(["accepted", "accepted"]);
      expect(await cell(s.dan)).toEqual([{ value: 6 }]);

      // Bob has no score. One arrives as the organizer takes him out.
      const v = await version(db, g);
      expect(v, "none of that touched the setup").toBe(v0);
      expect(await db.together([w.bob, UPSERT(g, s.bob, "1", 4)], [w.cat, saving(v, without("bob"))]), "the score first: he stays").toEqual(["accepted", "55000 game_has_scores"]);
      expect(await cell(s.bob), "and so does his score").toEqual([{ value: 4 }]);
      await db.as(w.cat, "DELETE FROM score_entries WHERE player_id = $1", [s.bob]);
      const late = await db.together([w.cat, saving(v, without("bob"))], [w.bob, UPSERT(g, s.bob, "1", 4)]);
      expect(late[0], "the setup first: he is out").toBe("accepted");
      expect(late[1], "and the late score is refused, not lost quietly").not.toBe("accepted");
      expect(await count(db, "game_players", g)).toBe(2);

      // How it scores, against the very first score.
      const g2 = await newGame(db, w.cat, { crew_id: w.crew });
      const s2 = await seat(db, g2, { person_id: w.p.cat });
      await goLive(db, g2);
      const settings = `SELECT save_game_setup('${g2}', ${await version(db, g2)}, '{"config":{"scoringType":"stableford"}}')`;
      expect(await db.together([w.cat, UPSERT(g2, s2, "1", 4)], [w.cat, settings]), "a first score, then its settings").toEqual(["accepted", "55000 game_has_scores"]);

      // Two organizers save from the same copy.
      const v3 = await version(db, g);
      expect(await db.together([w.cat, saving(v3, { name: "Cats" })], [w.ann, saving(v3, { name: "Anns" })]), "one setup wins, the other is told").toEqual(["accepted", "55000 setup_changed"]);
      expect(await db.one("SELECT name FROM games WHERE id = $1", [g])).toBe("Cats");

      // A score as the game is finished.
      const done = `SELECT finish_game('${g}', ${await version(db, g)}, '${await scoresKey(db, w.cat, g)}', '[]')`;
      expect(await db.together([w.dan, UPSERT(g, s.dan, "2", 4)], [w.cat, done]), "a score, then the finish").toEqual(["accepted", "55000 scores_changed"]);

      // A score as its player is taken off: it stays with them.
      expect(await changed(db.as(w.cat, "DELETE FROM score_entries WHERE player_id = $1", [s.dan]))).toBe(2);
      await db.together([w.cat, UPSERT(g, s.dan, "3", 4)], [w.ann, `SELECT remove_person('${w.p.dan}')`]);
      expect(await cell(s.dan), "a score, then leaving the crew").toEqual([{ value: 4 }]);
    },
    [
      { name: "the setup doesn't hold the game", mutate: breakFunction("public.save_game_setup(uuid,integer,jsonb)", "x.id = p_game_id FOR UPDATE", "x.id = p_game_id"), fails: "one setup wins" },
      { name: "the finish doesn't", mutate: breakFunction("public.finish_game(uuid,integer,text,jsonb,jsonb)", "x.id = p_game_id FOR UPDATE", "x.id = p_game_id"), fails: "a score, then the finish" },
      { name: "nor does taking someone off", mutate: breakFunction("private.vacate_seats(uuid,uuid,uuid)", "ORDER BY g.id FOR UPDATE", "ORDER BY g.id"), fails: "a score, then leaving" },
    ],
  );
});

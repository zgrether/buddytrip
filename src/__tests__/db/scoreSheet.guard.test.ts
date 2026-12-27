import { describe, expect } from "vitest";
import { breakFunction, refusal, rule, run } from "./guardDb";
import { goLive, id, newGame, SCORE, seat, world } from "./world";

/** Section 16, rows 108 to 110: what the score sheet needs of the database (migration 011). */

const remove = (game: string, player: string) => `SELECT remove_player('${game}', '${player}')`;

describe("taking a player out of a game that has scores", () => {
  rule(
    "108: the player, their scores and their clears go together, and nobody else's",
    async (db) => {
      const w = await world(db);
      const [g, s] = [w.crewGame, w.seat[w.crewGame]];
      const seats = async (game: string) => (await db.sql("SELECT id FROM game_players WHERE game_id = $1 ORDER BY id", [game])).map((r) => r.id);
      const scores = (player: string) => db.one("SELECT count(*) FROM score_entries WHERE player_id = $1", [player]);
      const version = () => db.one<number>("SELECT setup_version FROM games WHERE id = $1", [g]);
      await goLive(db, g);
      for (const p of [s.bob, s.cat, s.dan]) for (const unit of ["start", "1", "2"]) await db.as(w.cat, SCORE, [g, p, unit, 10]);
      await db.as(w.cat, `SELECT clear_entry('${g}', '2', now(), p_player_id => '${s.dan}')`);

      expect(await refusal(db.as(w.dan, remove(g, s.dan))), "a player who doesn't run it takes nobody out, themselves included").toBe("42501");
      expect(await refusal(db.as(w.eve, remove(g, s.dan))), "nor does an outsider").toBe("42501");
      expect(await scores(s.dan), "and nothing went").toBe(2);

      const before = await version();
      const answered = await db.oneAs<number>(w.cat, remove(g, s.dan));
      expect(answered, "the setup moved").toBeGreaterThan(before);
      expect(answered, "and the answer is its version").toBe(await version());
      expect(await seats(g), "the seat is gone").toEqual([s.bob, s.cat].sort());
      expect([await scores(s.dan), await scores(s.bob), await scores(s.cat)], "with its scores only").toEqual([0, 3, 3]);
      expect(await db.one("SELECT count(*) FROM cleared_cells"), "and its clears").toBe(0);
      expect(await db.oneAs(w.cat, remove(g, s.dan)), "asked twice, nothing more happens").toBe(answered);
      expect(await refusal(db.as(w.cat, SCORE, [g, s.dan, "3", 10])), "a late score finds no player").not.toBe("accepted");

      // Someone else's player, named through a game I run.
      await goLive(db, w.compGame);
      const theirs = w.seat[w.compGame].bob;
      await db.as(w.bob, SCORE, [w.compGame, theirs, "1", 4]);
      await db.as(w.cat, remove(g, theirs));
      expect(await scores(theirs), "another game's player keeps their score").toBe(1);
      expect(await seats(w.compGame), "and their seat").toContain(theirs);
    },
    [
      { name: "anyone in it may", mutate: breakFunction("public.remove_player(uuid,uuid)", "private.can_manage_game(x.id)", "private.can_see_game(x.id)"), fails: "takes nobody out" },
      { name: "anyone at all may", mutate: breakFunction("public.remove_player(uuid,uuid)", "AND private.can_manage_game(x.id)", "AND (private.can_manage_game(x.id) OR NOT private.can_see_game(x.id))"), fails: "nor does an outsider" },
      { name: "everyone's scores go", mutate: breakFunction("public.remove_player(uuid,uuid)", "WHERE game_id = p_game_id AND player_id = p_player_id", "WHERE game_id = p_game_id"), fails: "with its scores only" },
      { name: "the player stays", mutate: breakFunction("public.remove_player(uuid,uuid)", "DELETE FROM public.game_players WHERE id = p_player_id AND game_id = p_game_id;", ""), fails: "the setup moved" },
      { name: "a player of any game", mutate: breakFunction("public.remove_player(uuid,uuid)", "WHERE game_id = p_game_id AND player_id = p_player_id", "WHERE player_id = p_player_id"), fails: "keeps their score" },
      { name: "a seat of any game", mutate: breakFunction("public.remove_player(uuid,uuid)", "WHERE id = p_player_id AND game_id = p_game_id;", "WHERE id = p_player_id;"), fails: "keeps their score" },
    ],
  );

  rule(
    "109: before the game is finished only, and never what belongs to a match or a group",
    async (db) => {
      const w = await world(db);
      const [g, s] = [w.crewGame, w.seat[w.crewGame]];
      await goLive(db, g);
      await db.as(w.cat, SCORE, [g, s.dan, "1", 10]);
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [g]);
      expect(await refusal(db.as(w.cat, remove(g, s.dan))), "finished").toBe("55000 game_finished");
      await db.sql("UPDATE games SET corrections_open = true WHERE id = $1", [g]);
      expect(await refusal(db.as(w.cat, remove(g, s.dan))), "open for a correction").toBe("55000 game_finished");

      const match = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_match_play" });
      const [a, b] = [await seat(db, match, { person_id: w.p.cat }), await seat(db, match, { person_id: w.p.bob })];
      const m = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [match, a, b]);
      await goLive(db, match);
      await db.as(w.cat, "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, 1, 'side_a')", [match, m]);
      await db.as(w.cat, SCORE, [match, a, "1", 4]);
      expect(await refusal(db.as(w.cat, remove(match, a))), "a match with a hole in it").toBe("55000 game_has_scores");
      expect(await db.one("SELECT count(*) FROM score_entries WHERE game_id = $1", [match]), "and their score is still there").toBe(1);

      const skins = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_skins" });
      const group = await db.one<string>("INSERT INTO play_groups (id, game_id) VALUES ($1, $2) RETURNING id", [id(), skins]);
      const inGroup = await seat(db, skins, { person_id: w.p.cat, play_group_id: group });
      await goLive(db, skins);
      await db.as(w.cat, "INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result) VALUES ($1, $2, 1, 'tied')", [skins, group]);
      expect(await refusal(db.as(w.cat, remove(skins, inGroup))), "a group that has played").toBe("55000 game_has_scores");
    },
    [
      { name: "finished or not", mutate: breakFunction("public.remove_player(uuid,uuid)", "g.status IN ('complete', 'canceled')", "false"), fails: "finished" },
      { name: "a correction may", mutate: breakFunction("public.remove_player(uuid,uuid)", "g.status IN ('complete', 'canceled')", "private.game_is_final(p_game_id)"), fails: "open for a correction" },
      { name: "a match is broken up", mutate: breakFunction("public.remove_player(uuid,uuid)", "private.seat_played(p.id)", "false"), fails: "a match with a hole in it" },
    ],
  );
  rule(
    "109b: a score or a finish at the same moment",
    async (db) => {
      const w = await world(db);
      const [g, s] = [w.crewGame, w.seat[w.crewGame]];
      await goLive(db, g);
      const score = (p: string) => `INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ('${g}', '${p}', '1', 10)`;
      expect(await db.together([w.cat, score(s.dan)], [w.cat, remove(g, s.dan)]), "the score first: both go through").toEqual(["accepted", "accepted"]);
      const late = await db.together([w.cat, remove(g, s.bob)], [w.cat, score(s.bob)]);
      expect(late[0], "the removal first").toBe("accepted");
      expect(late[1], "and the late score is refused, not lost quietly").not.toBe("accepted");
      expect(await db.sql("SELECT id FROM game_players WHERE game_id = $1", [g])).toEqual([{ id: s.cat }]);
      expect(await db.one("SELECT count(*) FROM score_entries WHERE game_id = $1", [g]), "no score outlives its player").toBe(0);

      const finish = await db.oneAs<string>(w.cat, "SELECT game_scores_key($1)", [g]);
      const result = JSON.stringify([{ playerId: s.cat, valueKind: "rank", position: 1 }]);
      const version = await db.one("SELECT setup_version FROM games WHERE id = $1", [g]);
      expect(await db.together([w.cat, `SELECT finish_game('${g}', ${version}, '${finish}', '${result}')`], [w.cat, remove(g, s.cat)]), "a finish first: its result keeps its player").toEqual(["accepted", "55000 game_finished"]);
    },
    [{ name: "it doesn't hold the game", mutate: breakFunction("public.remove_player(uuid,uuid)", "FOR UPDATE", ""), fails: "a finish first" }],
  );
});

describe("the sheet a game was started from", () => {
  rule(
    "110: set when the game is made, and never changed",
    async (db) => {
      const w = await world(db);
      const g = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_generic_card", sheet: "blank" });
      expect(await db.rowsAs(w.dan, "SELECT sheet FROM games WHERE id = $1", [g]), "whoever sees the game reads it").toEqual([{ sheet: "blank" }]);
      expect(await refusal(db.as(w.cat, "UPDATE games SET sheet = 'other' WHERE id = $1", [g])), "nobody changes it").toBe("42501");
      expect(await db.one("SELECT sheet FROM games WHERE id = $1", [w.crewGame]), "golf has none").toBeNull();
    },
    [{ name: "it can change", mutate: run("GRANT UPDATE (sheet) ON games TO authenticated"), fails: "nobody changes it" }],
  );
});

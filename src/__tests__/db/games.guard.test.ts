import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, newGame, SCORE, seat, world, type World } from "./world";

/** Section 16: where a game counts, who scores it, and what finishing it stores. */

const CAN_SCORE = "private.can_score(uuid,uuid,uuid)";
const MOVE = "UPDATE games SET competition_id = $1, stage_id = $2 WHERE id = $3";

/** A second competition of bob's, with cat in it, to move games between. */
async function secondComp(db: GuardDb, w: World) {
  const comp = await db.oneAs<string>(w.bob, "SELECT create_competition($1, 'Second Cup', 'cup', 'head_to_head')", [w.crew]);
  await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1, $2, $3)", [comp, w.p.cat, w.crew]);
  const stage = await db.one<string>("SELECT id FROM competition_stages WHERE competition_id = $1", [comp]);
  return { comp, stage };
}

/** Who may move a crew game of cat's into, and out of, bob's competition. */
async function moveArms(db: GuardDb) {
  const w = await world(db);
  const game = await newGame(db, w.cat, { crew_id: w.crew });
  await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.compGame, w.p.cat]);
  const stage2 = await db.one<string>("INSERT INTO competition_stages (competition_id, position, kind) VALUES ($1, 2, 'standings') RETURNING id", [w.comp]);
  const refusals = async (d: GuardDb, when: string) => {
    expect(await refusal(d.as(w.cat, MOVE, [null, null, w.compGame])), `${when}: the game's organizer can't take it out`).toBe("42501");
    expect(await refusal(d.as(w.cat, "UPDATE games SET stage_id = $1 WHERE id = $2", [stage2, w.compGame])), `${when}: or to another stage`).toBe("42501");
    expect(await refusal(d.as(w.cat, MOVE, [w.comp, w.stage, game])), `${when}: or put one in`).toBe("42501");
  };
  // FIRST, on a connection nothing has used: draft 8's bypass was open only on connections that had never
  // called delete_competition, so a suite sharing one connection passed against it.
  await db.fresh((d) => refusals(d, "a fresh connection"));
  const { comp } = await secondComp(db, w);
  await db.as(w.bob, "SELECT delete_competition($1)", [comp]);
  await refusals(db, "after a delete on this connection");

  await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [game, w.p.bob]);
  expect(await changed(db.as(w.bob, MOVE, [w.comp, w.stage, game])), "the competition's organizer moves one in").toBe(1);
  expect(await changed(db.as(w.bob, "UPDATE games SET stage_id = $1 WHERE id = $2", [stage2, game])), "between stages").toBe(1);
  expect(await changed(db.as(w.bob, MOVE, [null, null, game])), "and out").toBe(1);
}

async function finish(db: GuardDb, w: World, game: string, people: string[]) {
  await goLive(db, game);
  for (const person of people) {
    await db.as(w.bob, SCORE, [game, w.seat[game][person], "1", 4]);
    await db.as(w.bob, "INSERT INTO game_results (game_id, player_id, value_kind, raw_score, position) VALUES ($1, $2, 'rank', 4, 1)", [game, w.seat[game][person]]);
  }
  await db.as(w.bob, "UPDATE games SET status = 'complete' WHERE id = $1", [game]);
}
const credited = (db: GuardDb, player: string) => db.one("SELECT credited_team_id FROM game_results WHERE player_id = $1", [player]);

/** Both places that close a finished game: the policy, and the second look after a wait (row 142), which would hide it. */
const finishedStaysOpen = async (db: GuardDb) => {
  await db.mutateFunction("private.score_access(uuid)", "(g.status = 'complete' AND NOT g.corrections_open)", "false");
  await db.sql("DROP TRIGGER entry_still_open ON score_entries");
};

describe("where a game counts", () => {
  rule("14: whether a game counts is the competition's call", moveArms, [
    {
      name: "the guard asks nobody",
      mutate: breakFunction("private.game_home_guard()", "RAISE EXCEPTION 'not an organizer of this competition' USING ERRCODE = '42501';", "NULL;"),
      fails: "a fresh connection",
    },
    {
      name: "draft 8's form: a setting that is NULL until the connection has used it",
      mutate: async (db) => {
        await db.mutateFunction(
          "private.game_home_guard()",
          "AND NOT private.signaled('deleting_competition', OLD.competition_id)",
          "AND NOT (OLD.competition_id IS NOT NULL AND current_setting('pmdf.deleting', true) = OLD.competition_id::text)",
        );
      },
      fails: "a fresh connection",
    },
    {
      name: "a game in no competition is free to move",
      mutate: breakFunction("private.game_home_guard()", "IF (SELECT auth.uid()) IS NOT NULL\n", "IF (SELECT auth.uid()) IS NOT NULL AND OLD.competition_id IS NOT NULL\n"),
      fails: "or put one in",
    },
  ]);

  rule(
    "15: a game's home holds",
    async (db) => {
      const w = await world(db);
      const { comp, stage } = await secondComp(db, w);
      expect(await refusal(newGame(db, w.bob, { crew_id: w.crew, trip_id: w.trip, competition_id: w.tripComp, stage_id: w.tripStage })), "a trip game in its trip's competition").toBe("accepted");
      expect(await refusal(newGame(db, w.bob, { crew_id: w.crew, trip_id: w.trip, competition_id: comp, stage_id: stage })), "not in another's").toBe("55000");
      const add = "INSERT INTO game_players (game_id, person_id) VALUES ($1, $2)";
      expect(await refusal(db.as(w.ann, add, [w.tripGame, w.p.dan])), "a player off the trip, even by an admin").toBe("55000 person_not_in_pool");
      expect(await refusal(db.as(w.ann, add, [w.compGame, w.p.dan])), "a player out of the competition").toBe("55000 person_not_in_pool");
      expect(await refusal(db.as(w.ann, add, [w.compGame, w.p.ann])), "one who is in it").toBe("accepted");
    },
    [
      { name: "no home guard", mutate: noop("private.game_home_guard()"), fails: "not in another's" },
      { name: "no check on a seat", mutate: noop("private.game_player_in_pool()"), fails: "a player off the trip" },
    ],
  );

  rule(
    "46: stages fit, and hold",
    async (db) => {
      const w = await world(db);
      const create = (kind: string, stage: string) => refusal(db.as(w.bob, "SELECT create_competition($1, $2, $3, $4)", [w.crew, `${kind} ${stage}`, kind, stage]));
      expect(await create("series", "bracket"), "a series has no bracket stage").toBe("55000 stage_kind");
      expect(await create("bracket", "bracket"), "a bracket isn't offered").toBe("55000 kind_not_offered");
      expect(await create("series", "series"), "a series of series").toBe("accepted");
      const kind = "UPDATE competition_stages SET kind = 'standings' WHERE id = $1";
      expect(await refusal(db.as(w.bob, kind, [w.tripStage])), "before a score, the kind changes").toBe("accepted");
      const outsider = await newGame(db, w.bob, { crew_id: w.crew });
      await seat(db, outsider, { person_id: w.p.dan });
      expect(await refusal(db.as(w.bob, MOVE, [w.comp, w.stage, outsider])), "a player who isn't in it keeps the game out").toBe("55000 person_not_in_pool");
      await goLive(db, w.compGame);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].bob, "1", 4]);
      expect(await refusal(db.as(w.bob, kind, [w.stage])), "after one, it holds").toBe("55000 stage_started");
    },
    [
      { name: "any stage fits", mutate: breakFunction("private.stage_kind_guard()", "IF NOT v_fits THEN", "IF false THEN"), fails: "a series has no bracket stage" },
      { name: "brackets are offered", mutate: breakFunction("public.create_competition(uuid,text,text,text,uuid)", "IF p_kind = 'bracket' THEN", "IF false THEN"), fails: "a bracket isn't offered" },
      { name: "the kind changes any time", mutate: breakFunction("private.stage_kind_guard()", "IF TG_OP = 'UPDATE' AND NEW.kind", "IF false AND NEW.kind"), fails: "after one, it holds" },
      {
        name: "players aren't checked on the way in",
        mutate: breakFunction("private.game_home_guard()", "IF NEW.competition_id IS NOT NULL AND NEW.competition_id IS DISTINCT FROM OLD.competition_id\n", "IF false\n"),
        fails: "a player who isn't in it",
      },
    ],
  );

  rule(
    "47: people fit their container",
    async (db) => {
      const w = await world(db);
      const sam = await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
      const other = await db.one<string>("SELECT id FROM people WHERE account_id = $1", [w.eve.id]);
      const { comp } = await secondComp(db, w);
      const otherName = await db.oneAs<string>(w.bob, "INSERT INTO competition_names (competition_id, name) VALUES ($1, 'Zoe') RETURNING id", [comp]);
      const name = await db.one<string>("INSERT INTO competition_names (competition_id, name) VALUES ($1, 'Kid') RETURNING id", [w.comp]);
      const onTrip = (p: string) => refusal(db.as(w.bob, "INSERT INTO trip_people (trip_id, person_id, crew_id) VALUES ($1, $2, $3)", [w.trip, p, w.crew]));
      const plays = (p: string) => refusal(db.as(w.cat, "INSERT INTO game_players (game_id, person_id) VALUES ($1, $2)", [w.crewGame, p]));
      const runs = (p: string) => refusal(db.as(w.cat, "INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.crewGame, p]));
      const team = (p: string | null, n: string | null) =>
        refusal(db.as(w.bob, "INSERT INTO team_members (competition_id, person_id, competition_name_id, team_id) VALUES ($1, $2, $3, $4)", [w.comp, p, n, w.red]));

      expect(await onTrip(sam), "a Suggested person waits on a trip").toBe("accepted");
      expect(await plays(sam), "but doesn't play").toBe("55000 person_not_current");
      expect(await runs(sam), "or run a game").toBe("55000 person_not_current");
      expect(await runs(other), "someone in another crew has no job here").toBe("55000 person_other_crew");
      expect(await team(w.p.ann, null), "a team member from Who's in").toBe("accepted");
      expect(await team(w.p.dan, null), "not from outside it").toBe("55000 person_not_in_pool");
      expect(await team(null, name), "a name of this competition").toBe("accepted");
      expect(await team(null, otherName), "not another's").toBe("23503");
      expect([await onTrip(w.p.ivy), await plays(w.p.ivy)], "an invited person fits where a member does").toEqual(["accepted", "accepted"]);
      await db.as(w.gus, "SELECT remove_person($1)", [w.p.gus]);
      expect([await onTrip(w.p.gus), await plays(w.p.gus)], "someone who left fits nowhere new").toEqual(["55000 person_not_current", "55000 person_not_current"]);
    },
    [
      { name: "no fit check", mutate: noop("private.person_fits()"), fails: "or run a game" },
      { name: "a seat ignores the person's state", mutate: breakFunction("private.game_player_in_pool()", "AND p.state <> 'suggested' AND p.left_at IS NULL", ""), fails: "but doesn't play" },
    ],
  );
});

const UNITS = {
  async cells(db: GuardDb, w: World, by: Login, game: string, player: string | null, group: string | null, unit: string) {
    return refusal(db.as(by, "INSERT INTO score_entries (game_id, player_id, play_group_id, unit_label, value) VALUES ($1, $2, $3, $4, 4)", [game, player, group, unit]));
  },
};

describe("scoring", () => {
  rule(
    "16: who may score",
    async (db) => {
      const w = await world(db);
      const game = (type: string) => newGame(db, w.bob, { crew_id: w.crew, trip_id: w.trip, game_type_id: type });
      const group = (g: string) => db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [g]);
      const put = (by: Login, g: string, player: string | null, grp: string | null, unit: string) => UNITS.cells(db, w, by, g, player, grp, unit);

      // Stroke play: my own row. Ann is on the trip and organizes nothing on it (but is an admin, who runs it).
      const stroke = w.tripGame;
      await goLive(db, stroke);
      const [catS, bobS] = [w.seat[stroke].cat, w.seat[stroke].bob];
      expect(await put(w.cat, stroke, catS, null, "1"), "a player enters her own").toBe("accepted");
      expect(await put(w.cat, stroke, bobS, null, "1"), "not another's").toBe("42501");
      expect(await put(w.bob, stroke, catS, null, "2"), "the organizer enters anyone's").toBe("accepted");

      // The rest need two players who run nothing: cat, and dan once he is on the trip.
      await db.sql("INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, now())", [w.trip, w.p.dan, w.crew]);

      const singles = await game("gtt_match_play");
      const [a, b, c] = [await seat(db, singles, { person_id: w.p.cat }), await seat(db, singles, { person_id: w.p.bob }), await seat(db, singles, { person_id: w.p.dan })];
      const m = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [singles, a, b]);
      await goLive(db, singles);
      const outcome = (by: Login, hole: number) => refusal(db.as(by, "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, $3, 'halved')", [singles, m, hole]));
      expect(await put(w.cat, singles, b, null, "1"), "a match: either side of my own").toBe("accepted");
      expect(await put(w.dan, singles, a, null, "2"), "a match: not one I'm not in").toBe("42501");
      expect(await put(w.cat, singles, c, null, "1"), "a match: nor someone outside it").toBe("42501");
      expect([await outcome(w.cat, 1), await outcome(w.dan, 2)], "a match: its holes the same way").toEqual(["accepted", "42501"]);

      const pairs = await game("gtt_match_play");
      const [g1, g2, g3] = [await group(pairs), await group(pairs), await group(pairs)];
      await seat(db, pairs, { person_id: w.p.cat, play_group_id: g1 });
      await seat(db, pairs, { person_id: w.p.dan, play_group_id: g3 });
      await db.sql("INSERT INTO game_matches (game_id, side_a_group_id, side_b_group_id) VALUES ($1, $2, $3)", [pairs, g1, g2]);
      await goLive(db, pairs);
      expect([await put(w.cat, pairs, null, g2, "1"), await put(w.dan, pairs, null, g1, "1")], "a 2v2 side").toEqual(["accepted", "42501"]);

      const scramble = await game("gtt_scramble");
      const [s1, s2] = [await group(scramble), await group(scramble)];
      await seat(db, scramble, { person_id: w.p.cat, play_group_id: s1 });
      await goLive(db, scramble);
      expect([await put(w.cat, scramble, null, s1, "1"), await put(w.cat, scramble, null, s2, "1")], "a scramble group").toEqual(["accepted", "42501"]);

      const rack = await game("gtt_rack_n_stack");
      const [r1, r2] = [await group(rack), await group(rack)];
      await seat(db, rack, { person_id: w.p.cat, play_group_id: r1 });
      const cartmate = await seat(db, rack, { person_id: w.p.bob, play_group_id: r1 });
      const other = await seat(db, rack, { person_id: w.p.dan, play_group_id: r2 });
      await goLive(db, rack);
      expect([await put(w.cat, rack, cartmate, null, "1"), await put(w.cat, rack, other, null, "1")], "a rack cart").toEqual(["accepted", "42501"]);

      const skins = await game("gtt_skins");
      const [k1, k2] = [await group(skins), await group(skins)];
      await seat(db, skins, { person_id: w.p.cat, play_group_id: k1 });
      await goLive(db, skins);
      const skin = (grouping: string) => refusal(db.as(w.cat, "INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result) VALUES ($1, $2, 1, 'tied')", [skins, grouping]));
      expect([await skin(k1), await skin(k2)], "a skins grouping").toEqual(["accepted", "42501"]);

      await db.as(w.bob, "UPDATE trips SET entry_policy = 'open' WHERE id = $1", [w.trip]);
      expect(await put(w.cat, stroke, bobS, null, "1"), "open: anyone in it enters any").toBe("accepted");
      expect(await put(w.eve, stroke, bobS, null, "2"), "open is still not everyone").toBe("42501");
    },
    [
      { name: "locked lets anyone in", mutate: breakFunction("private.score_access(uuid)", "ELSE 'own' END", "ELSE 'any' END"), fails: "not another's" },
    ],
  );

  rule(
    "16: a score sheet game on its own is scored by everyone playing it",
    async (db) => {
      const w = await world(db);
      const sheetGame = async (cols: Record<string, unknown>) => {
        const g = await newGame(db, w.bob, { crew_id: w.crew, game_type_id: "gtt_generic_card", sheet: "blank", ...cols });
        const s = { bob: await seat(db, g, { person_id: w.p.bob }), cat: await seat(db, g, { person_id: w.p.cat }) };
        await goLive(db, g);
        return { g, s };
      };
      const put = (by: Login, g: string, player: string, unit = "1") => refusal(db.as(by, SCORE, [g, player, unit, 4]));
      const edit = (by: Login, player: string) => changed(db.as(by, "UPDATE score_entries SET value = 5 WHERE player_id = $1", [player]));
      const clear = (by: Login, player: string) => refusal(db.as(by, "SELECT clear_entry($1, '1', now(), p_player_id => $2)", [g, player]));

      const { g, s: people } = await sheetGame({});
      const s = { ...people, pat: await seat(db, g, { name: "Pat" }) };
      expect([await put(w.cat, g, s.cat), await put(w.cat, g, s.bob), await put(w.cat, g, s.pat)], "a player enters anyone's").toEqual(["accepted", "accepted", "accepted"]);
      expect([await edit(w.cat, s.bob), await clear(w.cat, s.bob)], "and changes and clears it").toEqual([1, "accepted"]);
      expect(await db.sql("SELECT 1 FROM score_entries WHERE player_id = $1", [s.bob]), "it's gone").toEqual([]);
      expect([await put(w.dan, g, s.bob), await edit(w.dan, s.cat), await clear(w.dan, s.cat)], "a member who isn't playing can't").toEqual(["42501", 0, "42501"]);
      expect(await put(w.eve, g, s.bob), "nor an outsider").toBe("42501");

      // Only scores: the rest of the game is still its organizer's.
      expect(await refusal(db.as(w.cat, "SELECT finish_game($1, (SELECT setup_version FROM games WHERE id = $1), game_scores_key($1), '[]')", [g])), "a player can't finish it").toBe("42501");
      expect(await refusal(db.as(w.cat, "SELECT save_game_setup($1, (SELECT setup_version FROM games WHERE id = $1), '{\"name\": \"Mine\"}')", [g])), "or change its settings").toBe("42501");
      expect(await refusal(db.as(w.cat, "SELECT remove_player($1, $2)", [g, s.pat])), "or remove a player").toBe("42501");
      expect(await refusal(db.as(w.cat, "SELECT delete_game($1)", [g])), "or delete it").toBe("42501");

      const golf = await sheetGame({ sheet: null, game_type_id: "gtt_match_play" });
      expect([await put(w.cat, golf.g, golf.s.cat), await put(w.cat, golf.g, golf.s.bob)], "golf has its own rule").toEqual(["accepted", "42501"]);
      const trip = await sheetGame({ trip_id: w.trip });
      expect([await put(w.cat, trip.g, trip.s.cat), await put(w.cat, trip.g, trip.s.bob)], "a trip's keeps its entry policy").toEqual(["accepted", "42501"]);
      const cup = await sheetGame({ competition_id: w.comp, stage_id: w.stage });
      expect([await put(w.cat, cup.g, cup.s.cat), await put(w.cat, cup.g, cup.s.bob)], "and so does a competition's").toEqual(["accepted", "42501"]);

      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [g]);
      expect([await put(w.cat, g, s.bob, "2"), await edit(w.cat, s.pat)], "finished: closed to a player").toEqual(["42501", 0]);
      await db.sql("UPDATE games SET status = 'active' WHERE id = $1", [g]);
      await db.as(w.ann, "SELECT remove_person($1)", [w.p.cat]);
      expect(await put(w.cat, g, s.bob, "3"), "a seat is nothing once they've left the crew").toBe("42501");
    },
    [
      { name: "a player enters only their own", mutate: breakFunction("private.score_access(uuid)", "CASE WHEN v_shared THEN 'any' ELSE 'own' END", "'own'"), fails: "a player enters anyone's" },
      { name: "no seat needed", mutate: breakFunction("private.score_access(uuid)", " AND me.person_id = score_access.person_id", ""), fails: "a member who isn't playing can't" },
      { name: "every game on its own", mutate: breakFunction("private.score_access(uuid)", "g.sheet IS NOT NULL AND ", ""), fails: "golf has its own rule" },
      { name: "a trip's too", mutate: breakFunction("private.score_access(uuid)", " AND g.trip_id IS NULL\n", "\n"), fails: "a trip's keeps its entry policy" },
      { name: "a competition's too", mutate: breakFunction("private.score_access(uuid)", " AND g.competition_id IS NULL AND", " AND"), fails: "and so does a competition's" },
      { name: "finished stays open", mutate: finishedStaysOpen, fails: "closed to a player" },
    ],
  );

  rule(
    "16: stroke play on its own is scored by group, or by everyone when there are none",
    async (db) => {
      const w = await world(db);
      const put = (by: Login, g: string, player: string, unit: string) => refusal(db.as(by, SCORE, [g, player, unit, 4]));
      const edit = (by: Login, player: string) => changed(db.as(by, "UPDATE score_entries SET value = 5 WHERE player_id = $1", [player]));
      const clear = (by: Login, g: string, player: string) => refusal(db.as(by, "SELECT clear_entry($1, '1', now(), p_player_id => $2)", [g, player]));
      /** Bob's round, with cat and dan playing in it and two typed names, sat in two groups or in none. */
      const round = async (grouped: boolean) => {
        const g = await newGame(db, w.bob, { crew_id: w.crew });
        const group = async () => (grouped ? db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [g]) : null);
        const [one, two] = [await group(), await group()];
        const s = {
          cat: await seat(db, g, { person_id: w.p.cat, play_group_id: one }), pat: await seat(db, g, { name: "Pat", play_group_id: one }),
          sam: await seat(db, g, { name: "Sam", play_group_id: two }), dan: await seat(db, g, { person_id: w.p.dan }),
        };
        await goLive(db, g);
        return { g, s };
      };

      const open = await round(false);
      expect([await put(w.cat, open.g, open.s.cat, "1"), await put(w.cat, open.g, open.s.sam, "1"), await put(w.dan, open.g, open.s.pat, "1")], "no groups: everyone").toEqual(["accepted", "accepted", "accepted"]);
      expect([await edit(w.cat, open.s.sam), await clear(w.cat, open.g, open.s.sam)], "changed and cleared too").toEqual([1, "accepted"]);
      expect([await put(w.gus, open.g, open.s.pat, "2"), await edit(w.gus, open.s.pat), await clear(w.gus, open.g, open.s.pat)], "a member who isn't playing can't").toEqual(["42501", 0, "42501"]);
      expect(await put(w.eve, open.g, open.s.pat, "2"), "nor an outsider").toBe("42501");

      const { g, s } = await round(true);
      await db.as(w.bob, SCORE, [g, s.sam, "1", 4]);
      expect([await put(w.cat, g, s.cat, "1"), await put(w.cat, g, s.pat, "1")], "groups: anyone in mine").toEqual(["accepted", "accepted"]);
      expect([await put(w.cat, g, s.sam, "2"), await edit(w.cat, s.sam), await clear(w.cat, g, s.sam)], "nobody in another").toEqual(["42501", 0, "42501"]);
      expect(await put(w.cat, g, s.dan, "1"), "nor someone in none").toBe("42501");
      expect([await put(w.dan, g, s.dan, "1"), await put(w.dan, g, s.pat, "2")], "in none, when there are some: only my own").toEqual(["accepted", "42501"]);

      // Only on its own: a trip and a competition have their entry_policy.
      const locked = async (game: string) => {
        await goLive(db, game);
        return [await put(w.cat, game, w.seat[game].cat, "1"), await put(w.cat, game, w.seat[game].bob, "1")];
      };
      expect(await locked(w.tripGame), "a trip's is each their own").toEqual(["accepted", "42501"]);
      expect(await locked(w.compGame), "and a competition's").toEqual(["accepted", "42501"]);

      await db.as(w.ann, "SELECT remove_person($1)", [w.p.cat]);
      expect(await put(w.cat, open.g, open.s.pat, "3"), "a seat is nothing once they've left the crew").toBe("42501");
    },
    [
      { name: "only their own", mutate: breakFunction(CAN_SCORE, "g.game_type_id = 'gtt_stroke_play' AND", "false AND"), fails: "no groups: everyone" },
      { name: "a seat isn't needed", mutate: breakFunction(CAN_SCORE, "WHERE me.game_id = p_game_id AND me.person_id = a.person_id\n       AND (me.id", "WHERE me.game_id = p_game_id\n       AND (me.id"), fails: "a member who isn't playing can't" },
      { name: "groups don't share", mutate: breakFunction(CAN_SCORE, "me.play_group_id = target.play_group_id\n                     OR", "false OR"), fails: "groups: anyone in mine" },
      { name: "groups don't matter", mutate: breakFunction(CAN_SCORE, "AND x.play_group_id IS NOT NULL", "AND false"), fails: "nobody in another" },
      { name: "in none is a group too", mutate: breakFunction(CAN_SCORE, "me.play_group_id = target.play_group_id\n                     OR", "me.play_group_id IS NOT DISTINCT FROM target.play_group_id OR me.play_group_id IS NULL OR"), fails: "in none, when there are some" },
      { name: "a trip's too", mutate: breakFunction(CAN_SCORE, "AND g.trip_id IS NULL ", ""), fails: "a trip's is each their own" },
      { name: "a competition's too", mutate: breakFunction(CAN_SCORE, "AND g.competition_id IS NULL", ""), fails: "and a competition's" },
    ],
  );

  rule(
    "17: scoring off",
    async (db) => {
      const w = await world(db);
      const put = () => refusal(db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]));
      expect(await put(), "scoring is off").toBe("42501");
      await db.as(w.cat, "UPDATE games SET status = 'active', scoring_enabled = true WHERE id = $1", [w.crewGame]);
      expect(await put(), "and on").toBe("accepted");
    },
    [{ name: "off means nothing", mutate: breakFunction("private.score_access(uuid)", "NOT g.scoring_enabled OR ", ""), fails: "scoring is off" }],
  );

  rule(
    "23: started",
    async (db) => {
      const w = await world(db);
      const started = () => db.one("SELECT started_at IS NOT NULL FROM games WHERE id = $1", [w.crewGame]);
      await goLive(db, w.crewGame);
      expect(await started(), "live isn't started").toBe(false);
      await db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]);
      expect(await started(), "the first score starts it").toBe(true);
      await db.sql("DELETE FROM score_entries WHERE game_id = $1", [w.crewGame]);
      expect(await started(), "deleting the last clears it").toBe(false);
      await db.as(w.cat, "UPDATE games SET status = 'complete' WHERE id = $1", [w.crewGame]);
      expect(await started(), "finishing sets it").toBe(true);
      expect(await refusal(db.as(w.cat, "UPDATE games SET started_at = NULL WHERE id = $1", [w.crewGame])), "no client writes it").toBe("42501");
    },
    [{ name: "nothing un-starts", mutate: noop("private.clear_started()", "RETURN NULL"), fails: "deleting the last clears it" }],
  );

  rule(
    "23b: a slate result and a bracket winner start their games",
    async (db) => {
      const w = await world(db);
      const started = (g: string) => db.one("SELECT started_at IS NOT NULL FROM games WHERE id = $1", [g]);
      const pick = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_pickem" });
      await db.as(w.cat, "INSERT INTO pickem_slate_games (game_id, display_order, away_team, home_team) VALUES ($1, 0, 'A', 'B')", [pick]);
      expect(await started(pick), "a slate isn't a result").toBe(false);
      await db.as(w.cat, "UPDATE pickem_slate_games SET result = 'home' WHERE game_id = $1", [pick]);
      expect(await started(pick), "a slate result is").toBe(true);
      await db.as(w.cat, "UPDATE pickem_slate_games SET result = NULL WHERE game_id = $1", [pick]);
      expect(await started(pick), "cleared again").toBe(false);
      const bracket = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_generic_card", competition_format: "bracket" });
      const entrant = id();
      await db.as(w.cat, "INSERT INTO bracket_entrants (id, game_id, seed) VALUES ($1, $2, 1)", [entrant, bracket]);
      await db.as(w.cat, "INSERT INTO bracket_matches (game_id, round, slot, entrant_a_id) VALUES ($1, 1, 1, $2)", [bracket, entrant]);
      expect(await started(bracket), "a drawn bracket isn't").toBe(false);
      await db.as(w.cat, "UPDATE bracket_matches SET winner_entrant_id = $2 WHERE game_id = $1", [bracket, entrant]);
      expect(await started(bracket), "a winner is").toBe(true);
    },
    [
      { name: "no slate arm", mutate: run("DROP TRIGGER started_upd ON pickem_slate_games"), fails: "a slate result is" },
      { name: "a slate result isn't counted as one", mutate: breakFunction("private.game_is_blank(uuid)", "ps.result IS NOT NULL", "false"), fails: "a slate result is" },
      { name: "no bracket arm", mutate: run("DROP TRIGGER started_upd ON bracket_matches"), fails: "a winner is" },
    ],
  );

  rule(
    "23c: a match hole and a skins hole start their games",
    async (db) => {
      const w = await world(db);
      const started = (g: string) => db.one("SELECT started_at IS NOT NULL FROM games WHERE id = $1", [g]);
      const match = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_match_play" });
      const [a, b] = [await seat(db, match, { person_id: w.p.cat }), await seat(db, match, { person_id: w.p.bob })];
      const m = await db.one<string>("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [match, a, b]);
      await goLive(db, match);
      expect(await started(match), "a pairing isn't a result").toBe(false);
      await db.as(w.cat, "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, 1, 'side_a')", [match, m]);
      expect(await started(match), "a match hole is").toBe(true);
      await db.sql("DELETE FROM match_hole_outcomes WHERE game_id = $1", [match]);
      expect(await started(match), "taken back, a match hole un-starts it").toBe(false);

      const skins = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_skins" });
      const group = await db.one<string>("INSERT INTO play_groups (game_id) VALUES ($1) RETURNING id", [skins]);
      await seat(db, skins, { person_id: w.p.cat, play_group_id: group });
      await goLive(db, skins);
      await db.as(w.cat, "INSERT INTO skins_hole_outcomes (game_id, grouping_id, hole_number, result) VALUES ($1, $2, 1, 'tied')", [skins, group]);
      expect(await started(skins), "a skins hole is").toBe(true);
      await db.sql("DELETE FROM skins_hole_outcomes WHERE game_id = $1", [skins]);
      expect(await started(skins), "taken back, a skins hole un-starts it").toBe(false);
    },
    [
      { name: "no match hole arm", mutate: run("DROP TRIGGER started ON match_hole_outcomes"), fails: "a match hole is" },
      { name: "no skins arm", mutate: run("DROP TRIGGER started ON skins_hole_outcomes"), fails: "a skins hole is" },
      { name: "taking a match hole back does nothing", mutate: run("DROP TRIGGER unstarted ON match_hole_outcomes"), fails: "a match hole un-starts it" },
      { name: "taking a skins hole back does nothing", mutate: run("DROP TRIGGER unstarted ON skins_hole_outcomes"), fails: "a skins hole un-starts it" },
    ],
  );

  rule(
    "42: a closed game is closed",
    async (db) => {
      const w = await world(db);
      await finish(db, w, w.tripGame, ["bob", "cat"]);
      const s = w.seat[w.tripGame];
      const edit = (player: string) => changed(db.as(w.cat, "UPDATE score_entries SET value = 5 WHERE player_id = $1", [player]));
      expect(await edit(s.cat), "finished: a player can't edit").toBe(0);
      expect(await refusal(db.as(w.cat, SCORE, [w.tripGame, s.cat, "2", 4])), "or add").toBe("42501");
      await db.as(w.bob, "UPDATE games SET corrections_open = true WHERE id = $1", [w.tripGame]);
      expect([await edit(s.cat), await edit(s.bob)], "corrections open: her own, and only that").toEqual([1, 0]);
    },
    [
      {
        name: "complete doesn't close it",
        mutate: finishedStaysOpen,
        fails: "a player can't edit",
      },
    ],
  );

  rule(
    "43: who entered a score is the caller",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.crewGame);
      const s = w.seat[w.crewGame];
      const by = () => db.one("SELECT submitted_by FROM score_entries WHERE player_id = $1", [s.dan]);
      const UPSERT = `${SCORE} ON CONFLICT (game_id, player_id, unit_label) DO UPDATE SET game_id = EXCLUDED.game_id, player_id = EXCLUDED.player_id, unit_label = EXCLUDED.unit_label, value = EXCLUDED.value`;
      await db.as(w.cat, SCORE, [w.crewGame, s.dan, "1", 4]);
      expect(await by(), "the caller's person").toBe(w.p.cat);
      expect(await refusal(db.as(w.cat, "INSERT INTO score_entries (game_id, player_id, unit_label, value, submitted_by) VALUES ($1, $2, '9', 4, $3)", [w.crewGame, s.dan, w.p.dan])), "a client can't name one").toBe("42501");
      expect(await refusal(db.as(w.dan, UPSERT, [w.crewGame, s.dan, "1", 5])), "the app's upsert of the same cell works").toBe("accepted");
      expect(await db.sql("SELECT value FROM score_entries WHERE player_id = $1", [s.dan])).toEqual([{ value: 5 }]);
      expect(await by(), "and is now whoever did it").toBe(w.p.dan);
      const other = await newGame(db, w.cat, { crew_id: w.crew });
      await goLive(db, other);
      const otherSeat = await seat(db, other, { person_id: w.p.dan });
      expect(await refusal(db.as(w.cat, "UPDATE score_entries SET game_id = $1, player_id = $2 WHERE player_id = $3", [other, otherSeat, s.dan])), "a score doesn't change game").toBe("55000 key_changed");
    },
    [
      { name: "nobody is recorded", mutate: noop("private.set_submitter()"), fails: "the caller's person" },
      { name: "keys move", mutate: noop("private.keep_keys()"), fails: "a score doesn't change game" },
      {
        name: "the cell is unique by a partial index, as the design had it",
        mutate: run(
          "ALTER TABLE score_entries DROP CONSTRAINT score_entries_game_id_player_id_unit_label_key",
          "CREATE UNIQUE INDEX part ON score_entries (game_id, player_id, unit_label) WHERE player_id IS NOT NULL",
        ),
        fails: "the app's upsert",
      },
    ],
  );
});

describe("finishing a game", () => {
  rule(
    "40: the credited roster is stamped by finishing",
    async (db) => {
      const w = await world(db);
      const g = w.compGame;
      const s = w.seat[g];
      const state = async () => {
        const [game] = await db.sql<{ credited: boolean; started: boolean }>("SELECT credited_at IS NOT NULL AS credited, started_at IS NOT NULL AS started FROM games WHERE id = $1", [g]);
        return { ...game, roster: await db.one<number>("SELECT count(*) FROM game_credited_roster WHERE game_id = $1", [g]) };
      };
      const clean = { credited: false, started: false, roster: 0 };
      const status = (set: string) => db.as(w.bob, `UPDATE games SET ${set} WHERE id = $1`, [g]);

      // Typed by nobody.
      expect(await refusal(status("credited_at = now()")), "no client sets credited_at").toBe("42501");
      expect(await refusal(db.as(w.bob, "INSERT INTO game_credited_roster (game_id, person_id, team_id) VALUES ($1, $2, $3)", [g, w.p.cat, w.blue])), "or writes the roster").toBe("42501");
      expect(await refusal(db.as(w.bob, "INSERT INTO game_results (game_id, player_id, value_kind, credited_team_id) VALUES ($1, $2, 'rank', $3)", [g, s.cat, w.blue])), "or names a credited team").toBe("42501");

      // Door 1: a result written and deleted on a pending game.
      const result = "INSERT INTO game_results (game_id, player_id, value_kind, raw_score, position) VALUES ($1, $2, 'rank', 4, 1)";
      await db.as(w.bob, result, [g, s.cat]);
      expect(await state(), "door 1: a result on a pending game stamps nothing").toEqual(clean);
      await db.as(w.bob, "DELETE FROM game_results WHERE game_id = $1", [g]);
      expect(await state(), "door 1: nor does deleting it").toEqual(clean);

      // Door 2: an empty game completed and put straight back, in one transaction.
      await db.as(w.bob, [`UPDATE games SET status = 'complete' WHERE id = '${g}'`, `UPDATE games SET status = 'pending' WHERE id = '${g}'`]);
      expect(await state(), "door 2: complete then pending leaves nothing").toEqual(clean);
      const { comp, stage } = await secondComp(db, w);
      expect(await refusal(db.as(w.bob, MOVE, [comp, stage, g])), "door 2: and the game can still move").toBe("accepted");
      await db.as(w.bob, MOVE, [w.comp, w.stage, g]);

      // Door 2b: the same, with one score in it.
      await goLive(db, g);
      await db.as(w.bob, SCORE, [g, s.cat, "1", 4]);
      await status("status = 'complete'");
      await status("status = 'active'");
      expect((await state()).credited, "door 2b: with a score, the stamp stays").toBe(true);
      await db.sql("DELETE FROM score_entries WHERE game_id = $1", [g]);
      expect(await state(), "door 2b: the last score takes the credit with it").toEqual(clean);

      // Door 3: taken out of complete with corrections open, then closed.
      await status("status = 'complete'");
      await status("status = 'pending', corrections_open = true, scoring_enabled = false");
      expect((await state()).credited, "door 3: open for corrections, the stamp stays").toBe(true);
      await status("corrections_open = false");
      expect(await state(), "door 3: closing them clears it").toEqual(clean);

      // A real finish, after all of those.
      await finish(db, w, g, ["cat", "bob"]);
      expect([await credited(db, s.cat), await credited(db, s.bob)], "a real finish credits each player's team").toEqual([w.red, w.blue]);
      expect((await state()).roster, "and stamps the roster").toBe(2);
      expect(await refusal(db.as(w.bob, "UPDATE game_results SET credited_team_id = $1 WHERE player_id = $2", [w.blue, s.cat])), "which nobody rewrites").toBe("42501");
      await status("corrections_open = true");
      expect(await changed(db.as(w.bob, "UPDATE game_results SET raw_score = 5 WHERE player_id = $1", [s.cat])), "though a correction changes a result's own values").toBe(1);
      await status("corrections_open = false");

      // A correction after a trade credits the ORIGINAL team.
      await db.as(w.bob, "UPDATE team_members SET team_id = $1 WHERE person_id = $2", [w.blue, w.p.cat]);
      expect(await db.one("SELECT team_id FROM team_members WHERE person_id = $1", [w.p.cat]), "the trade happened").toBe(w.blue);
      await status("corrections_open = true");
      await db.as(w.bob, "DELETE FROM game_results WHERE game_id = $1", [g]);
      expect((await state()).credited, "correction: deleting the results keeps the credit").toBe(true);
      await db.as(w.bob, result, [g, s.cat]);
      await status("corrections_open = false");
      expect(await credited(db, s.cat), "correction: the original team").toBe(w.red);
      expect(await db.one("SELECT team_id FROM game_credited_roster WHERE game_id = $1 AND person_id = $2", [g, w.p.cat]), "correction: the original roster").toBe(w.red);
    },
    [
      { name: "credited_at is granted", mutate: run("GRANT UPDATE (credited_at) ON games TO authenticated"), fails: "no client sets credited_at" },
      {
        name: "a result stamps",
        mutate: run(
          "CREATE FUNCTION private.bad() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $m$ BEGIN UPDATE public.games SET credited_at = now() WHERE id = NEW.game_id; RETURN NEW; END $m$",
          "CREATE TRIGGER bad AFTER INSERT ON game_results FOR EACH ROW EXECUTE FUNCTION private.bad()",
        ),
        fails: "a result on a pending game stamps nothing",
      },
      {
        name: "a blank game keeps its stamps",
        mutate: breakFunction("private.game_finish_stamps()", "AND private.game_is_blank(NEW.id) THEN", "AND false THEN"),
        fails: "complete then pending leaves nothing",
      },
      {
        name: "a game that goes blank keeps its credit",
        mutate: breakFunction("private.clear_started()", "CASE WHEN g.corrections_open THEN g.credited_at END", "g.credited_at"),
        fails: "the last score takes the credit",
      },
      {
        name: "completing stamps no roster",
        mutate: breakFunction("private.game_finish_stamps()", "WHERE tm.competition_id = NEW.competition_id\n", "WHERE false\n"),
        fails: "credits each player's team",
      },
      {
        name: "closing corrections isn't looked at",
        mutate: run(
          "DROP TRIGGER finish_stamps ON games",
          "CREATE TRIGGER finish_stamps BEFORE UPDATE OF status ON games FOR EACH ROW EXECUTE FUNCTION private.game_finish_stamps()",
        ),
        fails: "door 3: closing them clears it",
      },
      {
        name: "corrections don't hold the stamp",
        mutate: breakFunction("private.game_finish_stamps()", "IF NOT NEW.corrections_open AND (NEW.credited_at", "IF (NEW.credited_at"),
        fails: "door 3: open for corrections",
      },
      {
        name: "results written before the finish aren't filled in",
        mutate: breakFunction("private.game_finish_stamps()", "r.credited_team_id IS NULL AND gp.id = r.player_id", "false"),
        fails: "credits each player's team",
      },
      {
        name: "a result written again gets no team",
        mutate: breakFunction("private.result_credit()", "WHERE gp.id = NEW.player_id", "WHERE false"),
        fails: "correction: the original team",
      },
      {
        name: "the credit goes whenever the results do",
        mutate: run(
          "CREATE FUNCTION private.bad() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $m$ BEGIN DELETE FROM public.game_credited_roster WHERE game_id = OLD.game_id; UPDATE public.games SET credited_at = NULL WHERE id = OLD.game_id; RETURN NULL; END $m$",
          "CREATE TRIGGER bad AFTER DELETE ON game_results FOR EACH ROW EXECUTE FUNCTION private.bad()",
        ),
        fails: "correction: deleting the results keeps the credit",
      },
    ],
  );

  rule(
    "39: a re-credit is the competition's, and about its own game",
    async (db) => {
      const w = await world(db);
      const g = await newGame(db, w.bob, { crew_id: w.crew, competition_id: w.comp, stage_id: w.stage });
      w.seat[g] = { cat: await seat(db, g, { person_id: w.p.cat }), bob: await seat(db, g, { person_id: w.p.bob }) };
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [g, w.p.cat]);
      await finish(db, w, g, ["cat", "bob"]);
      const row = "INSERT INTO game_recredits (batch_id, game_id, competition_id, person_id, before, after) VALUES (gen_random_uuid(), $1, $2, $3, '{}', '{}')";
      expect(await refusal(db.as(w.bob, row, [g, w.comp, w.p.cat])), "no client writes the record").toBe("42501");
      expect(await refusal(db.service(row, [w.crewGame, w.comp, w.p.cat])), "a record names a game in its competition").toBe("23503");

      const prints = "SELECT fingerprint FROM recredit_fingerprints($1) WHERE game_id = $2";
      const print = () => db.oneAs<string>(w.bob, prints, [w.comp, g]);
      const recredit = (by: Login, fingerprint: string, expected: string) =>
        refusal(
          db.as(by, "SELECT recredit_games($1, $2, NULL, $3, $4)", [
            w.comp, w.p.cat, expected,
            JSON.stringify([{ game_id: g, fingerprint, team_rows: [{ team_id: w.blue, value_kind: "rank", raw_score: 8, position: 1 }] }]),
          ]),
        );
      const before = await print();
      expect(await recredit(w.bob, before, w.red), "still on that team: nothing to move").toBe("55000 recredit_already_there");
      await db.as(w.bob, "UPDATE team_members SET team_id = $1 WHERE person_id = $2", [w.blue, w.p.cat]);
      expect(await recredit(w.cat, before, w.blue), "the game's organizer isn't enough").toBe("42501");
      expect(await recredit(w.bob, before, w.red), "a preview of the old team is refused").toBe("55000 recredit_roster_changed");
      expect(await recredit(w.bob, "stale", w.blue), "a preview of old results is refused").toBe("55000 recredit_results_changed");
      expect(await recredit(w.bob, before, w.blue), "the competition's organizer moves it").toBe("accepted");
      expect(await credited(db, w.seat[g].cat), "her result follows her").toBe(w.blue);
      expect(await db.one("SELECT team_id FROM game_credited_roster WHERE game_id = $1 AND person_id = $2", [g, w.p.cat]), "and so does the roster").toBe(w.blue);
      expect(await db.sql("SELECT from_team_id, to_team_id, recredited_by FROM game_recredits"), "the record says who").toEqual([{ from_team_id: w.red, to_team_id: w.blue, recredited_by: w.p.bob }]);
      expect(await db.sql("SELECT raw_score FROM game_results WHERE team_id = $1", [w.blue]), "the team's result is the new one").toEqual([{ raw_score: 8 }]);
      expect(await db.one("SELECT count(*) FROM private.signals")).toBe(0);
    },
    [
      {
        name: "the game's key is a plain one",
        mutate: run("ALTER TABLE game_recredits DROP CONSTRAINT game_recredits_game_id_competition_id_fkey", "ALTER TABLE game_recredits ADD FOREIGN KEY (game_id) REFERENCES games"),
        fails: "a record names a game in its competition",
      },
      { name: "a client may insert one", mutate: run("GRANT INSERT ON game_recredits TO authenticated", "CREATE POLICY bad ON game_recredits FOR INSERT TO authenticated WITH CHECK (true)"), fails: "no client writes the record" },
      { name: "it asks nobody", mutate: breakFunction("public.recredit_games(uuid,uuid,uuid,uuid,jsonb)", "IF NOT private.can_manage_competition(p_competition_id) THEN", "IF false THEN"), fails: "the game's organizer isn't enough" },
      { name: "it doesn't signal", mutate: breakFunction("public.recredit_games(uuid,uuid,uuid,uuid,jsonb)", "PERFORM private.signal_on('crediting_game', g.id);", ""), fails: "her result follows her" },
    ],
  );
});

describe("a pick'em sheet (carried from v1)", () => {
  rule(
    "P1: a sheet is private until picks close",
    async (db) => {
      const w = await world(db);
      await db.sql("UPDATE team_members SET is_captain = true WHERE person_id = $1", [w.p.bob]);
      // Ann's game, so that bob is only a captain in it. (He organizes the competition, so take that away.)
      const g = await newGame(db, w.ann, { crew_id: w.crew, competition_id: w.comp, stage_id: w.stage, game_type_id: "gtt_pickem" });
      await db.sql("INSERT INTO team_members (competition_id, person_id, team_id) VALUES ($1, $2, $3)", [w.comp, w.p.ann, w.blue]);
      await db.sql("DELETE FROM competition_organizers WHERE competition_id = $1", [w.comp]);
      const [ann, cat, bob] = [await seat(db, g, { person_id: w.p.ann }), await seat(db, g, { person_id: w.p.cat }), await seat(db, g, { person_id: w.p.bob })];
      const contest = id();
      await db.as(w.ann, "INSERT INTO pickem_games (game_id) VALUES ($1)", [g]);
      await db.as(w.ann, "INSERT INTO pickem_slate_games (id, game_id, display_order, away_team, home_team) VALUES ($1, $2, 0, 'A', 'B')", [contest, g]);
      const slate = async (l: Login) => (await db.rowsAs(l, "SELECT 1 FROM pickem_slate_games WHERE game_id = $1", [g])).length;
      const pick = (l: Login, player: string) => refusal(db.as(l, "INSERT INTO pickem_picks (game_id, slate_game_id, player_id, pick, confidence) VALUES ($1, $2, $3, 'home', 1)", [g, contest, player]));
      const sees = async (l: Login) => (await db.rowsAs(l, "SELECT player_id FROM pickem_picks WHERE game_id = $1", [g])).map((r) => r.player_id).sort();

      expect([await slate(w.ann), await slate(w.cat)], "before picks open, the slate is the organizer's").toEqual([1, 0]);
      expect(await pick(w.cat, cat), "and nobody picks").toBe("42501");
      await db.as(w.ann, "UPDATE pickem_games SET picks_opened_at = now() WHERE game_id = $1", [g]);
      expect(await slate(w.cat), "open: she sees the slate").toBe(1);
      expect(await pick(w.cat, ann), "not someone else's sheet").toBe("42501");
      expect(await pick(w.cat, cat), "her own").toBe("accepted");
      expect(await pick(w.bob, cat), "a captain, not the other team's").toBe("42501");
      expect(await pick(w.bob, ann), "but his own team's").toBe("accepted");
      expect(await db.one("SELECT entered_by FROM pickem_picks WHERE player_id = $1", [ann]), "recorded as his doing").toBe(w.p.bob);
      expect(await pick(w.ann, bob), "whoever runs the game, anyone's").toBe("accepted");
      expect(await sees(w.cat), "while open she sees only her own").toEqual([cat]);
      expect(await refusal(db.as(w.ann, "DELETE FROM game_players WHERE id = $1", [cat])), "a seat with picks stays").toBe("23503");

      await db.as(w.ann, "UPDATE pickem_games SET picks_locked_at = now() WHERE game_id = $1", [g]);
      expect(await sees(w.cat), "closed: everyone's").toEqual([ann, cat, bob].sort());
      expect(await changed(db.as(w.cat, "UPDATE pickem_picks SET pick = 'away' WHERE player_id = $1", [cat])), "and nobody changes one").toBe(0);
      expect(await sees(w.eve), "an outsider sees none").toEqual([]);
      expect(await refusal(db.as(w.ann, "SELECT delete_game($1)", [g])), "the whole game still deletes").toBe("accepted");
    },
    [
      { name: "the slate is never hidden", mutate: run("ALTER POLICY pickem_slate_games_select ON pickem_slate_games USING (game_id IN (SELECT private.visible_game_ids()))"), fails: "the slate is the organizer's" },
      { name: "picks are always open", mutate: breakFunction("private.pickem_picks_open(uuid)", "pg.picks_opened_at IS NOT NULL AND pg.picks_locked_at IS NULL", "true"), fails: "and nobody picks" },
      { name: "anyone fills in any sheet", mutate: breakFunction("private.can_pick_for(uuid,uuid)", "RETURN COALESCE(s.person_id = s.me, false)", "RETURN true"), fails: "not someone else's sheet" },
      { name: "any captain fills in any sheet", mutate: breakFunction("private.can_pick_for(uuid,uuid)", "AND (tm.person_id = s.person_id OR tm.competition_name_id = s.competition_name_id)\n", "\n"), fails: "not the other team's" },
      { name: "sheets are open from the start", mutate: breakFunction("private.revealed_pickem_game_ids()", "AND (pg.picks_locked_at IS NOT NULL OR now() > pg.picks_deadline)", ""), fails: "while open she sees only her own" },
      { name: "nobody records who", mutate: noop("private.set_pick_enterer()"), fails: "recorded as his doing" },
    ],
  );
});

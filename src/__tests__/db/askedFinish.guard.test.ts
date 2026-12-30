import { describe, expect } from "vitest";
import { breakFunction, noop, refusal, rule, run, type GuardDb } from "./guardDb";
import { goLive, newGame, SCORE, seat, world, type World } from "./world";

/** Section 16, rows 112 to 120: asking for a finish, finishing three days later (012), and golf seven days after its last score (014). */

const ASK = "public.ask_to_finish(uuid)";
const STEP = "public.game_finish_step(bigint,integer,boolean)";
const ITSELF = "public.finish_game_itself(bigint,integer,integer,text,jsonb,jsonb,boolean)";
const DUE = "private.finish_due(uuid,boolean)";

const ask = (game: string) => `SELECT ask_to_finish('${game}')`;
const asked = (db: GuardDb, game: string) =>
  db.sql<{ by: string | null; days: number | null }>(
    "SELECT finish_asked_by AS by, round(extract(epoch FROM now() - finish_asked_at) / 86400)::int AS days FROM games WHERE id = $1", [game]).then((r) => r[0]);
const NOBODY = { by: null, days: null };
const waiting = (db: GuardDb) =>
  db.sql("SELECT payload ->> 'gameId' AS game, round(extract(epoch FROM run_after - now()) / 86400)::int AS days FROM events WHERE kind = 'game_finish' AND status = 'queued'");

/** The crew game, live, with one score by dan that reached us this long ago. Cat runs it; bob and dan play in it. */
async function quiet(db: GuardDb, ago = "4 days"): Promise<{ w: World; g: string; s: Record<string, string> }> {
  const w = await world(db);
  const [g, s] = [w.crewGame, w.seat[w.crewGame]];
  await goLive(db, g);
  await db.as(w.cat, SCORE, [g, s.dan, "1", 10]);
  await db.sql("UPDATE score_entries SET entered_at = now() - $1::interval, submitted_at = now() - $1::interval", [ago]);
  return { w, g, s };
}
const pretend = (db: GuardDb, g: string, ago: string) => db.sql("UPDATE games SET finish_asked_at = now() - $2::interval WHERE id = $1", [g, ago]);
/** As the worker does it: take what is due, and hear what to do with it. */
async function claim(db: GuardDb, roundIn = false): Promise<{ id: number; attempts: number; step: string }> {
  await db.sql("UPDATE events SET run_after = now() - interval '1 second' WHERE kind = 'game_finish' AND status = 'queued'");
  const [event] = (await db.service("SELECT id, attempts FROM claim_events(10) WHERE kind = 'game_finish'")).rows as { id: number; attempts: number }[];
  return { ...event, step: await step(db, event, roundIn) };
}
const step = async (db: GuardDb, e: { id: number; attempts: number }, roundIn = false) =>
  (await db.service("SELECT game_finish_step($1, $2, $3) AS step", [e.id, e.attempts, roundIn])).rows[0].step as string;
async function finishItself(db: GuardDb, g: string, winner: string, e: { id: number; attempts: number }, { key, roundIn = false }: { key?: string; roundIn?: boolean } = {}) {
  const version = await db.one("SELECT setup_version FROM games WHERE id = $1", [g]);
  const now = key ?? (await db.one("SELECT game_scores_key($1)", [g]));
  const { rows } = await db.service("SELECT finish_game_itself($1, $2, $3, $4, $5, p_round_in => $6) AS done", [
    e.id, e.attempts, version, now, JSON.stringify([{ playerId: winner, valueKind: "rank", rawScore: 10, position: 1 }]), roundIn,
  ]);
  return rows[0].done as boolean;
}
const status = (db: GuardDb, g: string) => db.one("SELECT status FROM games WHERE id = $1", [g]);

describe("asking for a finish", () => {
  rule(
    "112: someone playing who can't finish it themselves, and nobody else",
    async (db) => {
      const { w, g } = await quiet(db);
      expect(await refusal(db.as(w.eve, ask(g))), "not an outsider").toBe("42501");
      expect(await refusal(db.as(w.gus, ask(g))), "not a member who only watches").toBe("42501");
      expect(await refusal(db.as(w.cat, ask(g))), "whoever runs it finishes it").toBe("55000 finish_it_yourself");
      expect(await refusal(db.as(w.fay, ask(g))), "and so does a crew admin").toBe("55000 finish_it_yourself");
      expect(await asked(db, g), "nobody has asked").toEqual(NOBODY);
      expect(await refusal(db.as(w.dan, "UPDATE games SET finish_asked_at = now()")), "and nobody writes it themselves").toBe("42501");
      expect(await refusal(db.as(w.cat, "UPDATE games SET finish_asked_by = NULL")), "the organizer included").toBe("42501");

      const version = await db.one("SELECT setup_version FROM games WHERE id = $1", [g]);
      const at = await db.oneAs(w.dan, ask(g));
      expect(await asked(db, g), "a player asks").toEqual({ by: w.p.dan, days: 0 });
      expect(await waiting(db), "and it finishes in three days").toEqual([{ game: g, days: 3 }]);
      expect(await db.one("SELECT setup_version FROM games WHERE id = $1", [g]), "asking is not a change to the setup").toBe(version);

      expect(await db.oneAs(w.bob, ask(g)), "asked again, it answers when it was asked").toEqual(at);
      expect(await asked(db, g), "and stays as it was").toEqual({ by: w.p.dan, days: 0 });
      expect((await waiting(db)).length, "with one event").toBe(1);
    },
    [
      { name: "anyone who sees it may", mutate: breakFunction(ASK, "p.game_id = g.id AND p.person_id = v_me", "p.game_id = g.id"), fails: "not a member who only watches" },
      { name: "whoever runs it may", mutate: breakFunction(ASK, "IF private.can_manage_game(g.id) THEN", "IF false THEN"), fails: "whoever runs it finishes it" },
      { name: "a login writes it", mutate: run("GRANT UPDATE (finish_asked_at) ON games TO authenticated"), fails: "nobody writes it themselves" },
      { name: "asking counts as setup", mutate: breakFunction("private.setup_version_moves()", ", 'finish_asked_by', 'finish_asked_at'", ""), fails: "not a change to the setup" },
      { name: "nothing is queued", mutate: breakFunction(ASK, "PERFORM private.queue_finish(g.id, private.finish_due(g.id));", ""), fails: "it finishes in three days" },
      { name: "asking again starts over", mutate: breakFunction(ASK, "IF g.finish_asked_at IS NOT NULL THEN RETURN g.finish_asked_at; END IF;", ""), fails: "answers when it was asked" },
    ],
  );

  rule(
    "113: once nobody has scored for three days, by when it reached us",
    async (db) => {
      const { w, g, s } = await quiet(db, "2 days 23 hours");
      const quietly = () => db.sql("UPDATE score_entries SET submitted_at = now() - interval '4 days', entered_at = LEAST(entered_at, now() - interval '4 days')");
      expect(await refusal(db.as(w.dan, ask(g))), "too soon").toBe("55000 scored_lately");
      // Typed five days ago on a phone that was offline until now.
      const LATE = "INSERT INTO score_entries (game_id, player_id, unit_label, value, entered_at) VALUES ($1, $2, '2', 5, now() - interval '5 days')";
      await quietly();
      await db.as(w.dan, LATE, [g, s.dan]);
      expect(await refusal(db.as(w.dan, ask(g))), "a late score counts from when it arrived").toBe("55000 scored_lately");
      await quietly();
      await db.as(w.dan, `SELECT clear_entry('${g}', '2', now() - interval '4 days 12 hours', p_player_id => '${s.dan}')`);
      expect(await refusal(db.as(w.dan, ask(g))), "and so does a late clear").toBe("55000 scored_lately");
      await db.sql("UPDATE cleared_cells SET arrived_at = now() - interval '4 days'");
      expect(await refusal(db.as(w.dan, ask(g))), "then it is quiet").toBe("accepted");
    },
    [
      { name: "any time", mutate: breakFunction(ASK, "interval '3 days'", "interval '0'"), fails: "too soon" },
      { name: "by when it was typed", mutate: breakFunction("private.last_scored(uuid)", "max(s.submitted_at)", "max(s.entered_at)"), fails: "a late score counts" },
      { name: "a clear by when it was made", mutate: breakFunction("private.last_scored(uuid)", "max(c.arrived_at)", "max(c.cleared_at)"), fails: "so does a late clear" },
      { name: "clears don't count", mutate: noop("private.clear_arrived()", "NEW.arrived_at := NEW.cleared_at; RETURN NEW"), fails: "so does a late clear" },
    ],
  );

  rule(
    "114: only a game that is on and has a score",
    async (db) => {
      const w = await world(db);
      const g = w.crewGame;
      await goLive(db, g);
      expect(await refusal(db.as(w.dan, ask(g))), "no score yet").toBe("55000 game_not_ready");
      await db.as(w.cat, SCORE, [g, w.seat[g].dan, "1", 10]);
      await db.sql("UPDATE score_entries SET submitted_at = now() - interval '4 days'");
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [g]);
      expect(await refusal(db.as(w.dan, ask(g))), "finished").toBe("55000 game_finished");
      await goLive(db, w.compGame);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].cat, "1", 4]);
      await db.sql("UPDATE score_entries SET submitted_at = now() - interval '4 days'");
      expect(await refusal(db.as(w.cat, ask(w.compGame))), "a competition's game").toBe("55000 game_not_ready");
    },
    [
      { name: "with no score", mutate: breakFunction(ASK, "OR g.started_at IS NULL", ""), fails: "no score yet" },
      { name: "a competition's too", mutate: breakFunction(ASK, "OR g.competition_id IS NOT NULL", ""), fails: "a competition's game" },
    ],
  );
});

describe("calling it off", () => {
  rule(
    "115: an entry, a correction, a clear, a reset or a finish",
    async (db) => {
      const { w, g, s } = await quiet(db);
      const again = async () => {
        await db.sql("UPDATE score_entries SET submitted_at = now() - interval '4 days'");
        await db.sql("UPDATE cleared_cells SET arrived_at = now() - interval '4 days'");
        await db.sql("UPDATE games SET finish_asked_by = $2, finish_asked_at = now() WHERE id = $1", [g, w.p.dan]);
      };
      const UPSERT = `INSERT INTO score_entries (game_id, player_id, unit_label, value, entered_at) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (game_id, player_id, unit_label) DO UPDATE SET value = EXCLUDED.value, entered_at = EXCLUDED.entered_at`;
      await again();
      await db.as(w.dan, UPSERT, [g, s.dan, "1", 3, "2020-01-01"]);
      expect(await asked(db, g), "an old score that is dropped changes nothing").toEqual({ by: w.p.dan, days: 0 });
      await db.as(w.dan, UPSERT, [g, s.dan, "1", 11, new Date()]);
      expect(await asked(db, g), "a correction").toEqual(NOBODY);
      await again();
      await db.as(w.dan, SCORE, [g, s.dan, "2", 4]);
      expect(await asked(db, g), "a new score").toEqual(NOBODY);
      await again();
      await db.as(w.dan, `SELECT clear_entry('${g}', '2', now(), p_player_id => '${s.dan}')`);
      expect(await asked(db, g), "a clear").toEqual(NOBODY);
      await again();
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [g]);
      expect(await asked(db, g), "a finish").toEqual(NOBODY);
      await db.sql("UPDATE games SET status = 'active' WHERE id = $1", [g]);
      await again();
      await db.as(w.cat, `SELECT reset_game('${g}', now())`);
      expect(await asked(db, g), "a reset").toEqual(NOBODY);

      // Holes are scored too, and another game's score is not this one's.
      const match = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_match_play" });
      const m = await db.one("INSERT INTO game_matches (game_id, side_a_player_id, side_b_player_id) VALUES ($1, $2, $3) RETURNING id", [
        match, await seat(db, match, { person_id: w.p.cat }), await seat(db, match, { person_id: w.p.dan })]);
      await goLive(db, match);
      await again();
      await db.sql("UPDATE games SET finish_asked_at = now() WHERE id = $1", [match]);
      await db.as(w.cat, "INSERT INTO match_hole_outcomes (game_id, match_id, hole_number, result) VALUES ($1, $2, 1, 'side_a')", [match, m]);
      expect(await asked(db, match), "a hole").toEqual(NOBODY);
      expect(await asked(db, g), "only its own game's").toEqual({ by: w.p.dan, days: 0 });
    },
    [
      { name: "nothing does", mutate: noop("private.call_off_ask()", "RETURN NULL"), fails: "a correction" },
      { name: "a new score doesn't", mutate: run("DROP TRIGGER call_off_ask_ins ON score_entries"), fails: "a new score" },
      { name: "a clear doesn't", mutate: run("DROP TRIGGER call_off_ask_ins ON cleared_cells", "DROP TRIGGER call_off_ask_upd ON cleared_cells"), fails: "a clear" },
      { name: "a finish doesn't", mutate: run("DROP TRIGGER ask_ends ON games"), fails: "a finish" },
      { name: "a hole doesn't", mutate: run("DROP TRIGGER call_off_ask_ins ON match_hole_outcomes"), fails: "a hole" },
      { name: "every game's ask", mutate: breakFunction("private.call_off_ask()", "g.id = ANY (ARRAY(SELECT DISTINCT c.game_id FROM changed c))", "true"), fails: "an old score that is dropped" },
    ],
  );
});

describe("finishing three days after it was asked for", () => {
  rule(
    "116: when it is time, and only for the worker that holds the event",
    async (db) => {
      const { w, g, s } = await quiet(db);
      await db.as(w.dan, ask(g));
      const early = await claim(db);
      expect(early.step, "woken early, it waits").toBe("later");
      expect(await waiting(db), "until three days after the ask, however long that is").toEqual([{ game: g, days: 3 }]);
      expect(await db.one("SELECT attempts FROM events WHERE kind = 'game_finish'"), "and the try doesn't count").toBe(0);

      await pretend(db, g, "3 days 1 minute");
      const event = await claim(db);
      expect(event.step, "three days on").toBe("finish");
      expect(await refusal(db.as(w.cat, `SELECT finish_game_itself(${event.id}, ${event.attempts}, 1, '', '[]')`)), "no login does it").toBe("42501");
      expect(await refusal(db.as(w.cat, `SELECT game_finish_step(${event.id}, ${event.attempts})`)), "or asks").toBe("42501");
      const other = { ...event, attempts: event.attempts + 1 };
      expect(await step(db, other), "a claim that is lost").toBe("lost");
      expect(await finishItself(db, g, s.dan, other), "finishes nothing").toBe(false);
      expect(await refusal(finishItself(db, g, s.dan, event, { key: "old" })), "a result from other scores is refused").toBe("55000 scores_changed");
      expect(await status(db, g), "it is still on").toBe("active");

      expect(await finishItself(db, g, s.dan, event), "it finishes").toBe(true);
      expect(await status(db, g)).toBe("complete");
      expect(await db.sql("SELECT player_id, position FROM game_results WHERE game_id = $1", [g]), "with its result").toEqual([{ player_id: s.dan, position: 1 }]);
      expect(await asked(db, g), "and the ask is over").toEqual(NOBODY);
      expect(await finishItself(db, g, s.dan, event), "told twice, it does nothing more").toBe(false);
      expect(await step(db, event), "and there is nothing left to do").toBe("never");
    },
    [
      { name: "it doesn't wait", mutate: breakFunction(DUE, "interval '3 days'", "interval '0'"), fails: "woken early, it waits" },
      { name: "a day at most", mutate: breakFunction(STEP, "run_after = v_due", "run_after = LEAST(v_due, now() + interval '25 hours')"), fails: "until three days after the ask" },
      { name: "waiting uses up a try", mutate: breakFunction(STEP, "e.attempts - 1", "e.attempts"), fails: "the try doesn't count" },
      { name: "a login may", mutate: run(`GRANT EXECUTE ON FUNCTION ${ITSELF} TO authenticated`), fails: "no login does it" },
      { name: "any claim will do", mutate: breakFunction(ITSELF, "AND e.attempts = p_attempt", ""), fails: "finishes nothing" },
    ],
  );

  rule(
    "117: a score that has just landed calls it off, and a later ask starts from its own time",
    async (db) => {
      const { w, g, s } = await quiet(db);
      await db.as(w.dan, ask(g));
      await pretend(db, g, "3 days 1 minute");
      const event = await claim(db);
      expect(event.step).toBe("finish");
      await db.as(w.dan, SCORE, [g, s.dan, "2", 4]);
      expect(await finishItself(db, g, s.dan, event), "it doesn't finish over the new score").toBe(false);
      expect(await status(db, g)).toBe("active");
      expect(await step(db, event), "nobody is waiting for it").toBe("never");

      // Asked again while the first ask's event is being worked on: the new event is the one that waits.
      await db.sql("UPDATE score_entries SET submitted_at = now() - interval '4 days'");
      await db.as(w.bob, ask(g));
      expect(await step(db, event), "the old event gives way").toBe("later");
      expect(await waiting(db), "to the new ask's").toEqual([{ game: g, days: 3 }]);

      // An event already waiting for a later time comes forward.
      await db.sql("UPDATE events SET run_after = now() + interval '6 days' WHERE status = 'queued'");
      await db.sql("SELECT private.queue_finish($1, now() + interval '3 days')", [g]);
      expect(await waiting(db), "an ask brings a later one forward").toEqual([{ game: g, days: 3 }]);
      await db.sql("SELECT private.queue_finish($1, now() + interval '6 days')", [g]);
      expect(await waiting(db), "and never puts one back").toEqual([{ game: g, days: 3 }]);
    },
    [
      { name: "it doesn't look again", mutate: breakFunction(ITSELF, "IF (private.finish_due(v_game, p_round_in) <= now()) IS NOT TRUE THEN RETURN false; END IF;", ""), fails: "it doesn't finish over the new score" },
      { name: "a second event stops it", mutate: breakFunction(STEP, "EXCEPTION WHEN unique_violation THEN", "EXCEPTION WHEN division_by_zero THEN"), fails: "duplicate key" },
      { name: "it stays later", mutate: breakFunction("private.queue_finish(uuid,timestamp with time zone)", "AND e.run_after > p_due", "AND false"), fails: "to the new ask's" },
      { name: "it is put back", mutate: breakFunction("private.queue_finish(uuid,timestamp with time zone)", "AND e.run_after > p_due", ""), fails: "never puts one back" },
    ],
  );

  rule(
    "117b: a score at the same moment as an ask",
    async (db) => {
      const { w, g, s } = await quiet(db);
      const score = `INSERT INTO score_entries (game_id, player_id, unit_label, value) VALUES ('${g}', '${s.bob}', '1', 4)`;
      expect(await db.together([w.dan, ask(g)], [w.bob, score]), "the ask first: the score calls it off").toEqual(["accepted", "accepted"]);
      expect(await asked(db, g), "so nobody has asked").toEqual(NOBODY);
      await db.sql("UPDATE score_entries SET submitted_at = now() - interval '4 days'");
      const next = score.replace("'1'", "'2'");
      expect(await db.together([w.bob, next], [w.dan, ask(g)]), "the score first: the ask sees it").toEqual(["accepted", "55000 scored_lately"]);
    },
    [{ name: "it doesn't hold the game", mutate: breakFunction(ASK, "FOR UPDATE", ""), fails: "so nobody has asked" }],
  );
});

describe("golf, seven days after its last score", () => {
  const scored = (db: GuardDb, ago: string) => db.sql("UPDATE score_entries SET submitted_at = now() - $1::interval, entered_at = LEAST(entered_at, now() - $1::interval)", [ago]);
  /** A score sheet game of cat's, and a competition's round, each with a score. */
  async function others(db: GuardDb, w: World) {
    const sheet = await newGame(db, w.cat, { crew_id: w.crew, game_type_id: "gtt_generic_card", sheet: "blank" });
    const player = await seat(db, sheet, { person_id: w.p.cat });
    for (const g of [sheet, w.compGame]) await goLive(db, g);
    await db.as(w.cat, SCORE, [sheet, player, "1", 4]);
    await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].cat, "1", 4]);
    return sheet;
  }

  rule(
    "118: its first score queues the look, once, and an end without a finish leaves room for the next",
    async (db) => {
      const { w, g, s } = await quiet(db);
      expect(await waiting(db), "the first score").toEqual([{ game: g, days: 7 }]);
      await db.sql("UPDATE events SET run_after = now() + interval '2 days'");
      await db.as(w.dan, SCORE, [g, s.dan, "2", 4]);
      expect(await waiting(db), "the next ones write nothing").toEqual([{ game: g, days: 2 }]);
      await others(db, w);
      expect((await waiting(db)).map((e) => e.game), "a score sheet and a competition's round wait for a person").toEqual([g]);

      await scored(db, "8 days");
      expect((await claim(db)).step, "holes are missing: nothing to wait for").toBe("never");
      await db.sql("UPDATE events SET status = 'done'");
      await db.as(w.dan, SCORE, [g, s.dan, "3", 4]);
      expect(await waiting(db), "a score after that queues it again").toEqual([{ game: g, days: 7 }]);
      await db.sql("DELETE FROM events");
      await db.as(w.dan, `SELECT clear_entry('${g}', '3', now(), p_player_id => '${s.dan}')`);
      expect(await waiting(db), "so does a clear").toEqual([{ game: g, days: 7 }]);
      await db.sql("DELETE FROM events");
      await db.sql("UPDATE games SET status = 'complete', corrections_open = true WHERE id = $1", [g]);
      await db.as(w.cat, SCORE, [g, s.dan, "4", 4]);
      expect(await waiting(db), "a correction to a finished round has a day of its own (row 144)").toEqual([{ game: g, days: 1 }]);
    },
    [
      { name: "nothing is queued", mutate: breakFunction("private.call_off_ask()", "PERFORM private.queue_finish(v_game, now() + interval '7 days');", "NULL;"), fails: "the first score" },
      { name: "every game", mutate: breakFunction("private.call_off_ask()", "AND private.finishes_alone(x)", ""), fails: "wait for a person" },
      { name: "a competition's too", mutate: breakFunction("private.finishes_alone(games)", "AND g.competition_id IS NULL", ""), fails: "wait for a person" },
      { name: "a finished one too", mutate: breakFunction("private.call_off_ask()", "AND x.status IN ('pending', 'active')", ""), fails: "a correction to a finished round" },
    ],
  );

  rule(
    "119: seven days after the last score, when the round is in",
    async (db) => {
      const { w, g, s } = await quiet(db, "6 days 23 hours");
      const early = await claim(db, true);
      expect(early.step, "not yet").toBe("later");
      await scored(db, "7 days 1 minute");
      const event = await claim(db, true);
      expect(event.step, "seven days on").toBe("finish");
      expect(await step(db, event), "not with holes missing").toBe("never");
      expect(await finishItself(db, g, s.dan, event), "nor if they went missing since").toBe(false);
      expect(await refusal(db.as(w.cat, `SELECT finish_game_itself(${event.id}, ${event.attempts}, 1, '', '[]', '[]', true)`)), "no login does it").toBe("42501");
      expect(await refusal(db.as(w.cat, `SELECT game_finish_step(${event.id}, ${event.attempts}, true)`)), "or asks").toBe("42501");
      expect(await finishItself(db, g, s.dan, event, { roundIn: true }), "it finishes").toBe(true);
      expect(await status(db, g)).toBe("complete");
      expect(await step(db, event, true), "and there is nothing left to do").toBe("never");

      const sheet = await others(db, w);
      await scored(db, "8 days");
      for (const [game, what] of [[sheet, "a score sheet has no end"], [w.compGame, "a competition's waits for its organizer"]]) {
        await db.sql("DELETE FROM events");
        await db.sql("SELECT private.queue_finish($1, now())", [game]);
        expect((await claim(db, true)).step, what).toBe("never");
      }
    },
    [
      { name: "it doesn't wait", mutate: breakFunction(DUE, "interval '7 days'", "interval '0'"), fails: "not yet" },
      { name: "holes missing or not", mutate: breakFunction(DUE, "p_round_in AND", ""), fails: "not with holes missing" },
      { name: "it doesn't ask again", mutate: breakFunction(ITSELF, "private.finish_due(v_game, p_round_in)", "private.finish_due(v_game, true)"), fails: "nor if they went missing since" },
      { name: "a login may", mutate: run(`GRANT EXECUTE ON FUNCTION ${ITSELF} TO authenticated`), fails: "no login does it" },
      { name: "a score sheet too", mutate: run("CREATE OR REPLACE FUNCTION private.finishes_alone(g games) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS 'SELECT g.competition_id IS NULL'"), fails: "a score sheet has no end" },
    ],
  );

  rule(
    "120: a score at the last moment, and an ask that comes first",
    async (db) => {
      const { w, g, s } = await quiet(db, "8 days");
      const event = await claim(db, true);
      expect(event.step).toBe("finish");
      await db.as(w.dan, SCORE, [g, s.dan, "2", 4]);
      expect(await finishItself(db, g, s.dan, event, { roundIn: true }), "it doesn't finish over the new score").toBe(false);
      expect(await status(db, g)).toBe("active");
      expect(await step(db, event, true), "the old look gives way").toBe("later");
      expect(await waiting(db), "to the new score's").toEqual([{ game: g, days: 7 }]);

      await scored(db, "3 days 1 hour");
      await db.as(w.dan, ask(g));
      expect(await waiting(db), "an ask brings it forward").toEqual([{ game: g, days: 3 }]);
      expect((await claim(db, true)).step).toBe("later");
      expect(await waiting(db), "and is the earlier of the two").toEqual([{ game: g, days: 3 }]);
      await scored(db, "7 days 1 minute");
      expect((await claim(db, true)).step, "until the seven days are").toBe("finish");
    },
    [
      { name: "it doesn't look again", mutate: breakFunction(ITSELF, "IF (private.finish_due(v_game, p_round_in) <= now()) IS NOT TRUE THEN RETURN false; END IF;", ""), fails: "it doesn't finish over the new score" },
      { name: "the later of the two", mutate: breakFunction(DUE, "LEAST(", "GREATEST("), fails: "the earlier of the two" },
    ],
  );
});

import { describe, expect } from "vitest";
import { cells, type Cell } from "./cells";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { readMigrations } from "./guardTemplate";
import { goLive, newGame, SCORE, world } from "./world";

/** Section 16, rows 138 to 147: canceling a correction, one nobody comes back to, and a finished game's name (migration 017). */

const CANCEL = "public.cancel_correction(uuid,uuid,boolean)";
const start = Date.now() - 600_000;
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString();
const now = () => new Date().toISOString();

const send = (db: GuardDb, by: Login, text: string) => refusal(db.as(by, text));
const open = (db: GuardDb, by: Login, g: string) => send(db, by, `UPDATE games SET corrections_open = true WHERE id = '${g}'`);
const correction = (db: GuardDb, g: string) => db.one<string | null>("SELECT correction_id FROM games WHERE id = $1", [g]);
const copies = (db: GuardDb, g: string) => db.one<number>("SELECT count(*) FROM private.correction_copies WHERE game_id = $1", [g]);
const cancelSql = (g: string, copy: string | null, sure = true) => `SELECT cancel_correction('${g}', ${copy ? `'${copy}'` : "NULL"}, ${sure}) AS closed`;
const cancel = async (db: GuardDb, by: Login, g: string, sure = true) => {
  const copy = await correction(db, g);
  return db.oneAs<boolean>(by, cancelSql(g, copy, sure));
};
/** As Settings does it. */
const rename = async (db: GuardDb, by: Login, g: string, name: string) =>
  send(db, by, `SELECT save_game_setup('${g}', ${await db.one("SELECT setup_version FROM games WHERE id = $1", [g])}, '{"name":"${name}"}')`);
/** Every score row, whole. */
const rows = (db: GuardDb, c: Cell) => db.sql(`SELECT * FROM ${c.table} WHERE game_id = $1 ORDER BY id`, [c.game]);
const value = (db: GuardDb, c: Cell, hole = 7) =>
  db
    .sql(`SELECT ${c.table === "score_entries" ? "value::text" : "result"} AS v FROM ${c.table} WHERE game_id = $1 AND ${c.table === "score_entries" ? "unit_label" : "hole_number::text"} = $2`, [c.game, String(hole)])
    .then((r) => r.map((x) => x.v).join() || "empty");
const outcome = async (db: GuardDb, g: string) => [
  await db.sql("SELECT status, corrections_open, started_at, finished_at, credited_at, setup_version FROM games WHERE id = $1", [g]),
  await db.sql("SELECT * FROM game_results WHERE game_id = $1 ORDER BY id", [g]),
  await db.sql("SELECT status, result, margin FROM game_matches WHERE game_id = $1 ORDER BY id", [g]),
];

/** One finished game of each kind. Holes 6, 7 and 8 were scored, 6 and 7 by Cat; Bob runs them. Finished yesterday. */
async function finished(db: GuardDb) {
  const made = await cells(db);
  for (const c of made.all) {
    await db.as(made.w.cat, c.save(c.values[0], at(1), 6));
    await db.as(made.w.cat, c.save(c.values[0], at(2), 7));
    await db.as(made.w.bob, c.save(c.values[0], at(3), 8));
    await db.sql("INSERT INTO game_results (game_id, player_id, value_kind, position) SELECT game_id, id, 'rank', 1 FROM game_players WHERE game_id = $1 ORDER BY id LIMIT 1", [c.game]);
    await db.sql("UPDATE game_matches SET status = 'complete', result = 'a_win', margin = '3&2' WHERE game_id = $1", [c.game]);
    await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [c.game]);
    await db.sql("UPDATE games SET finished_at = now() - interval '1 day' WHERE id = $1", [c.game]);
    await db.sql(`UPDATE ${c.table} SET submitted_at = now() - interval '1 day' WHERE game_id = $1`, [c.game]);
  }
  return made;
}

describe("the copy a correction keeps", () => {
  rule(
    "138: made once when a finished game is opened, and gone when it closes",
    async (db) => {
      const { w, all } = await finished(db);
      for (const c of all) {
        const version = await db.one("SELECT setup_version FROM games WHERE id = $1", [c.game]);
        const before = await rows(db, c);
        expect(await correction(db, c.game), `${c.what}: none while it is finished`).toBeNull();
        expect(await open(db, w.bob, c.game)).toBe("accepted");
        const first = await correction(db, c.game);
        expect([first === null, await copies(db, c.game)], `${c.what}: one, and the game says which`).toEqual([false, 1]);
        expect(await db.one("SELECT setup_version FROM games WHERE id = $1", [c.game]), `${c.what}: it isn't a change to the setup`).toBe(version);

        await db.as(w.bob, c.save(c.values[1], now()));
        expect(await open(db, w.bob, c.game), `${c.what}: opened again`).toBe("accepted");
        expect(await correction(db, c.game), `${c.what}: the first copy stays`).toBe(first);
        expect(await cancel(db, w.bob, c.game)).toBe(true);
        expect(await rows(db, c), `${c.what}: and is of the scores before the fix`).toEqual(before);

        // Each way out drops it.
        expect([await correction(db, c.game), await copies(db, c.game)], `${c.what}: gone with a Cancel`).toEqual([null, 0]);
        await open(db, w.bob, c.game);
        const key = await db.oneAs<string>(w.bob, "SELECT game_scores_key($1)", [c.game]);
        expect(await send(db, w.bob, `SELECT finish_game('${c.game}', ${version}, '${key}', '[]')`)).toBe("accepted");
        expect([await correction(db, c.game), await copies(db, c.game)], `${c.what}: gone with a Save`).toEqual([null, 0]);
        await open(db, w.bob, c.game);
        expect(await send(db, w.bob, `SELECT reset_game('${c.game}')`)).toBe("accepted");
        expect([await correction(db, c.game), await copies(db, c.game)], `${c.what}: gone with a reset`).toEqual([null, 0]);
      }
      const [c] = all;
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [c.game]);
      await open(db, w.bob, c.game);
      expect(await copies(db, c.game)).toBe(1);
      expect(await send(db, w.bob, `SELECT delete_game('${c.game}')`)).toBe("accepted");
      expect(await copies(db, c.game), "gone with the game").toBe(0);

      const pick = await newGame(db, w.bob, { crew_id: w.crew, game_type_id: "gtt_pickem" });
      await goLive(db, pick);
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [pick]);
      expect(await open(db, w.bob, pick)).toBe("accepted");
      expect(await correction(db, pick), "pick'em keeps its results elsewhere, so none").toBeNull();
      const sheet = await newGame(db, w.bob, { crew_id: w.crew, game_type_id: "gtt_generic_card", sheet: "blank_sheet" });
      await goLive(db, sheet);
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [sheet]);
      await open(db, w.bob, sheet);
      expect(await copies(db, sheet), "a score sheet has one").toBe(1);
    },
    [
      { name: "no copy", mutate: noop("private.correction_copy()"), fails: "one, and the game says which" },
      {
        name: "opened again, copied again",
        mutate: async (db) => {
          await db.mutateFunction("private.correction_copy()", "AND NOT OLD.corrections_open", "");
          await db.mutateFunction("private.correction_copy()", "INSERT INTO private.correction_copies", "DELETE FROM private.correction_copies WHERE game_id = NEW.id; INSERT INTO private.correction_copies");
        },
        fails: "the first copy stays",
      },
      { name: "it counts as setup", mutate: breakFunction("private.setup_version_moves()", ", 'correction_id', 'correction_opened_at'", ""), fails: "a change to the setup" },
      { name: "it is kept when the game closes", mutate: breakFunction("private.correction_copy()", "DELETE FROM private.correction_copies WHERE game_id = NEW.id;", ""), fails: "gone with a Cancel" },
      { name: "a reset keeps it", mutate: breakFunction("private.correction_copy()", "NEW.status <> 'complete' OR NOT NEW.corrections_open", "NEW.status = 'complete' AND NOT NEW.corrections_open"), fails: "gone with a reset" },
      { name: "it outlives the game", mutate: run("ALTER TABLE private.correction_copies DROP CONSTRAINT correction_copies_game_id_fkey"), fails: "gone with the game" },
      { name: "every type has one", mutate: breakFunction("private.keeps_copy(games)", "g.sheet IS NOT NULL", "true"), fails: "pick'em keeps its results elsewhere" },
      { name: "a score sheet has none", mutate: breakFunction("private.keeps_copy(games)", " OR g.sheet IS NOT NULL", ""), fails: "a score sheet has one" },
    ],
  );
});

/** The live messages about a game, by kind. */
const messages = async (db: GuardDb, g: string) =>
  (await db.sql<{ kind: string }>("SELECT payload ->> 'kind' AS kind FROM realtime.messages WHERE topic = $1 ORDER BY inserted_at, id", [`game:${g}`])).map((r) => r.kind);

describe("canceling a correction", () => {
  rule(
    "139: every score, hole and skin goes back exactly, and the result was never touched",
    async (db) => {
      const { w, all } = await finished(db);
      for (const c of all) {
        const [before, result] = [await rows(db, c), await outcome(db, c.game)];
        expect(before).toHaveLength(3);
        await open(db, w.bob, c.game);
        // Changed by the player, cleared by the organizer, and one added.
        expect(await send(db, w.cat, c.save(c.values[1], now()))).toBe("accepted");
        expect(await send(db, w.bob, c.clear(now(), 8))).toBe("accepted");
        expect(await send(db, w.cat, c.save(c.values[1], now(), 9))).toBe("accepted");
        expect([await value(db, c, 7), await value(db, c, 8), await value(db, c, 9)], `${c.what}: three fixes`).toEqual([c.values[1], "empty", c.values[1]]);
        await db.sql("DELETE FROM realtime.messages");
        expect(await cancel(db, w.bob, c.game)).toBe(true);
        expect(await rows(db, c), `${c.what}: every row as it was, with who entered it and when`).toEqual(before);
        expect(await outcome(db, c.game), `${c.what}: the result and the day it finished`).toEqual(result);
        expect(await messages(db, c.game), `${c.what}: phones hear only that it closed`).toEqual(["game"]);
        expect(await db.sql("SELECT unit_label FROM cleared_cells WHERE game_id = $1", [c.game]), `${c.what}: one mark for the whole game`).toEqual([{ unit_label: null }]);
      }
      expect(await db.one("SELECT count(*) FROM private.signals"), "no signal is left on").toBe(0);

      // Entered by someone who has been deleted since.
      const [c] = all;
      await db.sql("UPDATE score_entries SET submitted_by = $2 WHERE game_id = $1 AND unit_label = '8'", [c.game, w.p.ivy]);
      await open(db, w.bob, c.game);
      await db.as(w.bob, c.clear(now(), 8));
      await db.sql("DELETE FROM people WHERE id = $1", [w.p.ivy]);
      expect(await send(db, w.bob, cancelSql(c.game, await correction(db, c.game))), "whoever entered it is gone").toBe("accepted");
      expect(await db.sql("SELECT value, submitted_by FROM score_entries WHERE game_id = $1 AND unit_label = '8'", [c.game]), "the score is back, and nobody's").toEqual([{ value: 4, submitted_by: null }]);
    },
    [
      { name: "scores are forgotten", mutate: breakFunction(CANCEL, "('score_entries', c.scores), ", ""), fails: "a score: every row as it was" },
      { name: "holes are forgotten", mutate: breakFunction(CANCEL, "('match_hole_outcomes', c.holes), ", ""), fails: "a hole winner: every row as it was" },
      { name: "skins are forgotten", mutate: breakFunction(CANCEL, ", ('skins_hole_outcomes', c.skins)", ""), fails: "a skin: every row as it was" },
      { name: "what was added stays", mutate: breakFunction(CANCEL, "t.game_id = $1", "t.game_id = $1 AND t.id IN (SELECT (z ->> ''id'')::uuid FROM jsonb_array_elements($2) z)"), fails: "a score: every row as it was" },
      { name: "whoever cancels entered them", mutate: breakFunction("private.set_submitter()", "AND NOT private.signaled('restoring_scores', NEW.game_id)", ""), fails: "a score: every row as it was" },
      { name: "it finishes again", mutate: breakFunction(CANCEL, "SET corrections_open = false", "SET corrections_open = false, finished_at = now()"), fails: "the day it finished" },
      { name: "phones hear each score", mutate: breakFunction("private.broadcast_scores()", "WHERE NOT private.signaled('restoring_scores', c.game_id)", ""), fails: "a score: phones hear only" },
      { name: "and each hole", mutate: breakFunction("private.broadcast_outcomes()", "WHERE NOT private.signaled('restoring_scores', c.game_id)", ""), fails: "a hole winner: phones hear only" },
      { name: "the signal stays on", mutate: breakFunction(CANCEL, "PERFORM private.signal_off('restoring_scores', p_game_id);", ""), fails: "no signal is left on" },
      { name: "a deleted person holds it up", mutate: breakFunction(CANCEL, `''{"submitted_by": null}''`, "''{}''"), fails: "whoever entered it is gone" },
    ],
  );

  rule(
    "140: only whoever runs the game, only while it is open, and only the correction they were looking at",
    async (db) => {
      const { w, all } = await finished(db);
      const [c] = all;
      const over = "55000 correction_over";
      await open(db, w.bob, c.game);
      const first = await correction(db, c.game);
      await db.as(w.cat, c.save("5", now()));
      expect(await send(db, w.cat, cancelSql(c.game, first)), "a player doesn't, even one who typed a fix").toBe("42501");
      expect([await send(db, w.dan, cancelSql(c.game, first)), await send(db, w.eve, cancelSql(c.game, first))], "nor a member who isn't in it, nor an outsider").toEqual(["42501", "42501"]);
      expect((await refusal(db.anon(cancelSql(c.game, first)))), "nor anyone signed out").toBe("42501");
      expect(await send(db, w.bob, cancelSql(c.game, null)), "it has to be named").toBe(over);
      expect(await value(db, c), "none of them changed a thing").toBe("5");

      for (const text of ["SELECT * FROM private.correction_copies", "UPDATE private.correction_copies SET scores = '[]'", "DELETE FROM private.correction_copies", `INSERT INTO private.correction_copies (game_id, scores, holes, skins, scores_key, basis) VALUES ('${c.game}', '[]', '[]', '[]', '', '')`]) {
        const verb = text.split(" ")[0];
        expect([await send(db, w.bob, text), await refusal(db.anon(text)), await refusal(db.service(text))], `no role reads or writes the copy: ${verb}`).toEqual(["42501", "42501", "42501"]);
      }
      expect(await send(db, w.bob, `UPDATE games SET correction_id = NULL WHERE id = '${c.game}'`), "nor says which it is").toBe("42501");

      // Saved, and opened again: a Cancel from the first time does nothing.
      await db.as(w.bob, `UPDATE games SET corrections_open = false WHERE id = '${c.game}'`);
      expect(await send(db, w.bob, cancelSql(c.game, first)), "not once it is finished").toBe(over);
      await open(db, w.bob, c.game);
      expect(await send(db, w.bob, cancelSql(c.game, first)), "nor an old one, once it is opened again").toBe(over);
      expect([await value(db, c), await copies(db, c.game)], "and the new correction goes on").toEqual(["5", 1]);
      // Two at once: one closes it, the other is told.
      const cancelIt = cancelSql(c.game, await correction(db, c.game));
      expect(await db.together([w.bob, cancelIt], [w.bob, cancelIt])).toEqual(["accepted", over]);

      // One that was open when this shipped.
      await db.sql("ALTER TABLE games DISABLE TRIGGER correction_copy");
      await open(db, w.bob, c.game);
      await db.sql("ALTER TABLE games ENABLE TRIGGER correction_copy");
      expect([await correction(db, c.game), await send(db, w.bob, cancelSql(c.game, null))], "one with no copy can't be canceled").toEqual([null, over]);
    },
    [
      { name: "anyone cancels", mutate: breakFunction(CANCEL, " AND private.can_manage_game(x.id)", ""), fails: "a player doesn't" },
      { name: "whoever may score cancels", mutate: breakFunction(CANCEL, "private.can_manage_game(x.id)", "(private.score_access(x.id)).access <> 'no'"), fails: "a player doesn't" },
      { name: "any correction will do", mutate: breakFunction(CANCEL, "AND x.id = p_correction_id", ""), fails: "it has to be named" },
      { name: "an old one will do", mutate: breakFunction(CANCEL, "AND x.id = p_correction_id", "AND p_correction_id IS NOT NULL"), fails: "nor an old one" },
      { name: "a login reads the copy", mutate: run("GRANT SELECT ON private.correction_copies TO authenticated"), fails: "reads or writes the copy: SELECT" },
      { name: "a login says there is one", mutate: run("GRANT UPDATE (correction_id) ON games TO authenticated"), fails: "nor says which it is" },
    ],
  );

  rule(
    "141: it closes without asking only when nothing is different",
    async (db) => {
      const { w, all } = await finished(db);
      for (const c of all) {
        const before = await rows(db, c);
        const isOpen = () => db.one<boolean>("SELECT corrections_open FROM games WHERE id = $1", [c.game]);
        await open(db, w.bob, c.game);
        expect([await cancel(db, w.bob, c.game, false), await isOpen()], `${c.what}: nothing typed, so it closes`).toEqual([true, false]);
        await open(db, w.bob, c.game);
        await db.as(w.bob, c.save(c.values[1], now()));
        await db.as(w.bob, c.save(c.values[0], now()));
        expect([await cancel(db, w.bob, c.game, false), await isOpen()], `${c.what}: changed and typed back, so it closes`).toEqual([true, false]);
        expect(await rows(db, c), `${c.what}: with its first time and name`).toEqual(before);
        for (const [what, fix] of [
          ["a change", () => c.save(c.values[1], now())],
          ["one cleared", () => c.clear(now(), 8)],
          ["one added", () => c.save(c.values[0], now(), 9)],
        ] as const) {
          await open(db, w.bob, c.game);
          await db.as(w.cat, fix());
          const typed = await rows(db, c);
          expect([await cancel(db, w.bob, c.game, false), await isOpen()], `${c.what}: ${what}, from another phone, so it asks`).toEqual([false, true]);
          expect(await rows(db, c), `${c.what}: ${what}: and nothing is undone yet`).toEqual(typed);
          expect([await cancel(db, w.bob, c.game), await rows(db, c)], `${c.what}: ${what}: until they are sure`).toEqual([true, before]);
        }
      }
    },
    [
      { name: "it never asks", mutate: breakFunction(CANCEL, "p_sure IS NOT TRUE AND", "false AND"), fails: "a score: a change, from another phone, so it asks" },
      { name: "it always asks", mutate: breakFunction(CANCEL, "private.scores_key(p_game_id) IS DISTINCT FROM c.scores_key", "true"), fails: "a score: nothing typed, so it closes" },
      { name: "a new time is a change", mutate: breakFunction("private.scores_key(uuid)", "s.value, ", "s.value, s.entered_at, "), fails: "a score: changed and typed back" },
      { name: "holes aren't compared", mutate: breakFunction("private.scores_key(uuid)", "o.match_id, o.hole_number, o.result", "NULL"), fails: "a hole winner: a change" },
      { name: "nor skins", mutate: breakFunction("private.scores_key(uuid)", "k.grouping_id, k.hole_number, k.result, k.winner_player_id", "NULL"), fails: "a skin: a change" },
    ],
  );

  rule(
    "142: what is on its way when a game closes never lands in it",
    async (db) => {
      const { w, all } = await finished(db);
      const later = () => new Date(Date.now() + 20_000).toISOString(); // typed after the Cancel, by a phone a little ahead
      for (const c of all) {
        const [was, fix] = c.values;
        const closing = async () => cancelSql(c.game, await correction(db, c.game));
        const left = async () => [await value(db, c, 7), await value(db, c, 9)];

        // Typed before the Cancel on a phone that was offline, and sent once the game is open again.
        await open(db, w.bob, c.game);
        const typed = now();
        await db.as(w.bob, await closing());
        await open(db, w.bob, c.game);
        expect([await send(db, w.cat, c.save(fix, typed)), await send(db, w.cat, c.save(fix, typed, 9)), await send(db, w.cat, c.clear(typed))], `${c.what}: an old fix is taken without an error`).toEqual(["accepted", "accepted", "accepted"]);
        expect(await left(), `${c.what}: and changes nothing, even with the game open again`).toEqual([was, "empty"]);

        // At the same moment. The Cancel has the game, and the fix waits for it.
        expect(await db.together([w.bob, await closing()], [w.cat, c.save(fix, now())]), `${c.what}: an older fix behind a Cancel`).toEqual(["accepted", "accepted"]);
        expect(await left(), `${c.what}: an older fix behind a Cancel is dropped`).toEqual([was, "empty"]);
        for (const [what, late] of [["fix", () => c.save(fix, later())], ["new score", () => c.save(fix, later(), 9)], ["clear", () => c.clear(later())]] as const) {
          await open(db, w.bob, c.game);
          expect(await db.together([w.bob, await closing()], [w.cat, late()]), `${c.what}: a ${what} behind a Cancel`).toEqual(["accepted", "42501"]);
          await open(db, w.bob, c.game);
          const save = `SELECT finish_game('${c.game}', ${await db.one("SELECT setup_version FROM games WHERE id = $1", [c.game])}, '${await db.oneAs(w.bob, "SELECT game_scores_key($1)", [c.game])}', '[]')`;
          expect(await db.together([w.bob, save], [w.cat, late()]), `${c.what}: a ${what} behind a Save`).toEqual(["accepted", "42501"]);
          expect(await left(), `${c.what}: a ${what}: the finished game is as it was`).toEqual([was, "empty"]);
        }
        // The other way round: the fix is in first, and the Cancel undoes it.
        await open(db, w.bob, c.game);
        expect(await db.together([w.cat, c.save(fix, later())], [w.bob, await closing()]), `${c.what}: a Cancel behind a fix`).toEqual(["accepted", "accepted"]);
        expect(await left(), `${c.what}: undoes it`).toEqual([was, "empty"]);
      }

      // A row changed directly, which the app never does, waits and looks again too.
      const [first] = all;
      await open(db, w.bob, first.game);
      expect(await db.together([w.bob, `SELECT 1 FROM games WHERE id = '${first.game}' FOR UPDATE; UPDATE games SET corrections_open = false WHERE id = '${first.game}'`], [w.cat, `UPDATE score_entries SET value = 9 WHERE game_id = '${first.game}' AND unit_label = '7'`]), "a row changed directly").toEqual(["accepted", "42501"]);

      // Someone outside is told no more than they were: the same refusal for a finished game as for an open one.
      const [c] = all;
      const told = () => db.as(w.eve, c.save("5", later())).then(() => "accepted", (e: Error) => e.message);
      const finishedSays = await told();
      await open(db, w.bob, c.game);
      expect(finishedSays, "an outsider can't tell it is finished").toBe(await told());
    },
    [
      { name: "a Cancel isn't remembered", mutate: breakFunction(CANCEL, "INSERT INTO public.cleared_cells (game_id, cleared_at) VALUES (p_game_id, v_at);", ""), fails: "even with the game open again" },
      { name: "an old clear takes what was put back", mutate: breakFunction("public.clear_entry(uuid,text,timestamptz,uuid,uuid,uuid,uuid)", "c.unit_label IS NULL AND c.cleared_at >= p_entered_at", "false"), fails: "even with the game open again" },
      ...[["score_entries", "a score"], ["match_hole_outcomes", "a hole winner"], ["skins_hole_outcomes", "a skin"]].map(([t, what]) => ({ name: `no second look, ${t}`, mutate: run(`DROP TRIGGER entry_still_open ON ${t}`), fails: `${what}: a fix behind a Cancel` })),
      { name: "only new rows look again", mutate: run("DROP TRIGGER entry_still_open ON score_entries", "CREATE TRIGGER entry_still_open BEFORE INSERT ON score_entries FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION private.entry_still_open()"), fails: "a row changed directly" },
      { name: "a clear doesn't look again", mutate: breakFunction("public.clear_entry(uuid,text,timestamptz,uuid,uuid,uuid,uuid)", "private.game_is_final(p_game_id)", "false"), fails: "a score: a clear behind a Cancel" },
      { name: "a Cancel doesn't hold the game", mutate: breakFunction(CANCEL, "private.can_manage_game(x.id) FOR UPDATE", "private.can_manage_game(x.id)"), fails: "behind a" },
      { name: "it tells an outsider", mutate: breakFunction("private.entry_still_open()", " AND private.can_see_game(NEW.game_id)", ""), fails: "an outsider can't tell" },
    ],
  );

  rule(
    "143: refused when what the result stands on has changed",
    async (db) => {
      const { w, all: [c, m] } = await finished(db);
      const set = (g: string, text: string) => db.as(w.bob, text.replace("$g", `'${g}'`));
      const seatOf = w.seat[c.game].cat;
      for (const [what, game, change, back] of [
        ["the settings", c.game, `UPDATE games SET config = '{"note":1}' WHERE id = $g`, "UPDATE games SET config = '{}' WHERE id = $g"],
        ["a player's strokes", c.game, `UPDATE game_players SET handicap_strokes = 9 WHERE id = '${seatOf}'`, `UPDATE game_players SET handicap_strokes = NULL WHERE id = '${seatOf}'`],
        ["what a match is worth", m.game, "UPDATE game_matches SET point_value = 2 WHERE game_id = $g", "UPDATE game_matches SET point_value = NULL WHERE game_id = $g"],
        ["a match's result", m.game, "UPDATE game_matches SET result = 'b_win' WHERE game_id = $g", "UPDATE game_matches SET result = 'a_win' WHERE game_id = $g"],
        ["a place", c.game, "UPDATE game_results SET position = 2 WHERE game_id = $g", "UPDATE game_results SET position = 1 WHERE game_id = $g"],
      ]) {
        await open(db, w.bob, game);
        const copy = await correction(db, game);
        await db.as(w.cat, game === c.game ? c.save("5", now()) : m.save("halved", now()));
        await set(game, change);
        expect(await send(db, w.bob, cancelSql(game, copy)), `${what} changed`).toBe("55000 setup_changed");
        expect(await value(db, game === c.game ? c : m), `${what}: and nothing is undone`).toBe(game === c.game ? "5" : "halved");
        await set(game, back);
        expect(await send(db, w.bob, cancelSql(game, copy)), `${what} put back`).toBe("accepted");
      }
      await open(db, w.bob, c.game);
      await rename(db, w.bob, c.game, "Renamed");
      expect(await send(db, w.bob, cancelSql(c.game, await correction(db, c.game))), "a new name is no reason").toBe("accepted");
      expect(await db.one("SELECT name FROM games WHERE id = $1", [c.game]), "and it stays").toBe("Renamed");
    },
    [
      { name: "nobody looks", mutate: breakFunction(CANCEL, "private.result_basis(p_game_id) IS DISTINCT FROM c.basis", "false"), fails: "the settings changed" },
      { name: "players don't count", mutate: breakFunction("private.result_basis(uuid)", ", p.handicap_strokes", ""), fails: "a player's strokes changed" },
      { name: "matches don't", mutate: breakFunction("private.result_basis(uuid)", "m.point_value, m.status, m.result, m.margin", "m.id"), fails: "what a match is worth changed" },
      { name: "results don't", mutate: breakFunction("private.result_basis(uuid)", ", r.position", ""), fails: "a place changed" },
      { name: "a new name counts", mutate: breakFunction("private.result_basis(uuid)", "jsonb_build_array(g.game_type_id,", "jsonb_build_array(g.name, g.game_type_id,"), fails: "a new name is no reason" },
    ],
  );
});

const DUE = "private.finish_due(uuid,boolean)";
const STEP = "public.game_finish_step(bigint,integer,boolean)";
const ITSELF = "public.finish_game_itself(bigint,integer,integer,text,jsonb,jsonb,boolean)";
/** What a mutant does to the migration's own text, for what it does once, as it runs. */
let edited = (text: string) => text;

/** Cat's crew game, finished yesterday with one score each for Bob and Dan. Outside any competition. */
async function crewGame(db: GuardDb) {
  const w = await world(db);
  const [g, s] = [w.crewGame, w.seat[w.crewGame]];
  await goLive(db, g);
  for (const p of [s.bob, s.dan]) await db.as(w.cat, SCORE, [g, p, "1", 4]);
  await db.sql("INSERT INTO game_results (game_id, player_id, value_kind, position) VALUES ($1, $2, 'rank', 1)", [g, s.bob]);
  await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [g]);
  await db.sql("UPDATE games SET finished_at = now() - interval '1 day' WHERE id = $1", [g]);
  await db.sql("UPDATE score_entries SET submitted_at = now() - interval '2 days', entered_at = now() - interval '2 days'");
  await db.sql("DELETE FROM events");
  const fix = (value: number, label = "1") => `INSERT INTO score_entries (game_id, player_id, unit_label, value, entered_at) VALUES ('${g}', '${s.dan}', '${label}', ${value}, '${now()}')
    ON CONFLICT (game_id, player_id, unit_label) DO UPDATE SET value = EXCLUDED.value, entered_at = EXCLUDED.entered_at`;
  return { w, g, s, fix };
}
const waiting = (db: GuardDb) =>
  db.sql("SELECT payload ->> 'gameId' AS game, round(extract(epoch FROM run_after - now()) / 3600)::int AS hours FROM events WHERE kind = 'game_finish' AND status = 'queued'");
/** As if it all happened this long before it did. */
const earlier = (db: GuardDb, g: string, by: string) =>
  db.sql("UPDATE games SET correction_opened_at = correction_opened_at - $2::interval WHERE id = $1", [g, by]).then(() => db.sql("UPDATE score_entries SET submitted_at = submitted_at - $2::interval WHERE game_id = $1", [g, by]));
interface Claimed { id: number; attempts: number }
/** The worker takes the waiting event, due or not. */
async function take(db: GuardDb): Promise<Claimed> {
  await db.sql("UPDATE events SET run_after = now() - interval '1 second' WHERE kind = 'game_finish' AND status = 'queued'");
  return (await db.service("SELECT id, attempts FROM claim_events(10) WHERE kind = 'game_finish'")).rows[0] as unknown as Claimed;
}
const stepSql = (e: Claimed) => `SELECT game_finish_step(${e.id}, ${e.attempts}) AS step`;
const ask = async (db: GuardDb, e: Claimed) => (await db.service(stepSql(e))).rows[0].step as string;
/** What the worker sends, with Dan the winner now. */
const saveSql = async (db: GuardDb, e: Claimed, g: string, winner: string) =>
  `SELECT finish_game_itself(${e.id}, ${e.attempts}, ${await db.one("SELECT setup_version FROM games WHERE id = $1", [g])}, NULL, '[{"playerId":"${winner}","valueKind":"rank","position":1}]') AS saved`;
const isOpen = (db: GuardDb, g: string) => db.one<boolean>("SELECT corrections_open FROM games WHERE id = $1", [g]);
const winnerOf = (db: GuardDb, g: string) => db.one("SELECT player_id FROM game_results WHERE game_id = $1", [g]);

describe("a correction nobody comes back to", () => {
  rule(
    "144: is looked at a day after its last change, or after it was opened",
    async (db) => {
      const { w, g, s, fix } = await crewGame(db);
      const finishedAt = await db.one("SELECT finished_at FROM games WHERE id = $1", [g]);
      await open(db, w.cat, g);
      expect(await waiting(db), "opening it queues one look").toEqual([{ game: g, hours: 24 }]);
      await earlier(db, g, "23 hours");
      expect(await ask(db, await take(db)), "23 hours on, it waits").toBe("later");
      expect(await waiting(db), "for the rest of the day").toEqual([{ game: g, hours: 1 }]);

      // Nothing was changed: it closes, with the result it had.
      await earlier(db, g, "2 hours");
      expect(await ask(db, await take(db)), "a day on, with nothing changed").toBe("never");
      expect([await isOpen(db, g), await copies(db, g), await winnerOf(db, g)], "it just closes").toEqual([false, 0, s.bob]);

      // Changed 20 hours after it was opened: the day starts again.
      await db.sql("DELETE FROM events");
      await open(db, w.cat, g);
      await earlier(db, g, "20 hours");
      await db.as(w.cat, fix(9));
      expect((await waiting(db)).length, "still one event").toBe(1);
      await earlier(db, g, "5 hours");
      expect(await ask(db, await take(db)), "a change starts the day again").toBe("later");
      await earlier(db, g, "20 hours");
      const due = await take(db);
      expect(await ask(db, due), "a day after the change").toBe("finish");
      expect([await send(db, w.cat, stepSql(due)), await send(db, w.cat, await saveSql(db, due, g, s.dan))], "no login does it").toEqual(["42501", "42501"]);
      expect((await db.service(await saveSql(db, due, g, s.dan))).rows[0].saved, "it is saved").toBe(true);
      expect([await isOpen(db, g), await copies(db, g), await winnerOf(db, g)], "with the new result, and no copy").toEqual([false, 0, s.dan]);
      expect(await db.one("SELECT finished_at FROM games WHERE id = $1", [g]), "and the day it finished doesn't move").toBe(finishedAt);
      expect(await ask(db, due), "then there is nothing left to do").toBe("never");

      // The worker found nothing to save, and the event ended there.
      await open(db, w.cat, g);
      await db.sql("UPDATE events SET status = 'done'");
      expect(await waiting(db)).toEqual([]);
      await db.as(w.cat, fix(3));
      expect(await waiting(db), "the next change starts the day again").toEqual([{ game: g, hours: 24 }]);
      // The settings moved and the scores didn't: the result may be another one.
      await db.sql("UPDATE events SET status = 'done'");
      await db.as(w.cat, `UPDATE games SET corrections_open = false WHERE id = '${g}'`);
      await open(db, w.cat, g);
      await db.as(w.cat, `UPDATE game_players SET handicap_strokes = 5 WHERE id = '${s.dan}'`);
      await earlier(db, g, "25 hours");
      expect(await ask(db, await take(db)), "changed settings are a change").toBe("finish");
    },
    [
      { name: "opening queues nothing", mutate: breakFunction("private.correction_copy()", "PERFORM private.queue_finish(NEW.id, now() + interval '1 day');", "NULL;"), fails: "opening it queues one look" },
      { name: "it doesn't wait", mutate: breakFunction(DUE, "interval '1 day'", "interval '0'"), fails: "23 hours on" },
      { name: "never", mutate: breakFunction(DUE, "(g.status = 'complete' AND g.corrections_open AND private.keeps_copy(g))", "false"), fails: "23 hours on" },
      { name: "nothing changed is saved like a change", mutate: breakFunction(STEP, "IF FOUND THEN RETURN 'never'; END IF;", ""), fails: "a day on, with nothing changed" },
      { name: "by when it was opened alone", mutate: breakFunction(DUE, "GREATEST(g.correction_opened_at, private.last_scored(g.id))", "g.correction_opened_at"), fails: "a change starts the day again" },
      { name: "by the last score alone", mutate: breakFunction(DUE, "GREATEST(g.correction_opened_at, private.last_scored(g.id))", "private.last_scored(g.id)"), fails: "23 hours on" },
      { name: "a change is closed as if there were none", mutate: breakFunction(STEP, "private.scores_key(g.id) = c.scores_key", "true"), fails: "a day after the change" },
      { name: "so are changed settings", mutate: breakFunction(STEP, "private.result_basis(g.id) = c.basis", "true"), fails: "changed settings are a change" },
      { name: "a login may", mutate: run(`GRANT EXECUTE ON FUNCTION ${ITSELF} TO authenticated`), fails: "no login does it" },
      { name: "it finishes on another day", mutate: breakFunction("finish_game(uuid,integer,text,jsonb,jsonb)", "SET status = 'complete', corrections_open = false", "SET status = 'complete', corrections_open = false, finished_at = now()"), fails: "the day it finished doesn't move" },
      { name: "a change after that queues nothing", mutate: breakFunction("private.call_off_ask()", "AND x.status = 'complete' AND x.corrections_open", "AND false"), fails: "the next change starts the day again" },
    ],
  );

  rule(
    "145: a change that arrives as it is saved is never left out of the result",
    async (db) => {
      const { w, g, s, fix } = await crewGame(db);
      const due = async () => {
        await db.sql("UPDATE events SET status = 'done' WHERE status = 'claimed'"); // the last look has ended
        await open(db, w.cat, g);
        await db.as(w.cat, fix(9));
        await earlier(db, g, "25 hours");
        return take(db);
      };
      // Between the worker's read and its save.
      const e = await due();
      expect(await ask(db, e)).toBe("finish");
      await db.as(w.cat, fix(2));
      expect((await db.service(await saveSql(db, e, g, s.bob))).rows[0].saved, "one that landed since puts it off").toBe(false);
      expect([await isOpen(db, g), await ask(db, e)], "for another day").toEqual([true, "later"]);

      // At the same moment, the change first: the save waits for it, and is put off.
      await db.as(w.cat, `UPDATE games SET corrections_open = false WHERE id = '${g}'`);
      const e2 = await due();
      expect(await db.together([w.cat, fix(3)], ["worker", await saveSql(db, e2, g, s.bob)])).toEqual(["accepted", "accepted"]);
      expect([await isOpen(db, g), await winnerOf(db, g)], "a change, and the save behind it").toEqual([true, s.bob]);
      // The save first: the change is refused, as it is when a person saves, so the scores and the result agree.
      await db.as(w.cat, `UPDATE games SET corrections_open = false WHERE id = '${g}'`);
      const e3 = await due();
      expect(await db.together(["worker", await saveSql(db, e3, g, s.dan)], [w.cat, fix(1)]), "the save, and a change behind it").toEqual(["accepted", "42501"]);
      expect([await isOpen(db, g), await db.one("SELECT value FROM score_entries WHERE player_id = $1", [s.dan])], "the saved one stands").toEqual([false, 9]);

      // The same for one that would just close.
      await db.sql("DELETE FROM events");
      await open(db, w.cat, g);
      await earlier(db, g, "25 hours");
      const e4 = await take(db);
      expect(await db.together([w.cat, fix(7)], ["worker", stepSql(e4)])).toEqual(["accepted", "accepted"]);
      expect(await isOpen(db, g), "a change, and the close behind it").toBe(true);
    },
    [
      { name: "the save doesn't look again", mutate: breakFunction(ITSELF, "IF (private.finish_due(v_game, p_round_in) <= now()) IS NOT TRUE THEN RETURN false; END IF;", ""), fails: "one that landed since" },
      { name: "the save doesn't wait", mutate: breakFunction(ITSELF, "PERFORM 1 FROM public.games g WHERE g.id = v_game FOR UPDATE;", ""), fails: "a change, and the save behind it" },
      { name: "a change doesn't look again", mutate: run("DROP TRIGGER entry_still_open ON score_entries"), fails: "the save, and a change behind it" },
      { name: "the close doesn't wait", mutate: breakFunction(STEP, "PERFORM 1 FROM public.games g WHERE g.id = v_game FOR UPDATE;", ""), fails: "a change, and the close behind it" },
    ],
  );

  rule(
    "146: not a competition's or a pick'em, and one that was open before gets its day from the push",
    async (db) => {
      const { w, g, s, fix } = await crewGame(db);
      const pick = await newGame(db, w.bob, { crew_id: w.crew, game_type_id: "gtt_pickem" });
      for (const [game, what] of [[w.compGame, "a competition's"], [pick, "a pick'em"]]) {
        await goLive(db, game);
        await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [game]);
        await db.sql("DELETE FROM events");
        await open(db, w.bob, game);
        expect(await waiting(db), `${what} waits for a person`).toEqual([]);
        if (game === w.compGame) await db.as(w.bob, SCORE, [game, w.seat[game].cat, "1", 4]);
        expect(await waiting(db), `${what}, changed too`).toEqual([]);
        await earlier(db, game, "25 hours");
        await db.sql("SELECT private.queue_finish($1, now())", [game]);
        expect(await ask(db, await take(db)), `${what}, if one is queued all the same`).toBe("never");
        await db.sql("DELETE FROM events");
      }

      // Open since before the migration: no copy and no time. Running it again is safe, and finds it.
      await db.sql("ALTER TABLE games DISABLE TRIGGER correction_copy");
      await open(db, w.cat, g);
      await db.sql("ALTER TABLE games ENABLE TRIGGER correction_copy");
      const text = readMigrations().find((m) => m.name.includes("_017_"))!.sql;
      const migration = edited(text);
      edited = (t) => t;
      await db.sql(migration);
      expect(await waiting(db), "an open one is queued by the migration").toEqual([{ game: g, hours: 24 }]);
      await earlier(db, g, "23 hours");
      expect(await ask(db, await take(db)), "its day runs from then").toBe("later");
      await db.as(w.cat, fix(9));
      await earlier(db, g, "25 hours");
      const e = await take(db);
      expect(await ask(db, e), "with no copy, it is saved").toBe("finish");
      expect((await db.service(await saveSql(db, e, g, s.dan))).rows[0].saved).toBe(true);
    },
    [
      { name: "a competition's too", mutate: breakFunction("private.correction_copy()", "IF NEW.competition_id IS NULL THEN PERFORM", "IF true THEN PERFORM"), fails: "a competition's waits for a person" },
      { name: "a competition's, once changed", mutate: breakFunction("private.call_off_ask()", "AND x.competition_id IS NULL AND private.keeps_copy(x)", "AND private.keeps_copy(x)"), fails: "a competition's, changed too" },
      { name: "a competition's, if queued", mutate: breakFunction(DUE, "AND g.competition_id IS NULL", ""), fails: "a competition's, if one is queued" },
      { name: "a pick'em, if queued", mutate: breakFunction(DUE, "AND private.keeps_copy(g)", ""), fails: "a pick'em, if one is queued" },
      { name: "the open ones are forgotten", mutate: async () => void (edited = (t) => t.replace(/SELECT private\.queue_finish\(g\.id[\s\S]*?;/, "")), fails: "queued by the migration" },
      { name: "with no time of their own", mutate: async () => void (edited = (t) => t.replace(/UPDATE public\.games SET correction_opened_at = now\(\)[\s\S]*?;/, "")), fails: "its day runs from then" },
    ],
  );
});

describe("the name of a finished game", () => {
  rule(
    "147: whoever runs it changes it, finished or being corrected, and nobody else",
    async (db) => {
      const { w, g } = await crewGame(db);
      const name = () => db.one("SELECT name FROM games WHERE id = $1", [g]);
      for (const when of ["finished", "being corrected"]) {
        if (when !== "finished") await open(db, w.cat, g);
        expect(await rename(db, w.cat, g, when), `${when}: whoever runs it`).toBe("accepted");
        expect(await name(), `${when}: it has the new name`).toBe(when);
        for (const by of [w.dan, w.eve]) expect(await rename(db, by, g, "Theirs"), `${when}: not a player, nor an outsider`).toBe("42501");
        expect(await changed(db.as(w.dan, "UPDATE games SET name = 'Theirs' WHERE id = $1", [g])), `${when}: nor directly`).toBe(0);
        expect(await name()).toBe(when);
      }
    },
    [
      { name: "a finished game's name is locked", mutate: breakFunction("private.game_lock()", "(NEW.config, NEW.modifiers, NEW.bracket_config) IS DISTINCT FROM (OLD.config, OLD.modifiers, OLD.bracket_config)", "(NEW.name, NEW.config) IS DISTINCT FROM (OLD.name, OLD.config)"), fails: "finished: whoever runs it" },
      { name: "anyone saves it", mutate: run("ALTER FUNCTION save_game_setup(uuid, integer, jsonb) SECURITY DEFINER"), fails: "not a player" },
      { name: "a player who sees it may", mutate: run("ALTER POLICY games_update ON games USING (id IN (SELECT private.visible_game_ids())) WITH CHECK (true)"), fails: "not a player" },
    ],
  );
});

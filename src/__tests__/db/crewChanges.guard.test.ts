import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, newGame, SCORE, world, type World } from "./world";

/** Section 16, rows 148 to 153: a crew's settings, archiving and deleting (P3-03, P3-06, migration 018). */

const TOLD = "private.broadcast_crew()";
const NOW = "public.delete_crew_now(uuid)";

const set = (db: GuardDb, l: Login, crew: string, what: string) => db.as(l, `UPDATE crews SET ${what} WHERE id = $1`, [crew]);
const crewNow = async (db: GuardDb, crew: string) =>
  (await db.sql("SELECT name, color, mark, archived_at IS NOT NULL AS archived, deleted_at IS NOT NULL AS deleted FROM crews WHERE id = $1", [crew]))[0];

/** Who heard about the crew since the last look, one entry for each message, and what the messages said. */
async function told(db: GuardDb): Promise<{ who: string[]; said: Record<string, unknown>[] }> {
  const rows = await db.sql<{ topic: string; payload: Record<string, unknown> }>("SELECT topic, payload FROM realtime.messages WHERE payload ->> 'kind' = 'crew' ORDER BY topic");
  await db.sql("DELETE FROM realtime.messages");
  const said = new Map(rows.map((r) => {
    const { id: _, ...payload } = r.payload; // Realtime adds an id of its own.
    return [JSON.stringify(payload), payload];
  }));
  return { who: rows.map((r) => r.topic).sort(), said: [...said.values()] };
}
const topics = (...logins: Login[]) => logins.map((l) => `account:${l.id}`).sort();
const everyone = (w: World) => topics(w.ann, w.bob, w.cat, w.dan, w.fay, w.gus);

describe("a crew's settings, archiving and deleting", () => {
  rule(
    "148: only an admin changes a crew, archives it, deletes it, and brings it back",
    async (db) => {
      const w = await world(db);
      const steps: [string, string, Record<string, unknown>][] = [
        ["renames", "name = 'Hers'", { name: "Hers" }],
        ["recolors", "color = 'ochre'", { color: "ochre" }],
        ["changes the icon", "mark = 'home'", { mark: "home" }],
        ["archives", "archived_at = now()", { archived: true }],
        ["brings back", "archived_at = NULL", { archived: false }],
        ["deletes", "deleted_at = now()", { deleted: true }],
        ["restores", "deleted_at = NULL", { deleted: false }],
      ];
      for (const [what, sql, after] of steps) {
        const before = await crewNow(db, w.crew);
        for (const l of [w.dan, w.eve]) expect(await changed(set(db, l, w.crew, sql)), `${l.name} ${what}: no`).toBe(0);
        expect(await refusal(db.anon(`UPDATE crews SET ${sql} WHERE id = $1`, [w.crew])), `signed out ${what}: no`).toBe("42501");
        expect(await crewNow(db, w.crew)).toEqual(before);
        expect(await changed(set(db, w.fay, w.crew, sql)), `any admin ${what}`).toBe(1);
        expect(await crewNow(db, w.crew)).toEqual({ ...before, ...after });
      }
    },
    [
      { name: "any member", mutate: run("ALTER POLICY crews_update ON crews USING (id IN (SELECT private.my_crew_ids())) WITH CHECK (true)"), fails: "Dan renames: no" },
      { name: "anyone who can name it", mutate: run("ALTER POLICY crews_select ON crews USING (true)", "ALTER POLICY crews_update ON crews USING (NOT id IN (SELECT private.my_crew_ids()) OR private.is_crew_admin(id)) WITH CHECK (true)"), fails: "Eve renames: no" },
      { name: "nobody restores", mutate: run("ALTER POLICY crews_update ON crews USING (private.is_crew_admin(id) AND deleted_at IS NULL) WITH CHECK (true)"), fails: "any admin restores" },
    ],
  );

  rule(
    "149: everyone in the crew is told of a change, once, and nobody else",
    async (db) => {
      const w = await world(db);
      const sam = await db.login("Sam");
      await db.sql("INSERT INTO people (crew_id, account_id, name, state) VALUES ($1, $2, 'Sam', 'suggested')", [w.crew, sam.id]);
      await told(db);
      const look = { kind: "crew", crewId: w.crew, name: "The Crew", color: "default", mark: "pmdf", archivedAt: null, deletedAt: null, gone: false };
      const does = async (sql: string) => {
        await set(db, w.ann, w.crew, sql);
        return told(db);
      };
      expect(await does("name = 'Hers'"), "a name: each member, not the invited, the suggested or an outsider").toEqual({ who: everyone(w), said: [{ ...look, name: "Hers" }] });
      expect((await does("color = 'ochre'")).said, "a color").toEqual([{ ...look, name: "Hers", color: "ochre" }]);
      expect((await does("mark = 'home'")).said, "an icon").toEqual([{ ...look, name: "Hers", color: "ochre", mark: "home" }]);
      expect((await does("name = 'Hers', color = 'ochre', mark = 'home'")).who, "the same again tells nobody").toEqual([]);
      for (const [what, on, off, key] of [["archived", "archived_at = now()", "archived_at = NULL", "archivedAt"], ["deleted", "deleted_at = now()", "deleted_at = NULL", "deletedAt"]]) {
        const [ended, back] = [await does(on), await does(off)];
        expect([ended.who, back.who], `${what} and back: everyone, both times`).toEqual([everyone(w), everyone(w)]);
        expect([ended.said.map((s) => s[key] !== null), back.said.map((s) => s[key] !== null)], `${what}, and not`).toEqual([[true], [false]]);
      }

      await db.as(w.ann, "SELECT remove_person($1)", [w.p.dan]);
      expect((await does("name = 'Theirs'")).who, "someone who left hears nothing").toEqual(everyone(w).filter((t) => t !== `account:${w.dan.id}`));

      await does("deleted_at = now()");
      await db.as(w.ann, "SELECT delete_crew_now($1)", [w.crew]);
      const last = await told(db);
      expect([last.who, last.said.map((s) => s.gone)], "gone for good: only the admins, who could still see it").toEqual([topics(w.ann, w.fay), [true]]);
    },
    [
      { name: "tell nobody", mutate: run("DROP TRIGGER live ON crews"), fails: "a name: each member" },
      { name: "tell the suggested", mutate: breakFunction(TOLD, "p.state = 'member' AND ", ""), fails: "a name: each member" },
      { name: "don't watch the color", mutate: run("DROP TRIGGER live ON crews", "CREATE TRIGGER live AFTER UPDATE OF name, mark, archived_at, deleted_at ON crews FOR EACH ROW EXECUTE FUNCTION private.broadcast_crew()"), fails: "a color" },
      { name: "a save that changes nothing", mutate: run("DROP TRIGGER live ON crews", "CREATE TRIGGER live AFTER UPDATE ON crews FOR EACH ROW EXECUTE FUNCTION private.broadcast_crew()"), fails: "the same again tells nobody" },
      { name: "don't watch archiving", mutate: run("DROP TRIGGER live ON crews", "CREATE TRIGGER live AFTER UPDATE ON crews FOR EACH ROW WHEN ((OLD.name, OLD.color, OLD.mark, OLD.deleted_at) IS DISTINCT FROM (NEW.name, NEW.color, NEW.mark, NEW.deleted_at)) EXECUTE FUNCTION private.broadcast_crew()"), fails: "archived and back" },
      { name: "a crew that's gone says nothing", mutate: run("DROP TRIGGER live_gone ON crews"), fails: "gone for good" },
      { name: "a deleted crew's members hear it go", mutate: breakFunction(TOLD, " OR p.role = 'admin'", " OR true"), fails: "gone for good" },
    ],
  );

  rule(
    "150: an archived crew takes nobody new, and starts nothing",
    async (db) => {
      const w = await world(db);
      const token = await db.oneAs<string>(w.ann, "SELECT person_invite($1)", [w.p.ivy]);
      const [sue, tom] = [await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sue', 'sue@guard.test')", [w.crew]), await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Tom', 'tom@guard.test')", [w.crew])];
      const ivy = await db.login("Ivy");
      const preview = async () => (await db.anon("SELECT status FROM invite_preview($1)", [token])).rows[0].status;
      const link = () => refusal(db.as(w.ann, "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link')", [w.crew]));
      const join = () => refusal(db.as(ivy, "SELECT accept_invite($1)", [token]));
      const approve = (l: Login, p: string, yes = true) => refusal(db.as(l, "SELECT review_suggested($1, $2)", [p, yes]));
      const isIn = () => db.one("SELECT count(*) FROM people WHERE crew_id = $1 AND account_id = $2", [w.crew, ivy.id]);

      await set(db, w.ann, w.crew, "archived_at = now()");
      expect(await preview(), "its invite says so").toBe("not_valid");
      expect([await join(), await isIn()], "a personal invite lets nobody in").toEqual(["55000 invite_not_valid", 0]);
      expect(await approve(w.ann, sue), "nobody suggested is let in").toBe("55000 crew_ended");
      expect(await approve(w.dan, sue), "a member is only told no").toBe("42501");
      expect(await approve(w.ann, tom, false), "declining works").toBe("accepted");
      expect(await link(), "no new link").toBe("42501");
      expect(await refusal(db.as(w.ann, "SELECT add_person($1, 'New', 'new@guard.test')", [w.crew])), "nobody is added").toBe("42501");
      expect(await refusal(db.as(w.dan, "SELECT suggest_person($1, 'New', 'new@guard.test')", [w.crew])), "or suggested").toBe("42501");
      expect(await refusal(newGame(db, w.ann, { crew_id: w.crew })), "no new game").toBe("42501");
      expect(await refusal(db.as(w.cat, "SELECT put_game_in_crew($1, $2)", [w.ownGame, w.crew])), "no game put in it").toBe("42501");

      await set(db, w.ann, w.crew, "archived_at = NULL");
      expect([await preview(), await link(), await approve(w.ann, sue), await join(), await isIn()], "brought back, all of it works").toEqual(["ok", "accepted", "accepted", "accepted", 1]);
    },
    [
      { name: "the invite looks fine", mutate: breakFunction("public.invite_preview(uuid)", " OR c.archived_at IS NOT NULL", ""), fails: "its invite says so" },
      { name: "an invite lets them in", mutate: breakFunction("public.accept_invite(uuid)", " OR c.archived_at IS NOT NULL", ""), fails: "a personal invite lets nobody in" },
      { name: "approving lets them in", mutate: breakFunction("public.review_suggested(uuid,boolean)", "p.crew_id NOT IN (SELECT private.my_active_crew_ids())", "false"), fails: "nobody suggested is let in" },
      { name: "a link can be made", mutate: run("ALTER POLICY invites_insert ON invites WITH CHECK (private.is_crew_admin(crew_id))"), fails: "no new link" },
    ],
  );

  rule(
    "151: what was on in an archived crew is played to the end, and stops in a deleted one",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.crewGame);
      const enter = (hole: string) => refusal(db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, hole, 4]));
      await set(db, w.ann, w.crew, "archived_at = now()");
      expect(await enter("1"), "archived: a score is saved").toBe("accepted");
      await db.sql("UPDATE games SET status = 'complete', finished_at = now() WHERE id = $1", [w.crewGame]);
      expect(await changed(db.as(w.cat, "UPDATE games SET corrections_open = true WHERE id = $1", [w.crewGame])), "archived: a finished one is corrected").toBe(1);
      expect(await enter("2"), "archived: a correction is saved").toBe("accepted");
      await set(db, w.ann, w.crew, "deleted_at = now()");
      expect(await enter("3"), "deleted: no score is").toBe("42501");
      await set(db, w.ann, w.crew, "deleted_at = NULL");
      expect(await crewNow(db, w.crew), "restored, it's archived as it was").toMatchObject({ archived: true, deleted: false });
      expect(await enter("3"), "and scored again").toBe("accepted");
    },
    [
      { name: "archiving stops scoring", mutate: breakFunction("private.my_people()", "AND c.deleted_at IS NULL", "AND c.deleted_at IS NULL AND c.archived_at IS NULL"), fails: "archived: a score is saved" },
      { name: "deleting doesn't", mutate: breakFunction("private.my_people()", "AND c.deleted_at IS NULL", ""), fails: "deleted: no score is" },
    ],
  );

  rule(
    "152: an archived or deleted crew keeps its look, and its dates are the database's",
    async (db) => {
      const w = await world(db);
      const looks = ["name = 'Hers'", "color = 'ochre'", "mark = 'home'"];
      for (const end of ["archived_at", "deleted_at"]) {
        await set(db, w.ann, w.crew, `${end} = '2020-01-01'`);
        expect(await db.one(`SELECT ${end} > now() - interval '1 minute' FROM crews WHERE id = $1`, [w.crew]), `${end}: a client's date is replaced by now`).toBe(true);
        const day = await db.one(`SELECT ${end} FROM crews WHERE id = $1`, [w.crew]);
        await set(db, w.ann, w.crew, `${end} = now()`);
        expect(await db.one(`SELECT ${end} FROM crews WHERE id = $1`, [w.crew]), `${end}: said twice, the first day stays`).toBe(day);
        for (const look of looks) expect(await refusal(set(db, w.ann, w.crew, look)), `${end}: ${look} is refused`).toBe("55000 crew_ended");
        expect(await changed(set(db, w.dan, w.crew, looks[0])), `${end}: a member learns nothing`).toBe(0);
        await set(db, w.ann, w.crew, `${end} = NULL`);
      }
      for (const look of looks) expect(await refusal(set(db, w.ann, w.crew, look)), "brought back, it changes again").toBe("accepted");
    },
    [
      { name: "an archived one is renamed", mutate: breakFunction("private.crew_keeps_its_look()", "OLD.archived_at IS NOT NULL OR ", ""), fails: "archived_at: name" },
      { name: "a deleted one is", mutate: breakFunction("private.crew_keeps_its_look()", " OR OLD.deleted_at IS NOT NULL", ""), fails: "deleted_at: name" },
      { name: "only the name is kept", mutate: breakFunction("private.crew_keeps_its_look()", "(NEW.name, NEW.color, NEW.mark) IS DISTINCT FROM (OLD.name, OLD.color, OLD.mark)", "NEW.name IS DISTINCT FROM OLD.name"), fails: "archived_at: color" },
      { name: "the client's date stands", mutate: noop("private.crew_archive_stamp()"), fails: "archived_at: a client's date" },
      { name: "the day moves", mutate: breakFunction("private.crew_archive_stamp()", "COALESCE(OLD.archived_at, now())", "clock_timestamp()"), fails: "archived_at: said twice" },
    ],
  );

  rule(
    "153: Delete everything now is an admin's, for a crew that is deleted already",
    async (db) => {
      const w = await world(db);
      const now = (l: Login) => refusal(db.as(l, "SELECT delete_crew_now($1)", [w.crew]));
      const left = () => db.one("SELECT (SELECT count(*) FROM crews WHERE id = $1) + (SELECT count(*) FROM games WHERE crew_id = $1) + (SELECT count(*) FROM people WHERE crew_id = $1)", [w.crew]);
      const all = await left();
      expect(await now(w.ann), "not one that's on").toBe("55000 crew_not_deleted");
      await set(db, w.ann, w.crew, "archived_at = now()");
      expect(await now(w.ann), "nor an archived one").toBe("55000 crew_not_deleted");
      await set(db, w.ann, w.crew, "deleted_at = now()");
      expect([await now(w.dan), await now(w.eve)], "a member or an outsider doesn't").toEqual(["42501", "42501"]);
      expect(await left(), "nothing has gone").toBe(all);

      // Another admin restores it at the same moment, and is first.
      const [first, second] = await db.together([w.fay, `UPDATE crews SET deleted_at = NULL WHERE id = '${w.crew}'`], [w.ann, `SELECT delete_crew_now('${w.crew}')`]);
      expect([first, second], "restored a moment before, it stays").toEqual(["accepted", "55000 crew_not_deleted"]);
      expect(await left()).toBe(all);

      await set(db, w.ann, w.crew, "deleted_at = now()");
      expect(await now(w.fay), "any admin does").toBe("accepted");
      expect(await left(), "and all of it goes").toBe(0);
      expect(await db.one("SELECT count(*) FROM games WHERE id = $1", [w.ownGame]), "a player's own games don't").toBe(1);
    },
    [
      { name: "any crew", mutate: breakFunction(NOW, " AND c.deleted_at IS NOT NULL", ""), fails: "not one that's on" },
      { name: "anyone", mutate: breakFunction(NOW, "IF NOT private.is_crew_admin(p_crew_id) THEN", "IF false THEN"), fails: "a member or an outsider doesn't" },
      { name: "don't hold it", mutate: breakFunction(NOW, " FOR UPDATE", ""), fails: "restored a moment before" },
    ],
  );
});

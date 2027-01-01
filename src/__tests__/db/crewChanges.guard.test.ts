import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, newGame, SCORE, seat, world, type World } from "./world";

/** Section 16, rows 148 to 159: a crew's settings, archiving and deleting (P3-03, P3-06, migration 018). */

const TOLD = "private.broadcast_crew()";
const NOW = "public.delete_crew_now(uuid)";
const PURGE = "public.purge_crew(uuid)";
const QUEUE = "PERFORM private.enqueue('crew_purge', jsonb_build_object('crewId', p_crew_id), p_crew_id::text || ':now');";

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

/** One call of the worker's. */
const purge = async (db: GuardDb, crew: string) => (await db.service("SELECT purge_crew($1) AS done", [crew])).rows[0].done;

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
      expect([last.who, last.said.map((s) => s.gone)], "gone for good: all of them, or a screen goes on saying an admin can bring it back").toEqual([everyone(w).filter((t) => t !== `account:${w.dan.id}`), [true]]);
    },
    [
      { name: "tell nobody", mutate: run("DROP TRIGGER live ON crews"), fails: "a name: each member" },
      { name: "tell the suggested", mutate: breakFunction(TOLD, "p.state = 'member' AND ", ""), fails: "a name: each member" },
      { name: "don't watch the color", mutate: run("DROP TRIGGER live ON crews", "CREATE TRIGGER live AFTER UPDATE OF name, mark, archived_at, deleted_at ON crews FOR EACH ROW EXECUTE FUNCTION private.broadcast_crew()"), fails: "a color" },
      { name: "a save that changes nothing", mutate: run("DROP TRIGGER live ON crews", "CREATE TRIGGER live AFTER UPDATE ON crews FOR EACH ROW EXECUTE FUNCTION private.broadcast_crew()"), fails: "the same again tells nobody" },
      { name: "don't watch archiving", mutate: run("DROP TRIGGER live ON crews", "CREATE TRIGGER live AFTER UPDATE ON crews FOR EACH ROW WHEN ((OLD.name, OLD.color, OLD.mark, OLD.deleted_at) IS DISTINCT FROM (NEW.name, NEW.color, NEW.mark, NEW.deleted_at)) EXECUTE FUNCTION private.broadcast_crew()"), fails: "archived and back" },
      { name: "only its admins hear it go", mutate: breakFunction(TOLD, "p.account_id IS NOT NULL", "p.account_id IS NOT NULL AND (p.role = 'admin' OR NOT private.crew_is_gone(NEW.deleted_at))"), fails: "gone for good" },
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
      { name: "approving lets them in", mutate: breakFunction("public.review_suggested(uuid,boolean,uuid)", "p.crew_id NOT IN (SELECT private.my_active_crew_ids())", "false"), fails: "nobody suggested is let in" },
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
      await told(db);
      expect(await now(w.fay), "any admin does").toBe("accepted");
      const sees = async (l: Login) => (await db.rowsAs(l, "SELECT id FROM crews WHERE id = $1", [w.crew])).length;
      expect([await sees(w.fay), await changed(set(db, w.fay, w.crew, "deleted_at = NULL"))], "at once, its admins neither see it nor bring it back").toEqual([0, 0]);
      expect(await now(w.ann), "asked twice, it's done").toBe("accepted");
      expect(await db.one("SELECT count(*) FROM events WHERE kind = 'crew_purge' AND status = 'queued' AND run_after <= now()"), "one purge, due now").toBe(1);
      expect(await db.one("SELECT count(*) FROM private.signals"), "no signal is left on").toBe(0);
      await purge(db, w.crew);
      expect(await left(), "and all of it goes").toBe(0);
      expect(await db.one("SELECT count(*) FROM games WHERE id = $1", [w.ownGame]), "a player's own games don't").toBe(1);
    },
    [
      { name: "any crew", mutate: breakFunction(NOW, "IF v_deleted IS NULL THEN", "IF false THEN"), fails: "not one that's on" },
      { name: "anyone", mutate: breakFunction(NOW, "IF NOT private.is_crew_admin(p_crew_id) THEN", "IF false THEN"), fails: "a member or an outsider doesn't" },
      { name: "its admins still see it", mutate: run("ALTER POLICY crews_select ON crews USING (id IN (SELECT private.my_crew_ids()) OR private.is_crew_admin(id))"), fails: "at once, its admins" },
      { name: "nothing is queued", mutate: breakFunction(NOW, "PERFORM private.enqueue('crew_purge', jsonb_build_object('crewId', p_crew_id), p_crew_id::text || ':now');", ""), fails: "one purge, due now" },
      { name: "the signal stays on", mutate: breakFunction(NOW, "PERFORM private.signal_off('ending_crew', p_crew_id);", ""), fails: "no signal is left on" },
      { name: "don't hold it", mutate: breakFunction(NOW, " FOR UPDATE", ""), fails: "restored a moment before" },
    ],
  );

  /** The crew with `n` games, as if it had been deleted `ago`. No client can set that date. */
  const deletedCrew = async (db: GuardDb, n: number, ago: string) => {
    const w = await world(db);
    await db.sql("INSERT INTO games (crew_id, game_type_id, name) SELECT $1, 'gtt_stroke_play', 'G' || n FROM generate_series(1, $2::int) n", [w.crew, n - (await left(db, w.crew))]);
    await set(db, w.ann, w.crew, "deleted_at = now()");
    await db.sql("SET session_replication_role = replica");
    await db.sql(`UPDATE crews SET deleted_at = clock_timestamp() - interval '30 days' - interval '${ago}' WHERE id = $1`, [w.crew]);
    await db.sql("SET session_replication_role = origin");
    await db.sql("UPDATE events SET run_after = now() WHERE kind = 'crew_purge'");
    return w;
  };
  const left = (db: GuardDb, crew: string) => db.one<number>("SELECT count(*) FROM games WHERE crew_id = $1", [crew]);
  const crews = (db: GuardDb, crew: string) => db.one<number>("SELECT count(*) FROM crews WHERE id = $1", [crew]);
  /** Purges that will still happen: waiting, or held by a run. */
  const coming = (db: GuardDb) => db.one<number>("SELECT count(*) FROM events WHERE kind = 'crew_purge' AND status IN ('queued', 'claimed')");
  type Claimed = { id: number; attempts: number; status: string };
  const claim = async (db: GuardDb) => (await db.service("SELECT * FROM claim_events(50)")).rows.filter((e) => e.kind === "crew_purge") as unknown as Claimed[];
  const finish = (db: GuardDb, e: Claimed, error: string | null = null) => db.service("SELECT finish_event($1, $2, $3)", [e.id, e.attempts, error]);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  rule(
    "155: a large crew goes 200 games at a time",
    async (db) => {
      const w = await deletedCrew(db, 450, "-1 day");
      expect([await purge(db, w.crew), await left(db, w.crew)], "within its 30 days, nothing goes").toEqual([false, 450]);
      await db.sql("DELETE FROM events");
      await db.as(w.ann, "SELECT delete_crew_now($1)", [w.crew]);
      for (const still of [250, 50, 0]) {
        const events = await claim(db);
        expect(events.length, "one call at a time").toBe(1);
        expect(await purge(db, w.crew)).toBe(true);
        await finish(db, events[0]);
        expect([await left(db, w.crew), await crews(db, w.crew), await coming(db)], `${still} left`).toEqual([still, still ? 1 : 0, still ? 1 : 0]);
      }
      expect(await db.one("SELECT count(*) FROM people WHERE crew_id = $1", [w.crew]), "its people go with it").toBe(0);
      expect(await purge(db, w.crew), "a crew that isn't there is no trouble").toBe(false);
    },
    [
      { name: "all in one go", mutate: breakFunction(PURGE, " LIMIT 200", ""), fails: "250 left" },
      { name: "it stops after the first", mutate: breakFunction(PURGE, QUEUE, "NULL;"), fails: "250 left" },
      { name: "a crew on its first day", mutate: breakFunction(PURGE, "private.crew_is_gone(c.deleted_at)", "c.deleted_at IS NOT NULL"), fails: "within its 30 days" },
    ],
  );

  rule(
    "156: nobody brings back a crew once a purge has started on it",
    async (db) => {
      const w = await deletedCrew(db, 250, "1 minute");
      const back = "UPDATE crews SET deleted_at = NULL WHERE id = $1";
      expect(await changed(db.as(w.ann, back, [w.crew])), "its 30 days are over, purged yet or not").toBe(0);
      expect(await purge(db, w.crew)).toBe(true);
      expect([await left(db, w.crew), await changed(db.as(w.ann, back, [w.crew]))], "half gone: no admin does").toEqual([50, 0]);
      expect(await refusal(db.service(back, [w.crew])), "nor our server").toBe("55000 crew_gone");

      // A Restore that began in the crew's last second, before or after the purge that is due a moment later.
      const lastSecond = async (first: "restore" | "purge") => {
        await db.sql("SET session_replication_role = replica");
        await db.sql("UPDATE crews SET deleted_at = clock_timestamp() - interval '30 days' + interval '1 second' WHERE id = $1", [w.crew]);
        await db.sql("SET session_replication_role = origin");
        await db.sql("BEGIN");
        await db.sql("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: w.ann.id, role: "authenticated" })]);
        await db.sql("SET LOCAL ROLE authenticated");
        const restore = () => refusal(db.sql(back, [w.crew]));
        const early = first === "restore" ? await restore() : null;
        await wait(1_100);
        return db.fresh(async (worker) => {
          const purged = purge(worker, w.crew);
          if (first === "purge") await purged;
          else await Promise.race([purged, wait(300)]);
          const late = early ?? (await restore());
          await db.sql(late === "accepted" ? "COMMIT" : "ROLLBACK");
          return [late, await purged];
        });
      };
      await db.sql("INSERT INTO games (crew_id, game_type_id, name) SELECT $1, 'gtt_stroke_play', 'More' FROM generate_series(1, 200)", [w.crew]);
      expect([...(await lastSecond("purge")), await left(db, w.crew)], "the purge is first: refused").toEqual(["55000 crew_gone", true, 50]);
      expect([...(await lastSecond("restore")), await left(db, w.crew)], "the restore is first: every game is still there").toEqual(["accepted", false, 50]);
      expect(await db.one("SELECT deleted_at IS NULL FROM crews WHERE id = $1", [w.crew])).toBe(true);
    },
    [
      { name: "for as long as it's there", mutate: run("ALTER POLICY crews_update ON crews USING (private.is_crew_admin(id))", "ALTER POLICY crews_select ON crews USING (private.is_crew_admin(id))", "ALTER TABLE crews DISABLE TRIGGER delete_stamp"), fails: "its 30 days are over" },
      { name: "only the policy says so", mutate: breakFunction("private.crew_delete_stamp()", "NEW.deleted_at IS NULL AND OLD.deleted_at <=", "false AND OLD.deleted_at <="), fails: "nor our server" },
      { name: "as of when the request began", mutate: breakFunction("private.crew_delete_stamp()", "clock_timestamp()", "now()"), fails: "the purge is first" },
      { name: "the purge doesn't wait", mutate: breakFunction(PURGE, " FOR UPDATE", ""), fails: "the restore is first" },
    ],
  );

  rule(
    "157: a purge that is cut off carries on, and one is always coming until the crew is gone",
    async (db) => {
      const w = await deletedCrew(db, 450, "1 minute");
      const now = async () => [await left(db, w.crew), await coming(db)];
      const [first] = await claim(db);
      // The call is stopped: a timeout, or the connection goes.
      await expect(db.service([`SELECT purge_crew('${w.crew}')`, "SELECT 1 / 0"])).rejects.toThrow("division");
      expect(await now(), "stopped halfway: nothing went").toEqual([450, 1]);
      await finish(db, first, "canceling statement due to statement timeout");
      expect(await now(), "and it goes again").toEqual([450, 1]);

      // The run ends after the call and before it can say so, as a deploy would end it.
      await db.sql("UPDATE events SET run_after = now()");
      await claim(db);
      await purge(db, w.crew);
      expect(await now(), "a run that ended early: the next call waits beside it").toEqual([250, 2]);
      expect((await claim(db)).length, "while it may still be working, nobody takes over").toBe(1);
      const [next] = await db.sql<Claimed & Record<string, unknown>>("SELECT * FROM events WHERE kind = 'crew_purge' AND status = 'claimed' ORDER BY id DESC LIMIT 1");
      await db.sql("UPDATE events SET status = 'queued', attempts = 0 WHERE id = $1", [next.id]);
      await db.sql("UPDATE events SET claimed_at = now() - interval '6 minutes' WHERE status = 'claimed'");

      // Every later try fails, until it's given up on.
      for (let i = 0; i < 12; i++) {
        await db.sql("UPDATE events SET run_after = now() WHERE kind = 'crew_purge' AND status = 'queued'");
        for (const e of await claim(db)) if (e.status === "claimed") await finish(db, e, "no");
        expect((await now())[1], `failed ${i + 1} times: one is still coming`).toBeGreaterThan(0);
      }
      expect(await db.one<number>("SELECT count(*) FROM events WHERE kind = 'crew_purge' AND status = 'dead'"), "and it was given up on").toBeGreaterThan(0);

      // The database answers again.
      for (let i = 0; i < 4; i++) {
        await db.sql("UPDATE events SET run_after = now() WHERE kind = 'crew_purge' AND status = 'queued'");
        for (const e of await claim(db)) {
          await purge(db, w.crew);
          await finish(db, e);
        }
      }
      expect([...(await now()), await crews(db, w.crew)], "in the end all of it goes, and nothing is left waiting").toEqual([0, 0, 0]);
    },
    [
      { name: "the next call is forgotten", mutate: breakFunction(PURGE, QUEUE, "NULL;"), fails: "a run that ended early" },
      { name: "given up on for good", mutate: run("DROP TRIGGER purge_again ON events"), fails: "one is still coming" },
    ],
  );

  rule(
    "158: two runs on one crew take turns",
    async (db) => {
      const w = await deletedCrew(db, 450, "1 minute");
      await db.sql("DELETE FROM events");
      const both = () => db.together(["worker", `SELECT purge_crew('${w.crew}')`], ["worker", `SELECT purge_crew('${w.crew}')`]);
      expect([await both(), await left(db, w.crew), await coming(db)], "200 each, and one call waits").toEqual([["accepted", "accepted"], 50, 1]);
      expect([await both(), await left(db, w.crew), await crews(db, w.crew)], "the last ones: the second finds nothing").toEqual([["accepted", "accepted"], 0, 0]);
    },
    [{ name: "don't take turns", mutate: breakFunction(PURGE, " FOR UPDATE", ""), fails: "200 each" }],
  );

  rule(
    "159: a purge sends nothing about what it deletes",
    async (db) => {
      const w = await world(db);
      await goLive(db, w.crewGame);
      await db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]);
      await db.sql("INSERT INTO play_groups (game_id) VALUES ($1)", [w.crewGame]);
      await set(db, w.ann, w.crew, "deleted_at = now()");
      const sent = async () => {
        const rows = await db.sql<{ topic: string }>("SELECT topic FROM realtime.messages ORDER BY topic");
        await db.sql("DELETE FROM realtime.messages");
        return rows.map((r) => r.topic).sort();
      };
      await sent();
      await db.as(w.ann, "SELECT delete_crew_now($1)", [w.crew]);
      expect(await sent(), "everyone in it hears that it's gone, once").toEqual(everyone(w));
      await purge(db, w.crew);
      expect(await crews(db, w.crew)).toBe(0);
      expect(await sent(), "and nobody hears any more").toEqual([]);
      const other = await newGame(db, w.cat, { owner_account_id: w.cat.id });
      const own = await seat(db, other, { name: "Cat", account_id: w.cat.id });
      await sent();
      await db.sql("DELETE FROM game_players WHERE id = $1", [own]);
      expect(await sent(), "any other delete still does").toContain(`game:${other}`);
    },
    [
      { name: "it tells of all of it", mutate: breakFunction("private.purging()", "SELECT EXISTS (SELECT 1 FROM private.signals s WHERE s.txid = txid_current() AND s.kind = 'purging_crew');", "SELECT false;"), fails: "nobody hears any more" },
      { name: "nothing is ever told", mutate: breakFunction("private.purging()", "SELECT EXISTS (SELECT 1 FROM private.signals s WHERE s.txid = txid_current() AND s.kind = 'purging_crew');", "SELECT true;"), fails: "any other delete still does" },
    ],
  );
});

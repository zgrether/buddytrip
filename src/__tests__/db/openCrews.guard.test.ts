import { describe, expect } from "vitest";
import { breakFunction, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { id, world, type World } from "./world";

/** Section 16, rows 100 to 102: what keeps a crew of hundreds in hand (P1-13, migration 008). */

const EVENTS = "public.crew_events(uuid,date,uuid,integer)";
const PEOPLE = "public.crew_event_people(uuid,text,uuid,integer)";
type Listed = { id: string; name: string; on: string | null; people: number };

/** The whole list, two at a time, as the app pages it. */
async function pages(db: GuardDb, l: Login, crew: string): Promise<Listed[]> {
  const all: Listed[] = [];
  for (let last: Listed | null = null; all.length < 50; last = all[all.length - 1]) {
    const page: Listed[] = await db.rowsAs<Listed>(l, 'SELECT id, name, starts_on::text AS "on", people FROM crew_events($1, $2, $3, 2)', [crew, last?.on ?? null, last?.id ?? null]);
    all.push(...page);
    if (page.length < 2) break;
  }
  return all;
}
const add = (db: GuardDb, w: World, name: string) =>
  db.oneAs<string>(w.ann, "SELECT add_person($1, $2, $3)", [w.crew, name, `${id()}@guard.test`]);

describe("an open crew", () => {
  rule(
    "100: the admin's list comes a page at a time, and names when one is opened",
    async (db) => {
      const w = await world(db);
      for (const [name, on] of [["May", "2026-05-01"], ["Also May", "2026-05-01"], ["June", "2026-06-01"], ["Someday", null]]) {
        await db.sql("INSERT INTO trips (crew_id, name, start_date) VALUES ($1, $2, $3)", [w.crew, name, on]);
      }
      const all = await pages(db, w.fay, w.crew);
      expect(all.map((e) => e.on), "undated first, then the latest").toEqual([null, null, null, null, "2026-06-01", "2026-05-01", "2026-05-01"]);
      expect(new Set(all.map((e) => e.id)).size, "each of them once").toBe(7);
      expect(all.find((e) => e.id === w.trip)?.people, "how many are on it").toBe(4);
      const most = (n: number) => db.rowsAs(w.fay, "SELECT id FROM crew_events($1, NULL, NULL, $2)", [w.crew, n]);
      await db.sql("INSERT INTO trips (crew_id, name) SELECT $1, 'T' || n FROM generate_series(1, 150) n", [w.crew]);
      expect((await most(100_000)).length, "a page is a page, whatever is asked for").toBe(101);

      const who = async (l: Login, event: string, after: [string, string] | [null, null] = [null, null], limit = 3) =>
        await db.rowsAs<{ id: string; name: string }>(l, "SELECT * FROM crew_event_people($1, $2, $3, $4)", [event, ...after, limit]);
      const first = await who(w.fay, w.trip);
      expect(first.map((p) => p.name), "the first names").toEqual(["Ann", "Bob", "Cat"]);
      expect((await who(w.fay, w.trip, [first[2].name, first[2].id])).map((p) => p.name), "and the rest").toEqual(["Gus"]);
      expect((await who(w.fay, w.comp)).map((p) => p.name)).toEqual(["Ann", "Bob", "Cat"]);
      expect(await refusal(who(w.cat, w.trip)), "a member isn't given them, on it or not").toBe("42501");
      expect([await refusal(who(w.eve, w.trip)), await refusal(who(w.eve, id()))], "an outsider can't tell one that exists").toEqual(["42501", "42501"]);
    },
    [
      { name: "a page starts over", mutate: breakFunction(EVENTS, "WHERE p_after_id IS NULL", "WHERE true"), fails: "undated first" },
      { name: "ties are skipped", mutate: breakFunction(EVENTS, "OR (e.starts_on = p_after_on AND e.id > p_after_id)", ""), fails: "undated first" },
      { name: "no most", mutate: breakFunction(EVENTS, "LEAST(GREATEST(p_limit, 1), 101)", "p_limit"), fails: "a page is a page" },
      { name: "anyone gets the names", mutate: breakFunction(PEOPLE, "NOT private.is_crew_admin(v_crew)", "v_crew IS NULL"), fails: "a member isn't given them" },
      { name: "a missing one answers", mutate: breakFunction(PEOPLE, "NOT private.is_crew_admin(v_crew)", "v_crew IS NOT NULL AND NOT private.is_crew_admin(v_crew)"), fails: "an outsider can't tell" },
    ],
  );

  rule(
    "101: which names more than one person has",
    async (db) => {
      const w = await world(db);
      const shared = (l: Login, ...names: string[]) => db.rowsAs<{ shared_names: string }>(l, "SELECT shared_names($1, $2)", [w.crew, names]).then((r) => r.map((x) => x.shared_names).sort());
      expect(await shared(w.ann, "Dan", "Cat"), "nobody yet").toEqual([]);
      await add(db, w, " dan ");
      expect(await shared(w.gus, "DAN", "Cat"), "whatever the capitals, for any member").toEqual(["dan"]);
      expect(await shared(w.gus, "Cat"), "only the ones asked about").toEqual([]);
      expect(await shared(w.eve, "Dan"), "and nothing to an outsider").toEqual([]);
      await db.sql("UPDATE people SET state = 'former', left_at = now(), account_id = NULL WHERE id = $1", [w.p.dan]);
      expect(await shared(w.ann, "Dan"), "someone who left isn't in the way").toEqual([]);
    },
    [
      { name: "capitals tell them apart", mutate: breakFunction("public.shared_names(uuid,text[])", "SELECT lower(btrim(p.name))", "SELECT p.name"), fails: "whatever the capitals" },
      { name: "it reads as its owner", mutate: run("ALTER FUNCTION shared_names(uuid, text[]) SECURITY DEFINER"), fails: "nothing to an outsider" },
      { name: "former people count", mutate: breakFunction("public.shared_names(uuid,text[])", "p.state <> 'former'", "true"), fails: "someone who left" },
    ],
  );

  rule(
    "102: an open crew still asks its admins",
    async (db) => {
      const w = await world(db);
      expect(await refusal(db.as(w.ann, "UPDATE crews SET join_policy = 'open' WHERE id = $1", [w.crew])), "no login opens one, an admin's included").toBe("42501");
      await db.sql("UPDATE crews SET join_policy = 'open' WHERE id = $1", [w.crew]);
      const link = await db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link') RETURNING token", [w.crew]);
      const kim = await db.login("Kim");
      await db.as(kim, "SELECT request_to_join($1)", [link]);
      expect(await db.sql("SELECT state FROM people WHERE account_id = $1", [kim.id]), "they wait for an admin").toEqual([{ state: "suggested" }]);
      expect(await db.rowsAs(kim, "SELECT id FROM crews WHERE id = $1", [w.crew]), "and see nothing").toEqual([]);
    },
    [
      { name: "an admin opens it", mutate: run("GRANT UPDATE (join_policy) ON crews TO authenticated"), fails: "no login opens one" },
      { name: "someone who waits is in", mutate: breakFunction("private.my_people()", "p.state = 'member'", "p.state IN ('member', 'suggested')"), fails: "and see nothing" },
    ],
  );
});

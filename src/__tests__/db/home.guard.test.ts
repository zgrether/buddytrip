import { describe, expect } from "vitest";
import { breakFunction, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, newGame, SCORE, seat, world } from "./world";

/** Section 16, rows 89 to 92: what is on Home, and who is told (P1-19). */

/** The accounts told their Home changed since the last look, one entry per message. A crew's own changes are row 149. */
async function told(db: GuardDb): Promise<string[]> {
  const rows = await db.sql<{ topic: string }>("SELECT topic FROM realtime.messages WHERE topic LIKE 'account:%' AND payload ->> 'kind' = 'home' ORDER BY topic");
  await db.sql("DELETE FROM realtime.messages");
  return rows.map((r) => r.topic.slice("account:".length));
}
const accounts = (...logins: Login[]) => logins.map((l) => l.id).sort();
/** One login's Home as that login reads it. */
const home = async (db: GuardDb, l: Login) => (await db.rowsAs(l, "SELECT title, state, locked FROM home_items ORDER BY title, state")).map((r) => `${r.title}: ${r.state}${r.locked ? " (locked)" : ""}`);

/** `n` more members of the crew. */
async function crowd(db: GuardDb, crew: string, n: number) {
  await db.sql("INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) SELECT gen_random_uuid(), 'authenticated', 'authenticated', 'm' || n || '@crowd.test', jsonb_build_object('name', 'M' || n), '{}', now(), now() FROM generate_series(1, $1::int) n", [n]);
  await db.sql("INSERT INTO people (crew_id, account_id, name, state) SELECT $1, u.id, 'M', 'member' FROM auth.users u WHERE u.email LIKE '%@crowd.test'", [crew]);
}

describe("Home", () => {
  rule(
    "89: one message each to the people whose Home changed, and to nobody else",
    async (db) => {
      const w = await world(db);
      await crowd(db, w.crew, 60);
      const all = "SELECT $1, p.id, p.crew_id FROM people p JOIN accounts a ON a.id = p.account_id JOIN auth.users u ON u.id = a.id WHERE u.email LIKE '%@crowd.test'";
      await told(db);
      await db.sql(`INSERT INTO competition_people (competition_id, person_id, crew_id) ${all}`, [w.comp]);
      const joined = await told(db);
      expect([joined.length, new Set(joined).size], "60 into Who's in: 60 messages, one each").toEqual([60, 60]);
      await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1, $2, $3)", [w.comp, w.p.dan, w.crew]);
      expect(await told(db), "one more tells only them").toEqual(accounts(w.dan));
      await db.sql(`INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) ${all.replace("p.crew_id", "p.crew_id, now()")}`, [w.trip]);
      expect((await told(db)).length, "60 onto a trip: 60 messages").toBe(60);
      const g = await newGame(db, w.cat, { crew_id: w.crew });
      await told(db);
      await db.sql("INSERT INTO game_players (game_id, person_id) SELECT $1, id FROM people WHERE name = 'M' LIMIT 16", [g]);
      expect((await told(db)).length, "16 players at once: 16 messages").toBe(16);
      await db.sql("UPDATE competitions SET status = 'active' WHERE id = $1", [w.comp]);
      expect((await told(db)).length, "a status change tells everyone in it once").toBe(64);
      await db.sql("UPDATE competitions SET status = 'active' WHERE id = $1", [w.comp]);
      await db.sql("UPDATE game_players SET handicap_strokes = 2 WHERE game_id = $1", [g]);
      expect(await told(db), "a change that isn't on Home tells nobody").toEqual([]);
    },
    [
      {
        name: "once per person added",
        mutate: run(
          "CREATE FUNCTION private.bad() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $m$ BEGIN PERFORM private.home_notify(ARRAY(SELECT account_id FROM public.home_items WHERE competition_id = NEW.competition_id)); RETURN NULL; END $m$",
          "CREATE TRIGGER bad AFTER INSERT ON competition_people FOR EACH ROW EXECUTE FUNCTION private.bad()",
        ),
        fails: "60 into Who's in",
      },
      { name: "everyone in it, changed or not", mutate: breakFunction("private.home_refresh(uuid[],uuid[],uuid[])", "UNION SELECT p.account_id FROM put p", "UNION SELECT l.account_id FROM live l"), fails: "60 into Who's in" },
    ],
  );

  rule(
    "90: what is on it",
    async (db) => {
      const w = await world(db);
      expect(await home(db, w.cat), "a trip and its competition are one row; so is each thing that stands alone").toEqual(["Crew Cup: upcoming", "Game: pending", "Game: pending", "The Trip: upcoming"]);
      expect(await home(db, w.gus), "a draft on a trip isn't told").toEqual([]);
      await db.sql("UPDATE trip_people SET invited_at = now() WHERE person_id = $1", [w.p.gus]);
      expect(await home(db, w.gus), "until invited").toEqual(["The Trip: upcoming"]);
      await db.sql("UPDATE competitions SET opened_at = NULL WHERE id = $1", [w.comp]);
      expect(await home(db, w.ann), "a competition in planning is locked").toContain("Crew Cup: upcoming (locked)");
      await db.sql("UPDATE games SET name = 'Skins', status = 'canceled' WHERE id = $1", [w.ownGame]);
      await db.sql("UPDATE games SET name = 'Nassau' WHERE id = $1", [w.crewGame]);
      expect(await home(db, w.cat), "a canceled game goes, a renamed one is renamed").toEqual(["Crew Cup: upcoming (locked)", "Nassau: pending", "The Trip: upcoming"]);
      await db.sql("DELETE FROM competition_people WHERE person_id = $1 AND competition_id = $2", [w.p.cat, w.comp]);
      expect(await home(db, w.cat), "taken out of a competition").not.toContain("Crew Cup: upcoming (locked)");
      await db.as(w.bob, "SELECT delete_competition($1)", [w.tripComp]);
      expect(await home(db, w.cat), "a trip whose competition is deleted is a trip").toContain("The Trip: trip");
      // With a score in it, her seat outlives her leaving: only the person changes.
      await goLive(db, w.crewGame);
      await db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]);
      await db.as(w.cat, "SELECT remove_person($1)", [w.p.cat]);
      expect(await home(db, w.cat), "leaving the crew takes its things off").toEqual([]);
      expect(await home(db, w.bob), "and nobody else's").toContain("Nassau: active");
    },
    [
      { name: "drafts are told", mutate: breakFunction("private.home_refresh(uuid[],uuid[],uuid[])", " AND tp.invited_at IS NOT NULL", ""), fails: "a draft on a trip isn't told" },
      { name: "what is gone stays", mutate: breakFunction("private.home_refresh(uuid[],uuid[],uuid[])", "DELETE FROM public.home_items h\n     WHERE (", "DELETE FROM public.home_items h\n     WHERE false AND ("), fails: "a canceled game goes" },
      { name: "the trip isn't asked", mutate: breakFunction("private.home_sync()", "ARRAY[OLD.trip_id, NEW.trip_id]", "NULL"), fails: "a trip and its competition are one row" },
      { name: "leaving isn't noticed", mutate: run("DROP TRIGGER home ON people"), fails: "leaving the crew takes its things off" },
    ],
  );

  rule(
    "90b: a detached competition stands alone, and its trip is a trip again",
    async (db) => {
      const w = await world(db);
      await db.as(w.bob, "UPDATE competitions SET trip_id = NULL WHERE id = $1", [w.tripComp]);
      const now = await home(db, w.cat);
      expect(now, "the competition has its own row").toContain("Trip Cup: upcoming");
      expect(now, "the trip no longer shows its status").toContain("The Trip: trip");
    },
    [{ name: "only the trip it is on now", mutate: breakFunction("private.home_sync()", "ARRAY[OLD.trip_id, NEW.trip_id]", "ARRAY[NEW.trip_id]"), fails: "the trip no longer shows its status" }],
  );

  rule(
    "91: a deleted crew's things leave Home, and come back with it",
    async (db) => {
      const w = await world(db);
      const before = await home(db, w.cat);
      await told(db);
      await db.as(w.ann, "UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      expect(await home(db, w.cat), "only her own game is left").toEqual(["Game: pending"]);
      expect(await told(db), "each is told once").toEqual(accounts(w.ann, w.bob, w.cat, w.dan));
      expect(await db.rowsAs(w.cat, "SELECT id FROM games WHERE crew_id = $1", [w.crew]), "she couldn't open them").toEqual([]);
      await db.sql("UPDATE games SET name = 'Nassau' WHERE id = $1", [w.crewGame]);
      expect(await home(db, w.cat), "a change meanwhile doesn't bring one back").toEqual(["Game: pending"]);
      await db.sql("UPDATE games SET name = 'Game' WHERE id = $1", [w.crewGame]);
      await told(db);
      await db.as(w.ann, "UPDATE crews SET deleted_at = NULL WHERE id = $1", [w.crew]);
      expect(await home(db, w.cat), "brought back, all of it is").toEqual(before);
      expect(await told(db)).toEqual(accounts(w.ann, w.bob, w.cat, w.dan));
    },
    [
      { name: "deleting isn't noticed", mutate: run("DROP TRIGGER home ON crews"), fails: "only her own game is left" },
      { name: "a deleted crew's things still count", mutate: breakFunction("private.home_refresh(uuid[],uuid[],uuid[])", "k.deleted_at IS NOT NULL", "false"), fails: "a change meanwhile" },
    ],
  );

  rule(
    "92: joining while it changes",
    async (db) => {
      const w = await world(db);
      const both = await db.together(
        [w.bob, `UPDATE competitions SET name = 'New Name' WHERE id = '${w.comp}'`],
        [w.bob, `INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ('${w.comp}', '${w.p.dan}', '${w.crew}')`],
      );
      expect(both).toEqual(["accepted", "accepted"]);
      expect(await home(db, w.dan), "whoever joins sees it as it now is").toContain("New Name: upcoming");
      await seat(db, w.crewGame, { person_id: w.p.ann });
      expect(await home(db, w.ann)).toContain("Game: pending");
    },
    [{ name: "nothing waits", mutate: breakFunction("private.home_refresh(uuid[],uuid[],uuid[])", "PERFORM 1 FROM public.competitions c WHERE c.id = ANY (p_competitions) ORDER BY c.id FOR NO KEY UPDATE;", ""), fails: "whoever joins sees it as it now is" }],
  );
});

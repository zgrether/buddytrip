import { describe, expect } from "vitest";
import { breakFunction, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, member, newGame, SCORE, seat, world } from "./world";

/** Section 16, rows 81 to 85: deleting an account (migration 004). Row 22 has the person and the scores. */

/** As Supabase's admin API does it: no caller. */
const deleteLogin = (db: GuardDb, l: Login) => refusal(db.sql("DELETE FROM auth.users WHERE id = $1", [l.id]));
const deletion = (db: GuardDb, l: Login) =>
  db.oneAs<{ needsAdmin: { id: string; name: string }[]; crewsGo: { id: string; name: string }[]; gamesGo: number }>(l, "SELECT my_deletion()");
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("deleting an account", () => {
  rule(
    "81: it leaves each crew as leaving does",
    async (db) => {
      const w = await world(db);
      // Dan leaves, Cat's login is deleted, from the same places.
      await db.sql("INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, now())", [w.trip, w.p.dan, w.crew]);
      await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1, $2, $3)", [w.comp, w.p.dan, w.crew]);
      await db.sql("INSERT INTO team_members (competition_id, person_id, team_id) VALUES ($1, $2, $3)", [w.comp, w.p.dan, w.blue]);
      const both = [w.p.cat, w.p.dan];
      await db.sql("UPDATE team_members SET is_captain = true WHERE person_id = ANY ($1)", [both]);
      await db.sql("INSERT INTO trip_organizers (trip_id, person_id) SELECT $1, unnest($2::uuid[])", [w.trip, both]);
      await db.sql("INSERT INTO competition_organizers (competition_id, person_id) SELECT $1, unnest($2::uuid[])", [w.comp, both]);
      await db.sql("INSERT INTO game_organizers (game_id, person_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING", [w.crewGame, both]);
      await goLive(db, w.crewGame);
      await db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]);
      await db.as(w.dan, SCORE, [w.crewGame, w.seat[w.crewGame].dan, "1", 5]);
      const held = async (p: string) => {
        const n: Record<string, unknown> = {};
        for (const t of ["trip_people", "trip_organizers", "competition_organizers", "game_organizers"]) n[t] = await db.one(`SELECT count(*) FROM ${t} WHERE person_id = $1`, [p]);
        n.captain = await db.one("SELECT count(*) FROM team_members WHERE person_id = $1 AND is_captain", [p]);
        n.scored = await db.one("SELECT count(*) FROM game_players WHERE person_id = $1 AND game_id = $2", [p, w.crewGame]);
        n.person = await db.sql("SELECT state, role, account_id, left_at IS NOT NULL AS gone FROM people WHERE id = $1", [p]);
        return n;
      };
      expect((await held(w.p.cat)).trip_organizers, "there is something to clear").toBe(1);
      expect(await refusal(db.as(w.dan, "SELECT remove_person($1)", [w.p.dan]))).toBe("accepted");
      expect(await deleteLogin(db, w.cat)).toBe("accepted");
      const nothing = { trip_people: 0, trip_organizers: 0, competition_organizers: 0, game_organizers: 0, captain: 0 };
      const kept = { scored: 1, person: [{ state: "former", role: "member", account_id: null, gone: true }] };
      expect(await held(w.p.dan), "leaving clears the jobs and keeps the score").toEqual({ ...nothing, ...kept });
      expect(await held(w.p.cat), "deleting the login does the same").toEqual({ ...nothing, ...kept });

      // Someone still waiting for approval was never in the crew.
      const link = await db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link') RETURNING token", [w.crew]);
      const lou = await db.login("Lou");
      const asked = await db.oneAs<string>(lou, "SELECT request_to_join($1)", [link]);
      expect(await deleteLogin(db, lou)).toBe("accepted");
      expect(await db.sql("SELECT state FROM people WHERE id = $1", [asked]), "someone waiting for approval leaves nothing").toEqual([]);

      expect(await refusal(db.as(w.ann, "SELECT private.person_leaves($1)", [w.p.bob])), "no login runs it on anyone").toBe("42501");
    },
    [
      { name: "the login only comes off", mutate: breakFunction("private.detach_account()", "PERFORM private.person_leaves(v_id);", "UPDATE public.people SET account_id = NULL, state = 'former', role = 'member', left_at = now() WHERE id = v_id;"), fails: "deleting the login does the same" },
      { name: "a request becomes a former member", mutate: breakFunction("private.detach_account()", "PERFORM private.person_leaves(v_id);", "IF (SELECT state FROM public.people WHERE id = v_id) = 'suggested' THEN UPDATE public.people SET account_id = NULL, state = 'former', left_at = now() WHERE id = v_id; ELSE PERFORM private.person_leaves(v_id); END IF;"), fails: "someone waiting for approval leaves nothing" },
      { name: "anyone may run it", mutate: (db) => db.sql("GRANT EXECUTE ON FUNCTION private.person_leaves(uuid) TO authenticated"), fails: "no login runs it on anyone" },
    ],
  );

  rule(
    "82: a crew's only admin is held, unless the crew is deleted",
    async (db) => {
      const zed = await db.login("Zed");
      const crew = await db.oneAs<string>(zed, "SELECT create_crew('Zeds')");
      await member(db, crew, "Yan");
      const p = await db.one<string>("SELECT id FROM people WHERE account_id = $1", [zed.id]);
      expect(await deleteLogin(db, zed), "with others in it").toBe("55000 last_admin");
      await db.as(zed, "UPDATE crews SET archived_at = now() WHERE id = $1", [crew]);
      expect(await deleteLogin(db, zed), "archived is still in use").toBe("55000 last_admin");
      await db.as(zed, "UPDATE crews SET deleted_at = now() WHERE id = $1", [crew]);
      expect(await deleteLogin(db, zed), "a deleted crew holds nobody").toBe("accepted");
      expect(await db.sql("SELECT state FROM people WHERE id = $1", [p])).toEqual([{ state: "former" }]);
      expect(await db.one("SELECT deleted_at IS NOT NULL FROM crews WHERE id = $1", [crew]), "and stays deleted").toBe(true);
      expect(await db.one("SELECT count(*) FROM events WHERE kind = 'crew_purge' AND status = 'queued'"), "with its one purge").toBe(1);
    },
    [
      { name: "nothing holds them", mutate: noop("private.keep_one_admin()", "RETURN NULL"), fails: "with others in it" },
      { name: "an archived crew lets go", mutate: breakFunction("private.keep_one_admin()", "c.deleted_at IS NULL", "c.deleted_at IS NULL AND c.archived_at IS NULL"), fails: "archived is still in use" },
      { name: "a deleted crew holds on", mutate: breakFunction("private.keep_one_admin()", " AND c.deleted_at IS NULL", ""), fails: "a deleted crew holds nobody" },
    ],
  );

  rule(
    "83: a no-crew game another account is in stays, and is theirs",
    async (db) => {
      const [cat, dan, eve] = [await db.login("Cat"), await db.login("Dan"), await db.login("Eve")];
      const made = async (by: Login, ...others: Login[]) => {
        const g = await newGame(db, by, { owner_account_id: by.id });
        const mine = await seat(db, g, { name: by.name, account_id: by.id });
        for (const o of others) await seat(db, g, { name: o.name, account_id: o.id });
        await seat(db, g, { name: "Guy in Green Shirt" });
        await goLive(db, g);
        await db.as(by, SCORE, [g, mine, "1", 4]);
        return g;
      };
      const alone = await made(cat);
      const shared = await made(cat, dan, eve);
      const dans = await made(dan, cat);
      const owner = (g: string) => db.sql("SELECT a.display_name AS name FROM games g JOIN accounts a ON a.id = g.owner_account_id WHERE g.id = $1", [g]);
      const seats = (g: string) => db.sql("SELECT name, account_id FROM game_players WHERE game_id = $1 ORDER BY created_at", [g]);
      const sees = async (l: Login, g: string) => (await db.rowsAs(l, "SELECT 1 FROM games WHERE id = $1", [g])).length;
      expect(await sees(dan, shared), "before, it is its owner's").toBe(0);

      expect(await deleteLogin(db, cat)).toBe("accepted");
      expect(await db.sql("SELECT 1 FROM games WHERE id = $1", [alone]), "the one only they were in goes").toEqual([]);
      expect(await owner(shared), "a shared one passes to whoever was in it longest").toEqual([{ name: "Dan" }]);
      expect(await seats(shared), "with every player, by name").toEqual([
        { name: "Cat", account_id: null }, { name: "Dan", account_id: dan.id }, { name: "Eve", account_id: eve.id }, { name: "Guy in Green Shirt", account_id: null },
      ]);
      expect(await db.one("SELECT count(*) FROM score_entries WHERE game_id = $1", [shared]), "and every score").toBe(1);
      expect(await sees(dan, shared), "Dan can open it").toBe(1);
      expect(await db.one("SELECT count(*) FROM home_items WHERE game_id = $1 AND account_id = $2", [shared, dan.id]), "from Home").toBe(1);
      expect(await owner(dans), "someone else's game isn't touched").toEqual([{ name: "Dan" }]);

      expect(await deleteLogin(db, dan)).toBe("accepted");
      expect(await owner(shared), "and it passes on again").toEqual([{ name: "Eve" }]);
      expect(await db.sql("SELECT 1 FROM games WHERE id = $1", [dans]), "Dan's has no account left in it").toEqual([]);
    },
    [
      { name: "every game goes", mutate: breakFunction("private.detach_account()", "IF v_next IS NOT NULL THEN", "IF false THEN"), fails: "a shared one passes to" },
      { name: "the newest gets it", mutate: breakFunction("private.next_game_owner(uuid,uuid)", "ORDER BY gp.created_at,", "ORDER BY gp.created_at DESC,"), fails: "whoever was in it longest" },
      { name: "Home isn't told", mutate: run("DROP TRIGGER home ON games", "DROP TRIGGER home_upd ON game_players"), fails: "from Home" },
    ],
  );

  rule(
    "84: what stands in the way, and what goes with it",
    async (db) => {
      const w = await world(db);
      expect(await deletion(db, w.gus), "a plain member").toEqual({ needsAdmin: [], crewsGo: [], gamesGo: 0 });
      expect(await deletion(db, w.ann), "one admin of two").toEqual({ needsAdmin: [], crewsGo: [], gamesGo: 0 });
      expect((await deletion(db, w.cat)).gamesGo, "her own no-crew game").toBe(1);
      await seat(db, w.ownGame, { name: "Dan", account_id: w.dan.id });
      expect((await deletion(db, w.cat)).gamesGo, "not once someone else's account is in it").toBe(0);

      await db.as(w.ann, "UPDATE people SET role = 'member' WHERE id = $1", [w.p.fay]);
      const solo = await db.oneAs<string>(w.ann, "SELECT create_crew('Solo')");
      await db.as(w.ann, "SELECT add_person($1, 'Dad', 'dad@guard.test')", [solo]);
      const gone = await db.oneAs<string>(w.ann, "SELECT create_crew('Gone')");
      await db.as(w.ann, "UPDATE crews SET deleted_at = now() WHERE id = $1", [gone]);
      const anns = await deletion(db, w.ann);
      expect(names(anns.needsAdmin), "the crew that needs another admin").toEqual(["The Crew"]);
      expect(names(anns.crewsGo), "the crew nobody else has joined, and not one already deleted").toEqual(["Solo"]);
      expect(await deletion(db, w.fay), "is Ann's to know").toEqual({ needsAdmin: [], crewsGo: [], gamesGo: 0 });

      // The answer is what the delete then does.
      expect(await deleteLogin(db, w.ann)).toBe("55000 last_admin");
      await db.as(w.ann, "UPDATE people SET role = 'admin' WHERE id = $1", [w.p.fay]);
      expect((await deletion(db, w.ann)).needsAdmin, "with another admin, nothing").toEqual([]);
      expect(await deleteLogin(db, w.ann)).toBe("accepted");
      expect(await db.one("SELECT deleted_at IS NOT NULL FROM crews WHERE id = $1", [solo]), "and Solo went").toBe(true);
    },
    [
      { name: "an admin beside them isn't seen", mutate: breakFunction("public.my_deletion()", "WHERE m.others AND NOT m.other_admin", "WHERE m.others"), fails: "a plain member" },
      { name: "invited people count as joined", mutate: breakFunction("public.my_deletion()", "AND o.state = 'member' AND o.id <> p.id) AS others", "AND o.id <> p.id) AS others"), fails: "the crew that needs another admin" },
      { name: "deleted crews are listed", mutate: breakFunction("public.my_deletion()", " AND c.deleted_at IS NULL", ""), fails: "not one already deleted" },
      { name: "shared games count", mutate: breakFunction("public.my_deletion()", "AND private.next_game_owner(g.id, g.owner_account_id) IS NULL", ""), fails: "not once someone else's account" },
      { name: "it answers about everyone", mutate: breakFunction("public.my_deletion()", "p.account_id = (SELECT auth.uid()) AND", "p.account_id IS NOT NULL AND"), fails: "a plain member" },
    ],
  );

  rule(
    "85: a deleted login makes and joins nothing",
    async (db) => {
      const w = await world(db);
      const link = await db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link') RETURNING token", [w.crew]);
      const make = (l: Login) => refusal(db.as(l, "SELECT create_crew('Ghost Ship')"));
      const ask = (l: Login) => refusal(db.as(l, "SELECT request_to_join($1)", [link]));
      expect([await make(w.eve), await ask(w.eve)], "a login does both").toEqual(["accepted", "accepted"]);
      const uses = () => db.one("SELECT uses FROM invites WHERE token = $1", [link]);
      const before = await uses();
      const zoe = await db.login("Zoe");
      await deleteLogin(db, zoe);
      expect(await make(zoe), "no crew with nobody in it").toBe("42501");
      expect(await ask(zoe), "no use of a link").toBe("42501");
      expect(await uses()).toBe(before);
    },
    [
      { name: "a crew asks only for a token", mutate: breakFunction("public.make_crew(uuid,text,text,text,jsonb)", "NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me)", "v_me IS NULL"), fails: "no crew with nobody in it" },
      { name: "so does the link", mutate: breakFunction("public.request_to_join(uuid)", "NOT EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = v_me)", "v_me IS NULL"), fails: "no use of a link" },
    ],
  );
});

import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, member, newGame, SCORE, seat, world, writeStandings, type World } from "./world";

/** Section 16: who gets into a crew and how, names, and what deleting takes with it. */

const link = (db: GuardDb, w: World, cols = "", values = "") =>
  db.oneAs<string>(w.ann, `INSERT INTO invites (crew_id, kind${cols}) VALUES ('${w.crew}', 'crew_link'${values}) RETURNING token`);
const personInvite = (db: GuardDb, w: World, person: string) =>
  db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind, person_id) VALUES ($1, 'person', $2) RETURNING token", [w.crew, person]);
/** A key or a constraint trigger that would refuse at commit refuses now, so its code can't be mistaken. */
const NOW = "SET CONSTRAINTS ALL IMMEDIATE";

describe("getting into a crew", () => {
  rule(
    "41: a draft stays a draft",
    async (db) => {
      const w = await world(db);
      expect(await db.one("SELECT count(*) FROM information_schema.columns WHERE table_name = 'invites' AND column_name IN ('trip_id', 'competition_id')"), "an invite is to the crew only").toBe(0);
      const trip2 = await db.oneAs<string>(w.bob, "SELECT create_trip($1, 'Second')", [w.crew]);
      const draft = "INSERT INTO trip_people (trip_id, person_id, crew_id) VALUES ($1, $2, $3)";
      const comp2 = await db.oneAs<string>(w.bob, "SELECT create_competition($1, 'Second Cup', 'cup', 'head_to_head', $2)", [w.crew, trip2]);
      for (const t of [w.trip, trip2]) await db.as(w.bob, draft, [t, w.p.ivy, w.crew]);
      const token = await personInvite(db, w, w.p.ivy);
      const ivy = await db.login("Ivy");
      await db.as(ivy, "SELECT accept_invite($1)", [token]);
      const trips = async () => (await db.rowsAs(ivy, "SELECT id FROM trips")).map((r) => r.id);
      expect(await trips(), "joining the crew invites her to no trip").toEqual([]);
      await db.as(w.bob, "UPDATE trip_people SET invited_at = now() WHERE trip_id = $1 AND person_id = $2", [w.trip, w.p.ivy]);
      expect(await trips(), "one organizer's invite is to that trip").toEqual([w.trip]);

      const sam = await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
      await db.as(w.bob, draft, [trip2, sam, w.crew]);
      await db.as(w.ann, "SELECT review_suggested($1, true)", [sam]);
      expect(await db.one("SELECT invited_at FROM trip_people WHERE person_id = $1", [sam]), "approving someone invites them to none").toBeNull();

      await db.as(w.bob, "UPDATE competitions SET trip_id = NULL WHERE id = $1", [comp2]);
      expect((await db.sql("SELECT person_id FROM competition_people WHERE competition_id = $1", [comp2])).map((r) => r.person_id), "detaching copies invited people only").toEqual([w.p.bob]);
    },
    [
      {
        name: "joining stamps the trips",
        mutate: breakFunction("public.accept_invite(uuid)", "UPDATE public.invites SET uses = uses + 1 WHERE id = i.id;", "UPDATE public.invites SET uses = uses + 1 WHERE id = i.id; UPDATE public.trip_people SET invited_at = now() WHERE person_id = p.id;"),
        fails: "joining the crew invites her to no trip",
      },
      { name: "drafts are copied", mutate: breakFunction("private.competition_home_guard()", " AND tp.invited_at IS NOT NULL", ""), fails: "detaching copies invited people only" },
    ],
  );

  rule(
    "44: invites and links",
    async (db) => {
      const w = await world(db);
      const ask = (l: Login, token: string) => refusal(db.as(l, "SELECT request_to_join($1)", [token]));
      // A crew has one live link at a time.
      const revoke = (t: string) => db.as(w.ann, "UPDATE invites SET revoked_at = now() WHERE token = $1", [t]);
      const token = await personInvite(db, w, w.p.ivy);
      const [hal, ian, joy, kim] = [await db.login("Hal"), await db.login("Ian"), await db.login("Joy"), await db.login("Kim")];
      const late = await link(db, w, ", expires_at", ", now() - interval '1 minute'");
      expect(await ask(ian, late), "an expired link takes no request").toBe("55000 invite_not_valid");
      await revoke(late);
      const once = await link(db, w, ", max_uses", ", 1");
      expect(await ask(ian, once), "one with a use left does").toBe("accepted");
      expect(await ask(joy, once), "one at its limit doesn't").toBe("55000 invite_not_valid");
      await revoke(once);
      const live = await link(db, w);
      expect(await ask(hal, live), "a live link takes a request").toBe("accepted");
      await db.as(w.ann, "UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      expect(await ask(kim, live), "a deleted crew takes no request").toBe("55000 invite_not_valid");
      expect(await refusal(db.as(kim, "SELECT accept_invite($1)", [token])), "nor its own invite").toBe("55000 invite_not_valid");
      await db.as(w.ann, "UPDATE crews SET deleted_at = NULL WHERE id = $1", [w.crew]);
      expect(await refusal(db.as(kim, "SELECT accept_invite($1)", [token])), "brought back, the invite works").toBe("accepted");
    },
    [
      { name: "links don't expire", mutate: breakFunction("public.request_to_join(uuid)", "(i.expires_at IS NOT NULL AND i.expires_at < now())", "false"), fails: "an expired link takes no request" },
      { name: "links have no limit", mutate: breakFunction("public.request_to_join(uuid)", "(i.max_uses IS NOT NULL AND i.uses >= i.max_uses)", "false"), fails: "one at its limit" },
      { name: "a deleted crew takes requests", mutate: breakFunction("public.request_to_join(uuid)", "(c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL)", "false"), fails: "a deleted crew takes no request" },
      { name: "a deleted crew takes invites", mutate: breakFunction("public.accept_invite(uuid)", "(c.deleted_at IS NOT NULL OR c.archived_at IS NOT NULL)", "false"), fails: "nor its own invite" },
    ],
  );

  rule(
    "56: the crew is people with an email",
    async (db) => {
      const w = await world(db);
      const add = (l: Login, name: string, email: string | null) => refusal(db.as(l, "SELECT add_person($1, $2, $3)", [w.crew, name, email]));
      expect(await add(w.ann, "Lou", "lou@guard.test"), "an admin adds a person").toBe("accepted");
      expect(await db.sql("SELECT state, account_id FROM people WHERE name = 'Lou'")).toEqual([{ state: "pending", account_id: null }]);
      expect(await add(w.ann, "Lou Two", "LOU@guard.test"), "the same address twice is refused").toBe("55000 email_in_crew");
      expect(await add(w.dan, "Moe", "moe@guard.test"), "a member can't add one").toBe("42501");
      expect(await refusal(db.as(w.dan, "SELECT suggest_person($1, 'Moe', 'moe@guard.test')", [w.crew])), "but suggests one").toBe("accepted");
      expect(await refusal(db.as(w.ann, [NOW, `INSERT INTO people (crew_id, name, state) VALUES ('${w.crew}', 'Ned', 'pending')`])), "no client inserts a person").toBe("42501");
      expect(await changed(db.as(w.ann, "UPDATE person_contacts SET email = 'ivy2@guard.test' WHERE person_id = $1", [w.p.ivy])), "an admin corrects an address").toBe(1);
      expect(await refusal(db.as(w.ann, "DELETE FROM person_contacts WHERE person_id = $1", [w.p.ivy])), "nobody deletes one").toBe("42501");
      expect(await refusal(db.service("DELETE FROM person_contacts WHERE person_id = $1", [w.p.ivy])), "not even the service role").toBe("55000 person_needs_email");
    },
    [
      { name: "members add people", mutate: breakFunction("public.add_person(uuid,text,text)", "NOT private.is_crew_admin(p_crew_id) OR ", ""), fails: "a member can't add one" },
      {
        name: "clients insert people",
        mutate: run("GRANT INSERT ON people TO authenticated", "CREATE POLICY bad ON people FOR INSERT TO authenticated WITH CHECK (true)"),
        fails: "no client inserts a person",
      },
      { name: "nothing keeps the email", mutate: noop("private.keep_email()", "RETURN NULL"), fails: "not even the service role" },
    ],
  );

  rule(
    "62: an address is one person, and members can't probe for it",
    async (db) => {
      const w = await world(db);
      const suggest = (name: string, email: string) => db.oneAs<string>(w.dan, "SELECT suggest_person($1, $2, $3)", [w.crew, name, email]);
      const review = (p: string, ok: boolean) => refusal(db.as(w.ann, "SELECT review_suggested($1, $2)", [p, ok]));
      const add = (email: string) => refusal(db.as(w.ann, "SELECT add_person($1, 'New', $2)", [w.crew, email]));
      const correct = (email: string) => refusal(db.as(w.ann, "UPDATE person_contacts SET email = $1 WHERE person_id = $2", [email, w.p.ivy]));

      expect(await refusal(suggest("Dup", "ivy@guard.test")), "suggesting an invited address isn't refused").toBe("accepted");
      expect(await refusal(suggest("Dup", "cat@guard.test")), "nor a member's sign-in").toBe("accepted");
      const [dupIvy, dupCat] = (await db.sql<{ id: string }>("SELECT p.id FROM people p JOIN person_contacts c ON c.person_id = p.id WHERE p.name = 'Dup' ORDER BY c.email DESC")).map((r) => r.id);
      expect([await review(dupIvy, true), await review(dupCat, true)], "the admin approving either is told").toEqual(["55000 email_in_crew", "55000 email_in_crew"]);
      expect([await review(dupIvy, false), await review(dupCat, false)], "and can decline").toEqual(["accepted", "accepted"]);
      expect(await add("Cat@guard.test"), "an admin can't add a member's address").toBe("55000 email_in_crew");
      expect(await correct("cat@guard.test"), "or correct someone onto one").toBe("55000 email_in_crew");
      expect([await add("nope"), await correct("nope")], "a bad address is refused in words").toEqual(["55000 email_invalid", "55000 email_invalid"]);
      expect(await correct("  Ivy.New@Guard.Test "), "a good one is taken").toBe("accepted");
      expect(await db.one("SELECT email FROM person_contacts WHERE person_id = $1", [w.p.ivy]), "stored trimmed, lower case").toBe("ivy.new@guard.test");
    },
    [
      {
        name: "the address index covers suggestions",
        mutate: run("CREATE UNIQUE INDEX bad ON person_contacts (crew_id, email)"),
        fails: "suggesting an invited address isn't refused",
      },
      { name: "suggestions are checked", mutate: breakFunction("private.contact_email()", "NOT NEW.is_suggestion AND ", ""), fails: "suggesting an invited address isn't refused" },
      { name: "members' sign-ins aren't looked at", mutate: breakFunction("private.email_in_crew(uuid,text,uuid)", "lower(u.email) = lower(btrim(p_email))", "false"), fails: "the admin approving either is told" },
      { name: "a bad address reaches the CHECK", mutate: breakFunction("private.contact_email()", "IF NEW.email IS NULL OR NEW.email !~", "IF false AND NEW.email !~"), fails: "a bad address is refused in words" },
    ],
  );
});

describe("leaving, and deleting", () => {
  rule(
    "57: removing a person",
    async (db) => {
      const w = await world(db);
      const remove = (l: Login, p: string) => refusal(db.as(l, "SELECT remove_person($1)", [p]));
      expect(await remove(w.dan, w.p.cat), "a member removes no other member").toBe("42501");
      expect(await remove(w.dan, w.p.ivy), "nor someone with no login").toBe("42501");
      const lou = await db.oneAs<string>(w.ann, "SELECT add_person($1, 'Lou', 'lou@guard.test')", [w.crew]);
      expect(await remove(w.ann, lou), "an admin removes an invited person").toBe("accepted");
      expect(await db.sql("SELECT 1 FROM people WHERE id = $1", [lou]), "with no results the row goes").toEqual([]);
      const s = await seat(db, w.crewGame, { person_id: w.p.ivy });
      await goLive(db, w.crewGame);
      await db.as(w.cat, SCORE, [w.crewGame, s, "1", 4]);
      expect(await remove(w.ann, w.p.ivy), "one with results is removed too").toBe("accepted");
      expect(await db.sql("SELECT name, state FROM people WHERE id = $1", [w.p.ivy]), "but stays by name").toEqual([{ name: "Ivy", state: "former" }]);
      expect(await db.one("SELECT count(*) FROM person_contacts WHERE person_id = $1", [w.p.ivy])).toBe(0);
      expect(await db.one("SELECT person_id FROM game_players WHERE id = $1", [s])).toBe(w.p.ivy);
      expect(await refusal(db.as(w.bob, "INSERT INTO trip_people (trip_id, person_id, crew_id) VALUES ($1, $2, $3)", [w.trip, w.p.ivy, w.crew])), "and is added to nothing new").toBe("55000 person_not_current");
      expect(await remove(w.cat, w.p.cat), "anyone leaves").toBe("accepted");
      expect(await db.one("SELECT account_id FROM people WHERE id = $1", [w.p.cat]), "and the login comes off").toBeNull();
    },
    [
      { name: "a NULL login fails open", mutate: breakFunction("public.remove_person(uuid)", "COALESCE(p.account_id = (SELECT auth.uid()), false)", "p.account_id = (SELECT auth.uid())"), fails: "nor someone with no login" },
      { name: "results don't matter", mutate: breakFunction("private.person_leaves(uuid)", "IF p.state <> 'member' AND NOT v_has_results THEN", "IF p.state <> 'member' THEN"), fails: "one with results is removed too" },
      {
        name: "the login stays",
        mutate: async (db) => {
          await db.sql("ALTER TABLE people DROP CONSTRAINT people_invited_no_account");
          await db.mutateFunction("private.person_leaves(uuid)", "SET account_id = NULL, state", "SET state");
        },
        fails: "the login comes off",
      },
    ],
  );

  rule(
    "58: a crew that loses its last member",
    async (db) => {
      const zed = await db.login("Zed");
      const crew = await db.oneAs<string>(zed, "SELECT create_crew('Small')");
      const zedP = await db.one<string>("SELECT id FROM people WHERE crew_id = $1", [crew]);
      await db.as(zed, "SELECT add_person($1, 'Ivy', 'ivy@guard.test')", [crew]);
      const [other] = await member(db, crew, "Other", "admin");
      const deleted = () => db.one("SELECT deleted_at IS NOT NULL FROM crews WHERE id = $1", [crew]);
      const purges = () => db.one("SELECT count(*) FROM events WHERE kind = 'crew_purge'");
      await db.as(zed, "SELECT remove_person($1)", [zedP]);
      expect([await deleted(), await purges()], "a member is left: nothing happens").toEqual([false, 0]);
      const otherP = await db.one<string>("SELECT id FROM people WHERE account_id = $1", [other.id]);
      expect(await refusal(db.as(other, "SELECT remove_person($1)", [otherP])), "the last one who has joined can't leave").toBe("55000 only_member");
      expect(await deleted(), "and the crew stays").toBe(false);
      await db.sql("DELETE FROM auth.users WHERE id = $1", [other.id]);
      expect([await deleted(), await purges()], "the last one deletes their account: deleted, one purge").toEqual([true, 1]);
    },
    [{ name: "nothing notices", mutate: noop("private.crew_last_member()", "RETURN NULL"), fails: "the last one deletes their account" }],
  );

  rule(
    "29: a deleted crew",
    async (db) => {
      const w = await world(db);
      const reach = async (l: Login) => (await db.rowsAs(l, "SELECT id FROM crews WHERE id = $1", [w.crew])).length;
      await db.as(w.ann, "UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      expect([await reach(w.ann), await reach(w.dan)], "its admin still reaches it, a member doesn't").toEqual([1, 0]);
      expect(await refusal(db.as(w.ann, "SELECT create_trip($1, 'No')", [w.crew])), "nothing starts in it").toBe("42501");
      expect(await refusal(newGame(db, w.ann, { crew_id: w.crew })), "not a game either").toBe("42501");
      expect(await db.one("SELECT (run_after - c.deleted_at) = interval '30 days' FROM events e, crews c WHERE e.kind = 'crew_purge' AND c.id = $1", [w.crew]), "a purge is queued 30 days out").toBe(true);
      expect(await changed(db.as(w.ann, "UPDATE crews SET deleted_at = NULL WHERE id = $1", [w.crew])), "she brings it back").toBe(1);
      expect(await reach(w.dan)).toBe(1);
      await db.as(w.ann, "UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      const now = (l: Login) => refusal(db.as(l, "SELECT delete_crew_now($1)", [w.crew]));
      expect([await now(w.eve), await now(w.dan)], "only an admin deletes it at once").toEqual(["42501", "42501"]);
      expect(await now(w.fay), "any one admin does").toBe("accepted");
      await db.service("SELECT purge_crew($1)", [w.crew]);
      expect(await db.one("SELECT (SELECT count(*) FROM crews WHERE id = $1) + (SELECT count(*) FROM games WHERE crew_id = $1)", [w.crew])).toBe(0);
    },
    [
      {
        name: "an admin loses sight of it",
        mutate: run("ALTER POLICY crews_select ON crews USING (id IN (SELECT private.my_crew_ids()))"),
        fails: "its admin still reaches it",
      },
      { name: "anyone deletes it at once", mutate: breakFunction("public.delete_crew_now(uuid)", "IF NOT private.is_crew_admin(p_crew_id) THEN", "IF false THEN"), fails: "only an admin deletes it at once" },
    ],
  );

  rule(
    "45: the time of deletion is the database's",
    async (db) => {
      const w = await world(db);
      const set = (v: string) => db.as(w.ann, `UPDATE crews SET deleted_at = ${v} WHERE id = $1`, [w.crew]);
      await set("'2020-01-01'");
      expect(await db.one("SELECT deleted_at > now() - interval '1 minute' FROM crews WHERE id = $1", [w.crew]), "a client's date is replaced by now").toBe(true);
      await set("NULL");
      await set("now()");
      expect(await db.one("SELECT count(*) FROM events WHERE kind = 'crew_purge'"), "deleted twice, two purges").toBe(2);
    },
    [
      { name: "the client's date stands", mutate: noop("private.crew_delete_stamp()"), fails: "a client's date" },
      { name: "one purge per crew", mutate: breakFunction("private.queue_crew_purge()", "NEW.id::text || ':' || extract(epoch FROM NEW.deleted_at)::text", "NEW.id::text"), fails: "deleted twice, two purges" },
    ],
  );

  rule(
    "37: a crew with played games can be purged",
    async (db) => {
      const old = id();
      const fixture = async (crew: string, when: string) => {
        await db.sql(`INSERT INTO crews (id, name, deleted_at) VALUES ($1, 'Gone', ${when})`, [crew]);
        const p = await db.one<string>("INSERT INTO people (crew_id, account_id, name, state, role) VALUES ($1, $2, 'P', 'member', 'admin') RETURNING id", [crew, (await db.login(`P ${crew}`)).id]);
        const g = await db.one<string>("INSERT INTO games (crew_id, game_type_id, name, created_by) VALUES ($1, 'gtt_stroke_play', 'G', $2) RETURNING id", [crew, p]);
        const s = await seat(db, g, { person_id: p });
        await db.sql(SCORE, [g, s, "1", 4]);
      };
      const left = (crew: string) => db.one("SELECT (SELECT count(*) FROM crews WHERE id = $1) + (SELECT count(*) FROM people WHERE crew_id = $1) + (SELECT count(*) FROM games WHERE crew_id = $1)", [crew]);
      const [fresh, plain] = [id(), id()];
      await fixture(old, "now() - interval '31 days'");
      await fixture(fresh, "now()");
      await fixture(plain, "NULL");
      const purge = async (crew: string) => (await db.service("SELECT purge_crew($1) AS done", [crew])).rows[0].done;
      expect(await purge(fresh), "deleted a moment ago: not yet").toBe(false);
      expect(await left(fresh)).toBe(3);
      expect(await purge(old), "31 days ago: purged").toBe(true);
      expect(await left(old), "and nothing of it is left").toBe(0);
      expect(await refusal(db.service("DELETE FROM crews WHERE id = $1", [plain])), "a plain DELETE works too").toBe("accepted");
      expect(await left(plain)).toBe(0);
    },
    [
      {
        name: "keys to people aren't deferrable",
        mutate: async (db) => {
          const keys = await db.sql<{ t: string; c: string }>("SELECT conrelid::regclass::text AS t, conname AS c FROM pg_constraint WHERE contype = 'f' AND confrelid = 'people'::regclass AND condeferrable");
          if (keys.length === 0) throw new Error("no deferrable key to break");
          for (const { t, c } of keys) await db.sql(`ALTER TABLE ${t} ALTER CONSTRAINT ${c} NOT DEFERRABLE`);
        },
        fails: "a plain DELETE works too",
      },
    ],
  );

  rule(
    "38: a result isn't deleted with what holds it",
    async (db) => {
      const w = await world(db);
      const empty = await db.oneAs<string>(w.bob, "SELECT create_trip($1, 'Empty')", [w.crew]);
      await goLive(db, w.tripGame);
      await db.as(w.bob, SCORE, [w.tripGame, w.seat[w.tripGame].bob, "1", 4]);
      const trip = (t: string) => refusal(db.as(w.bob, "SELECT delete_trip($1)", [t]));
      expect(await trip(w.trip), "a trip with a played game stays").toBe("55000 trip_started");
      expect(await trip(empty), "an unplayed one goes").toBe("accepted");
      expect(await refusal(db.as(w.bob, "DELETE FROM trips WHERE id = $1", [w.trip])), "no client deletes a trip row").toBe("42501");
      expect(await refusal(db.as(w.bob, "DELETE FROM games WHERE id = $1", [w.tripGame])), "or a game row").toBe("42501");
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.compGame, w.p.cat]);
      await goLive(db, w.compGame);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].bob, "1", 4]);
      const game = (l: Login) => refusal(db.as(l, "SELECT delete_game($1)", [w.compGame]));
      expect(await game(w.cat), "a played competition game: not its own organizer").toBe("42501 game_started");
      expect(await game(w.bob), "but the competition's").toBe("accepted");
    },
    [
      { name: "a played trip deletes", mutate: breakFunction("public.delete_trip(uuid)", "g.trip_id = p_trip_id AND g.started_at IS NOT NULL", "false"), fails: "a trip with a played game stays" },
      { name: "a played game deletes", mutate: breakFunction("public.delete_game(uuid)", "IF g.started_at IS NOT NULL AND", "IF false AND"), fails: "not its own organizer" },
      { name: "clients delete games", mutate: run("GRANT DELETE ON games TO authenticated"), fails: "or a game row" },
    ],
  );

  rule(
    "30: a competition with a result isn't deleted",
    async (db) => {
      const w = await world(db);
      const spare = await db.oneAs<string>(w.bob, "SELECT create_competition($1, 'Spare', 'cup', 'head_to_head')", [w.crew]);
      const del = (c: string) => refusal(db.as(w.bob, "SELECT delete_competition($1)", [c]));
      expect(await del(spare), "an unplayed one goes").toBe("accepted");
      await goLive(db, w.compGame);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].bob, "1", 4]);
      expect(await del(w.comp), "a played one stays").toBe("55000 competition_started");
      expect(await refusal(db.as(w.bob, "DELETE FROM competitions WHERE id = $1", [w.comp])), "no client deletes the row").toBe("42501");
    },
    [{ name: "started isn't checked", mutate: breakFunction("public.delete_competition(uuid)", "g.competition_id = p_competition_id AND g.started_at IS NOT NULL", "false"), fails: "a played one stays" }],
  );

  rule(
    "31: a competition leaves its trip",
    async (db) => {
      const w = await world(db);
      // Ordinary on a past trip: someone still Suggested, and someone who has since left the crew.
      const sam = await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
      await db.sql("INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $4, now()), ($1, $3, $4, now())", [w.trip, sam, w.p.dan, w.crew]);
      await db.sql("UPDATE trips SET start_date = '2020-01-01', end_date = '2020-01-02' WHERE id = $1", [w.trip]);
      await db.as(w.dan, "SELECT remove_person($1)", [w.p.dan]);
      expect(await db.one("SELECT count(*) FROM trip_people WHERE person_id = $1", [w.p.dan]), "he is still on the past trip").toBe(1);
      const seen = async () => (await db.rowsAs(w.cat, "SELECT id FROM games WHERE id = $1", [w.tripCompGame])).length;
      expect(await seen()).toBe(1);
      expect(await refusal(db.as(w.bob, "UPDATE competitions SET trip_id = NULL WHERE id = $1", [w.tripComp])), "it detaches").toBe("accepted");
      expect(await db.one("SELECT trip_id FROM games WHERE id = $1", [w.tripCompGame]), "its games leave the trip").toBeNull();
      expect((await db.sql("SELECT person_id FROM competition_people WHERE competition_id = $1", [w.tripComp])).map((r) => r.person_id).sort(), "its invited people are Who's in").toEqual([w.p.ann, w.p.bob, w.p.cat].sort());
      expect(await seen(), "and the same people still see it").toBe(1);
      expect(await refusal(db.as(w.bob, "UPDATE competitions SET trip_id = $1 WHERE id = $2", [w.trip, w.tripComp])), "it doesn't go back").toBe("55000");
    },
    [
      { name: "the games stay behind", mutate: breakFunction("private.competition_detach_games()", "UPDATE public.games SET trip_id = NULL WHERE", "UPDATE public.games SET trip_id = NULL WHERE false AND"), fails: "its games leave the trip" },
      { name: "everyone is copied", mutate: breakFunction("private.competition_home_guard()", "AND p.left_at IS NULL AND p.state <> 'suggested'", ""), fails: "it detaches" },
    ],
  );

  rule(
    "50: the admin's list, and the admin's delete",
    async (db) => {
      const w = await world(db);
      const events = (l: Login) => db.rowsAs(l, "SELECT kind, name, organizers, people, has_results FROM crew_events($1) ORDER BY name", [w.crew]);
      expect(await events(w.fay), "an admin sees names, not insides").toEqual([
        { kind: "competition", name: "Crew Cup", organizers: ["Bob"], people: 3, has_results: false },
        { kind: "trip", name: "The Trip", organizers: ["Bob"], people: 4, has_results: false },
        { kind: "competition", name: "Trip Cup", organizers: ["Bob"], people: 0, has_results: false },
      ]);
      expect(await refusal(events(w.dan)), "a member is refused").toBe("42501");
      const trip = (t: string) => refusal(db.as(w.fay, "SELECT delete_trip($1)", [t]));
      const comp = (c: string) => refusal(db.as(w.fay, "SELECT delete_competition($1)", [c]));
      expect(await comp(w.tripComp), "an admin who isn't in it deletes a competition").toBe("accepted");
      expect(await db.sql("SELECT trip_id, competition_id FROM games WHERE id = $1", [w.tripCompGame]), "its game stays on the trip").toEqual([{ trip_id: w.trip, competition_id: null }]);
      const spare = await db.oneAs<string>(w.bob, "SELECT create_trip($1, 'Spare')", [w.crew]);
      expect(await trip(spare), "and a trip").toBe("accepted");
      for (const g of [w.tripGame, w.compGame]) {
        await goLive(db, g);
        await db.as(w.bob, SCORE, [g, w.seat[g].bob, "1", 4]);
      }
      expect([await trip(w.trip), await comp(w.comp)], "a played one of either stays").toEqual(["55000 trip_started", "55000 competition_started"]);
    },
    [
      { name: "anyone gets the list", mutate: breakFunction("public.crew_events(uuid,date,uuid,integer)", "IF NOT private.is_crew_admin(p_crew_id) THEN", "IF false THEN"), fails: "a member is refused" },
      { name: "an admin can't delete a trip", mutate: breakFunction("public.delete_trip(uuid)", "OR private.is_crew_admin", "OR false AND private.is_crew_admin"), fails: "and a trip" },
      { name: "an admin can't delete a competition", mutate: breakFunction("public.delete_competition(uuid)", "OR private.is_crew_admin", "OR false AND private.is_crew_admin"), fails: "deletes a competition" },
      { name: "the guard isn't told", mutate: breakFunction("public.delete_competition(uuid)", "PERFORM private.signal_on('deleting_competition', p_competition_id);", ""), fails: "deletes a competition" },
    ],
  );
});

describe("names", () => {
  const addName = (db: GuardDb, l: Login, comp: string, name: string, nameId: string = id()) =>
    refusal(db.as(l, "INSERT INTO competition_names (id, competition_id, name) VALUES ($1, $2, $3)", [nameId, comp, name]));
  const seatName = (db: GuardDb, l: Login, game: string, name: string) =>
    refusal(db.as(l, "INSERT INTO game_players (game_id, competition_name_id) VALUES ($1, $2)", [game, name]));

  rule(
    "36: a name goes in by the competition's organizers",
    async (db) => {
      const w = await world(db);
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.compGame, w.p.cat]);
      expect(await addName(db, w.bob, w.comp, "Kid"), "its organizer adds one before play").toBe("accepted");
      expect([await addName(db, w.cat, w.comp, "No"), await addName(db, w.dan, w.comp, "No")], "a game's organizer and an outsider don't").toEqual(["42501", "42501"]);
      await goLive(db, w.compGame);
      await db.as(w.bob, SCORE, [w.compGame, w.seat[w.compGame].bob, "1", 4]);
      expect(await addName(db, w.bob, w.comp, "Late Kid"), "and during it").toBe("accepted");
      expect(await db.one("SELECT count(*) FROM pg_proc WHERE proname = 'add_names'")).toBe(0);
    },
    [
      {
        name: "whoever sees it adds one",
        mutate: run("ALTER POLICY competition_names_insert ON competition_names WITH CHECK (competition_id IN (SELECT private.my_open_competition_ids()))"),
        fails: "a game's organizer and an outsider don't",
      },
    ],
  );

  rule(
    "59: a competition's names",
    async (db) => {
      const w = await world(db);
      const g = w.compGame;
      const [kid, other] = [id(), id()];
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [g, w.p.cat]);
      expect(await addName(db, w.bob, w.comp, "Kid", kid)).toBe("accepted");
      expect(await addName(db, w.bob, w.comp, "kID"), "unique whatever the case").toBe("23505");
      const comp2 = await db.oneAs<string>(w.bob, "SELECT create_competition($1, 'Second Cup', 'cup', 'head_to_head')", [w.crew]);
      await addName(db, w.bob, comp2, "Zoe", other);
      expect(await refusal(db.as(w.cat, "INSERT INTO game_players (game_id, name) VALUES ($1, 'Typed')", [g])), "a competition game takes no typed name").toBe("55000 typed_name_in_competition");
      expect(await seatName(db, w.cat, g, kid), "a game's organizer seats the competition's").toBe("accepted");
      expect(await seatName(db, w.cat, g, other), "not another competition's").toBe("55000 name_other_competition");
      expect(await seatName(db, w.cat, w.crewGame, kid), "nor in a game outside any").toBe("55000 name_other_competition");
      const team = (n: string) => refusal(db.as(w.bob, "INSERT INTO team_members (competition_id, competition_name_id, team_id) VALUES ($1, $2, $3)", [w.comp, n, w.red]));
      expect([await team(kid), await team(other)], "it goes on a team, another's doesn't").toEqual(["accepted", "23503"]);

      const kidSeat = await db.one<string>("SELECT id FROM game_players WHERE game_id = $1 AND competition_name_id = $2", [g, kid]);
      await goLive(db, g);
      expect(await refusal(db.as(w.bob, SCORE, [g, kidSeat, "1", 5])), "the organizer scores for it").toBe("accepted");
      for (const s of [kidSeat, w.seat[g].bob])
        await db.as(w.bob, "INSERT INTO game_results (game_id, player_id, value_kind, raw_score, position) VALUES ($1, $2, 'rank', 5, 1)", [g, s]);
      await db.as(w.bob, "UPDATE games SET status = 'complete' WHERE id = $1", [g]);
      const team_of = (s: string) => db.one("SELECT credited_team_id FROM game_results WHERE player_id = $1", [s]);
      expect([await team_of(kidSeat), await team_of(w.seat[g].bob)], "its result is its team's, the one beside it his own").toEqual([w.red, w.blue]);
      expect(await db.one("SELECT count(*) FROM game_credited_roster WHERE game_id = $1 AND competition_name_id = $2", [g, kid]), "it is on the credited roster").toBe(1);
      await writeStandings(db, w.stage, [{ competition_name_id: kid, position: 1, points: 3 }]);
      expect(await db.rowsAs(w.cat, "SELECT competition_name_id, points FROM competition_standings WHERE stage_id = $1", [w.stage]), "and can stand in the standings").toEqual([{ competition_name_id: kid, points: 3 }]);
      expect(await db.one("SELECT count(*) FROM people WHERE name = 'Kid'"), "it is not in the crew").toBe(0);
    },
    [
      { name: "typed names get in", mutate: breakFunction("private.game_player_in_pool()", "IF NEW.name IS NOT NULL AND", "IF false AND"), fails: "takes no typed name" },
      { name: "any competition's name is seated", mutate: breakFunction("private.game_player_in_pool()", "cn.id = NEW.competition_name_id AND cn.competition_id = g.competition_id", "cn.id = NEW.competition_name_id"), fails: "not another competition's" },
      { name: "a name is seated anywhere", mutate: breakFunction("private.game_player_in_pool()", "ELSIF NEW.competition_name_id IS NOT NULL THEN", "ELSIF false THEN"), fails: "nor in a game outside any" },
      { name: "names get no credit", mutate: run("DROP TRIGGER finish_stamps ON games"), fails: "its result is its team's" },
    ],
  );

  rule(
    "60: renaming and removing a name",
    async (db) => {
      const w = await world(db);
      const [free, seated, rostered] = [id(), id(), id()];
      await db.sql("INSERT INTO game_organizers (game_id, person_id) VALUES ($1, $2)", [w.compGame, w.p.cat]);
      for (const [n, name] of [[free, "Free"], [seated, "Seated"], [rostered, "Rostered"]]) await addName(db, w.bob, w.comp, name, n);
      const rename = (l: Login) => changed(db.as(l, "UPDATE competition_names SET name = 'New' WHERE id = $1", [free]));
      expect(await rename(w.cat), "a game's organizer doesn't rename one").toBe(0);
      expect(await rename(w.bob), "the competition's does").toBe(1);
      expect((await db.rowsAs<{ name: string }>(w.fay, "SELECT name FROM crew_event_people($1)", [w.comp])).map((r) => r.name), "the admin's list has the names").toEqual(["Ann", "Bob", "Cat", "New", "Rostered", "Seated"]);
      await seat(db, w.compGame, { competition_name_id: seated });
      await db.as(w.bob, "INSERT INTO team_members (competition_id, competition_name_id, team_id) VALUES ($1, $2, $3)", [w.comp, rostered, w.red]);
      const g2 = await newGame(db, w.bob, { crew_id: w.crew, competition_id: w.comp, stage_id: w.stage });
      await goLive(db, g2);
      await db.as(w.bob, "UPDATE games SET status = 'complete' WHERE id = $1", [g2]);
      expect(await db.sql("SELECT (SELECT count(*) FROM game_players WHERE competition_name_id = $1) AS seats, (SELECT count(*) FROM game_credited_roster WHERE competition_name_id = $1) AS rosters", [rostered])).toEqual([{ seats: 0, rosters: 1 }]);
      const remove = (n: string) => refusal(db.as(w.bob, [NOW, `DELETE FROM competition_names WHERE id = '${n}'`]));
      expect(await remove(seated), "a seated one stays, and says why").toBe("55000 name_seated");
      expect(await remove(rostered), "one with a result stays, and says why").toBe("55000 name_has_results");
      expect(await remove(free), "an unused one goes").toBe("accepted");
    },
    [
      {
        name: "whoever sees it renames",
        mutate: run("ALTER POLICY competition_names_update ON competition_names USING (competition_id IN (SELECT private.my_open_competition_ids())) WITH CHECK (true)"),
        fails: "a game's organizer doesn't rename one",
      },
      { name: "seats aren't looked at", mutate: breakFunction("private.name_in_use()", "gp.competition_name_id = OLD.id", "false"), fails: "a seated one stays" },
      { name: "rosters aren't looked at", mutate: breakFunction("private.name_in_use()", "WHERE r.competition_name_id = OLD.id", "WHERE false", 2), fails: "one with a result stays" },
    ],
  );

  rule(
    "61: names and moving games",
    async (db) => {
      const w = await world(db);
      const typed = await newGame(db, w.bob, { crew_id: w.crew });
      await seat(db, typed, { name: "Typed" });
      const move = (c: string | null, s: string | null, g: string) => refusal(db.as(w.bob, "UPDATE games SET competition_id = $1, stage_id = $2 WHERE id = $3", [c, s, g]));
      expect(await move(w.comp, w.stage, typed), "a typed name keeps a game out").toBe("55000 typed_name_in_competition");
      const [kid, tripKid] = [id(), id()];
      await addName(db, w.bob, w.comp, "Kid", kid);
      expect(await seatName(db, w.bob, w.compGame, kid)).toBe("accepted");
      expect(await move(null, null, w.compGame), "a competition's name keeps one in").toBe("55000 name_other_competition");
      await addName(db, w.bob, w.tripComp, "Trip Kid", tripKid);
      const s = await seat(db, w.tripCompGame, { competition_name_id: tripKid });
      expect(await refusal(db.as(w.bob, "SELECT delete_competition($1)", [w.tripComp])), "deleting a trip's competition").toBe("accepted");
      expect(await db.sql("SELECT name, competition_name_id FROM game_players WHERE id = $1", [s]), "leaves its name with the game").toEqual([{ name: "Trip Kid", competition_name_id: null }]);
    },
    [
      { name: "typed names come in", mutate: breakFunction("private.game_home_guard()", "gp.game_id = NEW.id AND gp.name IS NOT NULL", "false"), fails: "a typed name keeps a game out" },
      { name: "names go out", mutate: breakFunction("private.game_home_guard()", "gp.game_id = NEW.id AND gp.competition_name_id IS NOT NULL", "false"), fails: "keeps one in" },
      { name: "the delete hands nothing over", mutate: breakFunction("public.delete_competition(uuid)", "WHERE cn.id = gp.competition_name_id AND", "WHERE false AND cn.id = gp.competition_name_id AND"), fails: "deleting a trip's competition" },
    ],
  );
});

import { randomUUID } from "node:crypto";
import { describe, expect } from "vitest";
import { breakFunction, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { add, queue } from "./invites";
import { goLive, member, newGame, SCORE, seat, world, type World } from "./world";

/** Section 16, rows 169 to 175: Members (P3-04, P3-14, migration 021). */

const PAST = "public.past_members(uuid,text,text,uuid,integer)";
const BACK = "public.invite_past_member(uuid,text)";
const BRING = "private.bring_back(uuid,uuid)";
const WAITING = "public.people_waiting(uuid,timestamp with time zone,uuid,integer)";
const REVIEW = "public.review_suggested(uuid,boolean,uuid)";
const INVITED = "private.invited_as(uuid,uuid)";
const LINK = "public.crew_invite(uuid,uuid)";
const MAKE = "public.create_crew_from_game(uuid,text,text,text,jsonb,uuid)";
const MINE = "public.my_crews()";
const LEAVE = "public.remove_person(uuid)";

interface Past { id: string; name: string; games: number; last_played: string | null }
interface Waiting { id: string; name: string; email: string | null; by_link: boolean; suggested_by: string | null; invited_as: string | null; asked_at: string }

const past = (db: GuardDb, l: Login, crew: string, name: string | null = null) => db.rowsAs<Past & Record<string, unknown>>(l, "SELECT * FROM past_members($1, $2)", [crew, name]);
const waiting = (db: GuardDb, l: Login, crew: string) => db.rowsAs<Waiting & Record<string, unknown>>(l, "SELECT * FROM people_waiting($1)", [crew]);
const back = (db: GuardDb, l: Login, person: string, email: string) => refusal(db.as(l, "SELECT invite_past_member($1, $2)", [person, email]));
const review = (db: GuardDb, l: Login, person: string, yes: boolean, as: string | null = null) => refusal(db.as(l, "SELECT review_suggested($1, $2, $3)", [person, yes, as]));
const suggest = (db: GuardDb, l: Login, crew: string, name: string, email = `${name.toLowerCase()}@guard.test`) => db.oneAs<string>(l, "SELECT suggest_person($1, $2, $3)", [crew, name, email]);
const crewLink = (db: GuardDb, l: Login, crew: string, replaces: string | null = null) => db.oneAs<string>(l, "SELECT crew_invite($1, $2)", [crew, replaces]);
const ask = (db: GuardDb, l: Login, token: string) => db.oneAs<string>(l, "SELECT request_to_join($1)", [token]);
const remove = (db: GuardDb, w: World, person: string) => db.as(w.ann, "SELECT remove_person($1)", [person]);
const person = async (db: GuardDb, id: string) =>
  (await db.sql("SELECT p.name, p.state, p.role, p.account_id, p.left_at, k.email FROM people p LEFT JOIN person_contacts k ON k.person_id = p.id WHERE p.id = $1", [id]))[0];
const results = (db: GuardDb, id: string) => db.one<number>("SELECT count(*) FROM game_players WHERE person_id = $1", [id]);
const archive = (db: GuardDb, crew: string, on = true) => db.sql("UPDATE crews SET archived_at = CASE WHEN $2 THEN now() END WHERE id = $1", [crew, on]);

/** All four of the crew's games are finished, and so is the trip. Cat was in each. */
async function playedOut(db: GuardDb, w: World) {
  await db.sql("UPDATE games SET status = 'complete', finished_at = '2025-06-01T12:00:00Z' WHERE crew_id = $1", [w.crew]);
  await db.sql("UPDATE games SET finished_at = '2025-08-01T12:00:00Z' WHERE id = $1", [w.tripGame]);
  await db.sql("UPDATE trips SET start_date = '2025-07-30', end_date = '2025-08-02' WHERE id = $1", [w.trip]);
}

describe("past members", () => {
  rule(
    "169: an admin sees past members, with how many games and when",
    async (db) => {
      const w = await world(db);
      await playedOut(db, w);
      await goLive(db, w.crewGame);
      await db.as(w.cat, SCORE, [w.crewGame, w.seat[w.crewGame].cat, "1", 4]);      // so they keep their seat in it
      await remove(db, w, w.p.cat);
      await remove(db, w, w.p.gus);
      const [cat, gus] = await past(db, w.ann, w.crew);
      expect([cat.id, cat.games, new Date(cat.last_played!).getTime()], "finished games, on a trip too, and the last of them").toEqual([w.p.cat, 3, Date.parse("2025-08-01T12:00:00Z")]);
      expect([gus.name, gus.games, gus.last_played], "someone who never played").toEqual(["Gus", 0, null]);
      expect((await past(db, w.ann, w.crew, " cAT ")).map((p) => p.name), "by name, whatever its capitals and spaces").toEqual(["Cat"]);
      expect(await past(db, w.ann, w.crew, "Ca"), "the whole name").toEqual([]);
      const page = async (after: Past | null) => (await db.rowsAs(w.ann, "SELECT name FROM past_members($1, NULL, $2, $3, 1)", [w.crew, after?.name ?? null, after?.id ?? null])).map((r) => r.name);
      expect([await page(null), await page(cat), await page(gus)], "a page at a time").toEqual([["Cat"], ["Gus"], []]);
      for (const l of [w.dan, w.eve]) expect(await refusal(past(db, l, w.crew)), "nobody else").toBe("42501");
      await archive(db, w.crew);
      expect((await past(db, w.ann, w.crew)).length, "an archived crew's can be looked at").toBe(2);
    },
    [
      { name: "a game that is on counts", mutate: breakFunction(PAST, "AND g.status = 'complete'", ""), fails: "finished games" },
      { name: "everyone in the crew", mutate: breakFunction(PAST, "AND x.state = 'former'", ""), fails: "finished games" },
      { name: "capitals count", mutate: breakFunction(PAST, "lower(btrim(x.name)) = lower(btrim(p_name))", "x.name = p_name"), fails: "whatever its capitals" },
      { name: "no next page", mutate: breakFunction(PAST, "(p_after_id IS NULL OR (x.name, x.id) > (p_after_name, p_after_id))", "true"), fails: "a page at a time" },
      { name: "any member", mutate: breakFunction(PAST, "private.my_admin_crew_ids()", "private.my_crew_ids()"), fails: "nobody else" },
    ],
  );

  rule(
    "170: a past member is invited back as the same person",
    async (db) => {
      const w = await world(db);
      await playedOut(db, w);
      await db.as(w.ann, "UPDATE people SET role = 'admin' WHERE id = $1", [w.p.cat]);
      await remove(db, w, w.p.cat);
      const had = await results(db, w.p.cat);
      for (const l of [w.dan, w.eve]) expect(await back(db, l, w.p.cat, "cat@new.test"), "only an admin").toBe("42501");
      expect(await back(db, w.ann, w.p.cat, "nonsense"), "a bad email").toBe("55000 email_invalid");
      for (const taken of ["ivy@guard.test", w.dan.email]) expect(await back(db, w.ann, w.p.cat, taken), "one of someone here").toBe("55000 email_in_crew");
      await archive(db, w.crew);
      expect(await back(db, w.ann, w.p.cat, "cat@new.test"), "an archived crew takes nobody").toBe("55000 crew_ended");
      await archive(db, w.crew, false);
      expect((await person(db, w.p.cat)).state, "and each of those changed nothing").toBe("former");

      expect(await back(db, w.ann, w.p.cat, " Cat@New.test ")).toBe("accepted");
      expect(await person(db, w.p.cat), "the same row, invited, as a member").toEqual({ name: "Cat", state: "pending", role: "member", account_id: null, left_at: null, email: "cat@new.test" });
      expect(await queue(db, w.ann, w.crew, [w.p.cat]), "and an invite can go").toEqual(["queued"]);
      for (const p of [w.p.cat, w.p.dan]) expect(await back(db, w.ann, p, "x@new.test"), "only a past member").toBe("55000 person_not_past");

      const cat = await db.login("Cat Again");
      const token = await db.oneAs<string>(w.ann, "SELECT person_invite($1)", [w.p.cat]);
      await db.as(cat, "SELECT accept_invite($1)", [token]);
      expect([(await person(db, w.p.cat)).account_id, await results(db, w.p.cat), had > 0], "joined: their results are there").toEqual([cat.id, had, true]);
      const games = await db.rowsAs(cat, "SELECT id FROM games WHERE id = $1", [w.tripGame]);
      expect(games.length, "and the games of a trip they were on").toBe(1);
    },
    [
      { name: "any member", mutate: breakFunction(BACK, "NOT private.is_crew_admin(v_crew)", "v_crew NOT IN (SELECT private.my_crew_ids())"), fails: "only an admin" },
      { name: "an archived crew too", mutate: breakFunction(BACK, "v_crew NOT IN (SELECT private.my_active_crew_ids())", "false"), fails: "an archived crew takes nobody" },
      { name: "still marked as gone", mutate: run("ALTER TABLE people DROP CONSTRAINT IF EXISTS people_former_iff_left", "DO $$ DECLARE c record; BEGIN FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'people'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%left_at%' LOOP EXECUTE format('ALTER TABLE people DROP CONSTRAINT %I', c.conname); END LOOP; END $$", "DO $$ BEGIN EXECUTE replace(pg_get_functiondef('private.bring_back(uuid,uuid)'::regprocedure), 'left_at = NULL, ', ''); END $$"), fails: "the same row" },
      { name: "anyone is brought back", mutate: breakFunction(BRING, "AND state = 'former'", ""), fails: "only a past member" },
    ],
  );

  rule(
    "171: a request is approved as a past member",
    async (db) => {
      const w = await world(db);
      await playedOut(db, w);
      await remove(db, w, w.p.cat);
      await remove(db, w, w.p.bob);
      const had = await results(db, w.p.cat);
      const cathy = await db.login("Cathy");
      const asked = await ask(db, cathy, await crewLink(db, w.ann, w.crew));
      await db.sql("INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, NULL)", [w.trip, asked, w.crew]);
      const elsewhere = await db.one<string>("INSERT INTO people (crew_id, name, state, left_at) SELECT crew_id, 'Cat', 'former', now() FROM people WHERE account_id = $1 RETURNING id", [w.eve.id]);
      expect(await review(db, w.dan, asked, true, w.p.cat), "only an admin").toBe("42501");
      for (const wrong of [elsewhere, w.p.dan, randomUUID()]) expect(await review(db, w.ann, asked, true, wrong), "a past member of this crew").toBe("55000 person_not_past");
      expect((await person(db, asked)).state, "and they still wait").toBe("suggested");

      expect(await review(db, w.ann, asked, true, w.p.cat)).toBe("accepted");
      expect(await person(db, w.p.cat), "asked by the link: the login is on that person, and they're in").toEqual({ name: "Cat", state: "member", role: "member", account_id: cathy.id, left_at: null, email: null });
      expect([await person(db, asked), await results(db, w.p.cat), had > 0], "one person, with their results").toEqual([undefined, had, true]);
      expect(await db.one("SELECT count(*) FROM trip_people WHERE trip_id = $1 AND person_id = $2", [w.trip, w.p.cat]), "and the trip they were listed on").toBe(1);

      const next = await db.oneAs<string>(w.ann, "SELECT create_trip($1, 'Next')", [w.crew]);
      const bobby = await suggest(db, w.dan, w.crew, "Bobby", "bob@new.test");
      await db.sql("INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, NULL)", [next, bobby, w.crew]);
      expect(await review(db, w.ann, bobby, true, w.p.bob)).toBe("accepted");
      expect([await person(db, bobby), await person(db, w.p.bob)], "a member's suggestion: that person is invited, at that email").toEqual([undefined, { name: "Bob", state: "pending", role: "member", account_id: null, left_at: null, email: "bob@new.test" }]);
      expect(await db.one("SELECT count(*) FROM trip_people WHERE trip_id = $1 AND person_id = $2", [next, w.p.bob]), "with the trip, too").toBe(1);

      await remove(db, w, w.p.bob);
      const taken = await suggest(db, w.dan, w.crew, "Robert", "ivy@guard.test");
      expect(await review(db, w.ann, taken, true, w.p.bob), "an email of someone here").toBe("55000 email_in_crew");
      expect([(await person(db, taken)).state, (await person(db, w.p.bob)).state], "changes neither").toEqual(["suggested", "former"]);

      const ivy = await db.login("Ivy");
      const asIvy = await ask(db, ivy, await crewLink(db, w.ann, w.crew));
      expect(await review(db, w.ann, asIvy, true, w.p.bob), "invited already, as someone else").toBe("55000 email_in_crew");
      expect(await review(db, w.ann, asIvy, true)).toBe("accepted");
      expect((await person(db, w.p.ivy)).account_id, "they are that person").toBe(ivy.id);

      expect(await review(db, w.ann, taken, false, w.p.bob), "dismissed").toBe("accepted");
      expect([await person(db, taken), (await person(db, w.p.bob)).state], "it goes, and brings nobody back").toEqual([undefined, "former"]);
    },
    [
      { name: "the past member isn't looked at", mutate: breakFunction(REVIEW, "IF p_as_past IS NOT NULL THEN\n    PERFORM", "IF false THEN\n    PERFORM"), fails: "a past member of this crew" },
      { name: "a past member of any crew", mutate: breakFunction(BRING, "AND crew_id = p_crew_id ", ""), fails: "a past member of this crew" },
      { name: "a suggestion's trips are lost", mutate: breakFunction(REVIEW, "FROM public.trip_people tp WHERE tp.person_id = p.id", "FROM public.trip_people tp WHERE false"), fails: "with the trip, too" },
      { name: "two answers to who they are", mutate: breakFunction(REVIEW, "IF p_as_past IS NOT NULL THEN\n        RAISE", "IF false THEN\n        RAISE"), fails: "invited already, as someone else" },
    ],
  );
});

describe("waiting for an admin", () => {
  rule(
    "172: an admin sees who is waiting, and their email only while they wait",
    async (db) => {
      const w = await world(db);
      const counts = async (l: Login) => (await db.rowsAs(l, "SELECT id, waiting FROM my_crews()")).find((c) => c.id === w.crew)?.waiting;
      expect([await waiting(db, w.ann, w.crew), await counts(w.ann)], "nobody").toEqual([[], 0]);
      const link = await crewLink(db, w.ann, w.crew);
      const gina = await db.login("Gina");
      const asked = await ask(db, gina, link);
      const sue = await suggest(db, w.dan, w.crew, "Sue");
      const ivy = await db.login("Ivy", false);
      const asIvy = await ask(db, ivy, link);
      const seen = async () => (await waiting(db, w.ann, w.crew)).map(({ name, email, by_link, suggested_by, invited_as }) => [name, email, by_link, suggested_by, invited_as]);
      expect(await seen(), "the first first: who, their email, and how they came").toEqual([
        ["Gina", "gina@guard.test", true, null, null],
        ["Sue", "sue@guard.test", false, "Dan", null],
        ["Ivy", null, true, null, null],
      ]);
      expect([await counts(w.ann), await counts(w.fay), await counts(w.dan)], "the number on Crews: an admin's, and 0 for a member").toEqual([3, 3, 0]);
      for (const l of [w.dan, gina, w.eve]) expect(await refusal(waiting(db, l, w.crew)), "nobody else").toBe("42501");
      const [first] = await waiting(db, w.ann, w.crew);
      expect((await db.rowsAs(w.ann, "SELECT name FROM people_waiting($1, $2, $3, 1)", [w.crew, first.asked_at, first.id])).map((r) => r.name), "the next page").toEqual(["Sue"]);

      await db.sql("UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1", [ivy.id]);
      expect((await seen())[2], "confirmed: their email, and who it is").toEqual(["Ivy", "ivy@guard.test", true, null, "Ivy"]);
      await db.sql("UPDATE auth.users SET email_confirmed_at = NULL WHERE id = $1", [ivy.id]);

      await review(db, w.ann, asked, true);
      await review(db, w.ann, sue, false);
      expect((await seen()).map(([name]) => name), "in, or dismissed: no admin sees their email").toEqual(["Ivy"]);
      expect(await db.rowsAs(w.ann, "SELECT 1 FROM person_contacts WHERE person_id = ANY ($1)", [[asked, sue]]), "anywhere").toEqual([]);
      expect(await review(db, w.ann, asIvy, true)).toBe("accepted");
      expect([(await person(db, w.p.ivy)).state, (await person(db, asIvy)).state], "an email nobody confirmed isn't the invited person").toEqual(["pending", "member"]);

      await suggest(db, w.dan, w.crew, "Lee");
      await archive(db, w.crew);
      expect([await counts(w.ann), (await waiting(db, w.ann, w.crew)).length], "archived: nothing to answer, and it can still be looked at").toEqual([0, 1]);
      await db.sql("UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      expect(await refusal(waiting(db, w.ann, w.crew)), "deleted: nobody").toBe("42501");
    },
    [
      { name: "an email nobody confirmed is shown", mutate: breakFunction(WAITING, "AND u.email_confirmed_at IS NOT NULL", ""), fails: "the first first" },
      { name: "everyone in the crew", mutate: breakFunction(WAITING, "AND p.state = 'suggested'", ""), fails: "nobody" },
      { name: "any member", mutate: breakFunction(WAITING, "private.my_admin_crew_ids()", "private.my_crew_ids()"), fails: "nobody else" },
      { name: "no next page", mutate: breakFunction(WAITING, "(p_after_id IS NULL OR (p.created_at, p.id) > (p_after_at, p_after_id))", "true"), fails: "the next page" },
      { name: "a deleted crew's admin", mutate: breakFunction(WAITING, "p_crew_id NOT IN (SELECT private.my_admin_crew_ids())", "NOT private.is_crew_admin(p_crew_id)"), fails: "deleted: nobody" },
      { name: "a member has a number", mutate: breakFunction(MINE, "WHEN m.is_admin AND c.archived_at IS NULL", "WHEN c.archived_at IS NULL"), fails: "the number on Crews" },
      { name: "an archived crew has one", mutate: breakFunction(MINE, "WHEN m.is_admin AND c.archived_at IS NULL", "WHEN m.is_admin"), fails: "archived: nothing to answer" },
      { name: "an email nobody confirmed is matched", mutate: breakFunction(INVITED, "AND u.email_confirmed_at IS NOT NULL", ""), fails: "the first first" },
    ],
  );

  rule(
    "173: a crew has one link, and a reset ends it once",
    async (db) => {
      const w = await world(db);
      for (const l of [w.dan, w.eve]) expect(await refusal(crewLink(db, l, w.crew)), "only an admin").toBe("42501");
      const first = await crewLink(db, w.ann, w.crew);
      expect(await crewLink(db, w.fay, w.crew), "copied again, by anyone: the same").toBe(first);
      const second = await crewLink(db, w.ann, w.crew, first);
      expect(second, "reset: another").not.toBe(first);
      expect(await crewLink(db, w.fay, w.crew, first), "the same reset again, or another admin's: that one").toBe(second);
      const gina = await db.login("Gina");
      expect([await refusal(ask(db, gina, first)), await refusal(ask(db, gina, second))], "the old one is over and the new one works").toEqual(["55000 invite_not_valid", "accepted"]);
      await db.sql("UPDATE invites SET expires_at = now() - interval '1 day' WHERE token = $1", [second]);
      const third = await crewLink(db, w.ann, w.crew);
      expect([third === second, await db.one("SELECT count(*) FROM invites WHERE crew_id = $1 AND kind = 'crew_link' AND revoked_at IS NULL", [w.crew])], "one that has run out is replaced").toEqual([false, 1]);
      expect(await db.one("SELECT created_by FROM invites WHERE token = $1", [third]), "whose it is").toBe(w.p.ann);
      const resets = `SELECT crew_invite('${w.crew}', '${third}')`;
      expect(await db.together([w.ann, resets], [w.fay, resets]), "two admins at once").toEqual(["accepted", "accepted"]);
      expect(await db.one("SELECT count(*) FROM invites WHERE crew_id = $1 AND kind = 'crew_link'", [w.crew]), "make one new link").toBe(4);
      await archive(db, w.crew);
      expect(await refusal(crewLink(db, w.ann, w.crew)), "none for an archived crew").toBe("55000 crew_ended");
    },
    [
      { name: "any member", mutate: breakFunction(LINK, "NOT private.is_crew_admin(p_crew_id)", "p_crew_id NOT IN (SELECT private.my_crew_ids())"), fails: "only an admin" },
      { name: "a new one each time", mutate: breakFunction(LINK, "IF v_token IS NOT NULL THEN RETURN v_token; END IF;", ""), fails: "the same" },
      { name: "a reset does nothing", mutate: breakFunction(LINK, "AND i.token IS DISTINCT FROM p_replaces", ""), fails: "reset: another" },
      { name: "nobody takes turns", mutate: breakFunction(LINK, "FOR NO KEY UPDATE", ""), fails: "two admins at once" },
      { name: "one that has run out is given", mutate: breakFunction(LINK, "(i.expires_at IS NULL OR i.expires_at > now())", "true"), fails: "one that has run out is replaced" },
    ],
  );
});

describe("making and leaving a crew", () => {
  rule(
    "174: a crew made from a game has the id the phone made, and a game with a crew adds nobody",
    async (db) => {
      const w = await world(db);
      const loose = async () => {
        const game = await newGame(db, w.cat, { owner_account_id: w.cat.id });
        await seat(db, game, { name: "Cat", account_id: w.cat.id });
        await goLive(db, game);
        await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [game]);
        return game;
      };
      const [game, other] = [await loose(), await loose()];
      const make = (g: string, crew: string | null, email: string) =>
        db.oneAs<string>(w.cat, "SELECT create_crew_from_game($1, 'Skins', 'orange', 'home', $2, $3)", [g, JSON.stringify([{ name: "Mom", email, role: "member" }]), crew]);
      const emails = async (crew: string) => (await db.sql("SELECT email FROM person_contacts WHERE crew_id = $1 ORDER BY 1", [crew])).map((r) => r.email);
      const mine = randomUUID();
      expect(await make(game, mine, "mom@guard.test"), "the id it was given").toBe(mine);
      expect(await make(game, mine, "mom@guard.test"), "sent again: the same crew").toBe(mine);
      expect(await make(game, randomUUID(), "else@guard.test"), "another phone: the crew it has").toBe(mine);
      expect(await emails(mine), "and nobody is added to it").toEqual(["mom@guard.test"]);
      expect(await refusal(make(other, mine, "else@guard.test")), "another game, for a crew that is there already").toBe("42501");
      expect(await emails(mine), "adds nobody either").toEqual(["mom@guard.test"]);
      expect(await make(other, null, "mom@guard.test"), "with no id, as the code that is out does").not.toBe(mine);
    },
    [
      { name: "the id isn't used", mutate: breakFunction(MAKE, "COALESCE(p_crew_id, gen_random_uuid())", "gen_random_uuid()"), fails: "the id it was given" },
      { name: "people go into a crew that is there", mutate: breakFunction(MAKE, "IF EXISTS (SELECT 1 FROM public.crews c WHERE c.id = p_crew_id) THEN", "IF false THEN"), fails: "for a crew that is there already" },
    ],
  );

  rule(
    "175: the only one who has joined doesn't leave",
    async (db) => {
      const zed = await db.login("Zed");
      const crew = await db.oneAs<string>(zed, "SELECT create_crew('Small')");
      const mine = await db.one<string>("SELECT id FROM people WHERE crew_id = $1", [crew]);
      await add(db, zed, crew, "Ivy");
      await db.sql("INSERT INTO people (crew_id, name, state, left_at) VALUES ($1, 'Old', 'former', now())", [crew]);
      const leave = (l: Login, p: string) => refusal(db.as(l, "SELECT remove_person($1)", [p]));
      const deleted = () => db.one("SELECT deleted_at IS NOT NULL FROM crews WHERE id = $1", [crew]);
      expect(await leave(zed, mine), "the others are only invited, or gone").toBe("55000 only_member");
      const [amy, amyP] = await member(db, crew, "Amy", "admin");
      const going = (p: string) => `SELECT remove_person('${p}')`;
      expect(await db.together([zed, going(mine)], [amy, going(amyP)]), "two leave at once: the second is the last").toEqual(["accepted", "55000 only_member"]);
      expect(await deleted(), "and the crew stays").toBe(false);
      await db.sql("UPDATE crews SET deleted_at = now() WHERE id = $1", [crew]);
      expect(await leave(amy, amyP), "a deleted crew holds nobody").toBe("accepted");
    },
    [
      { name: "anyone leaves", mutate: breakFunction(LEAVE, "AND x.id <> p.id", ""), fails: "only invited, or gone" },
      { name: "the invited count", mutate: breakFunction(LEAVE, "AND x.state = 'member'", ""), fails: "only invited, or gone" },
      { name: "nobody takes turns", mutate: breakFunction(LEAVE, "FOR NO KEY UPDATE", ""), fails: "two leave at once" },
      { name: "a deleted crew holds them", mutate: breakFunction(LEAVE, "c.deleted_at IS NULL", "true"), fails: "a deleted crew holds nobody" },
    ],
  );
});

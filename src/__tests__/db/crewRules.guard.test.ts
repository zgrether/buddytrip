import { describe, expect } from "vitest";
import { breakFunction, changed, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { id, member, world, type World } from "./world";

/** Section 16, rows 63 to 71: invites, two at once, and who is left running things (migration 002). */

const invite = (db: GuardDb, by: Login, person: string) => db.oneAs<string>(by, "SELECT person_invite($1)", [person]);
const accept = (db: GuardDb, l: Login, token: string) => refusal(db.as(l, "SELECT accept_invite($1)", [token]));
const crewLink = (db: GuardDb, w: World) =>
  db.oneAs<string>(w.ann, "INSERT INTO invites (crew_id, kind) VALUES ($1, 'crew_link') RETURNING token", [w.crew]);
const named = (db: GuardDb, w: World, name: string) =>
  db.sql("SELECT state, role, account_id IS NOT NULL AS login FROM people WHERE crew_id = $1 AND name = $2 ORDER BY state", [w.crew, name]);

describe("invites", () => {
  rule(
    "63: sending an invite, and correcting the email",
    async (db) => {
      const w = await world(db);
      const state = () => db.sql("SELECT invited_at IS NOT NULL AS sent, invite_count AS times FROM people WHERE id = $1", [w.p.ivy]);
      const sent = (l: Login, token: string) => db.oneAs(l, "SELECT invite_sent($1, $2)", [w.p.ivy, token]);
      const old = await invite(db, w.ann, w.p.ivy);
      expect(await invite(db, w.fay, w.p.ivy), "asked twice, one link").toBe(old);
      expect(await state(), "making the link sends nothing").toEqual([{ sent: false, times: 0 }]);
      expect(await refusal(db.as(w.dan, "SELECT person_invite($1)", [w.p.ivy])), "a member gets no link").toBe("42501");
      expect(await refusal(sent(w.dan, old)), "and records nothing").toBe("42501");
      expect(await refusal(db.as(w.ann, "SELECT person_invite($1)", [w.p.cat])), "nobody who joined is invited").toBe("55000 person_not_invited");
      expect(await sent(w.ann, old)).toBe(true);
      expect(await sent(w.ann, old)).toBe(true);
      expect(await state(), "each sending is recorded").toEqual([{ sent: true, times: 2 }]);

      await db.as(w.ann, "UPDATE person_contacts SET email = ' IVY@guard.test' WHERE person_id = $1", [w.p.ivy]);
      expect(await state(), "the same address again changes nothing").toEqual([{ sent: true, times: 2 }]);
      await db.as(w.ann, "UPDATE person_contacts SET email = 'ivy.right@guard.test' WHERE person_id = $1", [w.p.ivy]);
      expect(await state(), "a corrected address hasn't been invited").toEqual([{ sent: false, times: 0 }]);
      expect(await sent(w.ann, old), "a sending that crossed with it doesn't count").toBe(false);
      expect(await accept(db, await db.login("Wrong"), old), "the old link is dead").toBe("55000 invite_not_valid");
      const next = await invite(db, w.ann, w.p.ivy);
      expect(await accept(db, await db.login("Ivy Right"), next), "a new one works").toBe("accepted");
    },
    [
      { name: "every tap makes a link", mutate: breakFunction("private.invite_link(uuid,uuid,uuid)", "IF v_token IS NULL THEN", "IF true THEN"), fails: "asked twice, one link" },
      { name: "members get links", mutate: breakFunction("public.person_invite(uuid)", "NOT private.is_crew_admin(p.crew_id)", "false"), fails: "a member gets no link" },
      { name: "members record sendings", mutate: breakFunction("public.invite_sent(uuid,uuid)", "OR NOT private.is_crew_admin(p.crew_id)", ""), fails: "and records nothing" },
      { name: "a dead link counts as sent", mutate: breakFunction("public.invite_sent(uuid,uuid)", " AND i.revoked_at IS NULL", ""), fails: "a sending that crossed" },
      { name: "correcting ends nothing", mutate: breakFunction("private.contact_corrected()", "SET revoked_at = now()", "SET revoked_at = NULL"), fails: "a sending that crossed" },
      { name: "correcting isn't noticed", mutate: noop("private.contact_corrected()", "RETURN NULL"), fails: "a corrected address hasn't been invited" },
    ],
  );

  rule(
    "64: invited by email, and came by the crew link: one person",
    async (db) => {
      const w = await world(db);
      const trip2 = await db.oneAs<string>(w.bob, "SELECT create_trip($1, 'Second')", [w.crew]);
      const onTrip = "INSERT INTO trip_people (trip_id, person_id, crew_id) VALUES ($1, $2, $3)";
      await db.as(w.bob, onTrip, [w.trip, w.p.ivy, w.crew]);
      const link = await crewLink(db, w);
      const ivy = await db.login("Ivy");
      const asked = await db.oneAs<string>(ivy, "SELECT request_to_join($1)", [link]);
      await db.as(w.bob, onTrip, [trip2, asked, w.crew]);
      expect(await refusal(db.as(w.ann, "SELECT review_suggested($1, true)", [asked]))).toBe("accepted");
      expect(await named(db, w, "Ivy"), "approving fills in the invited person").toEqual([{ state: "member", role: "member", login: true }]);
      expect(await db.one("SELECT account_id FROM people WHERE id = $1", [w.p.ivy])).toBe(ivy.id);
      expect(await db.one("SELECT count(*) FROM trip_people WHERE person_id = $1", [w.p.ivy]), "with the trips of both").toBe(2);

      // The other way round: asked by the link, then opened the email.
      const lou = await db.oneAs<string>(w.ann, "SELECT add_person($1, 'Lou', 'lou@guard.test')", [w.crew]);
      const louLogin = await db.login("Lou");
      await db.as(louLogin, "SELECT request_to_join($1)", [link]);
      expect(await accept(db, louLogin, await invite(db, w.ann, lou)), "waiting for approval, the invite still works").toBe("accepted");
      expect(await named(db, w, "Lou")).toEqual([{ state: "member", role: "member", login: true }]);

      const max = await db.login("Max");
      const maxAsked = await db.oneAs<string>(max, "SELECT request_to_join($1)", [link]);
      await db.as(w.ann, "SELECT review_suggested($1, true)", [maxAsked]);
      expect(await named(db, w, "Max"), "someone who wasn't invited is approved as themselves").toEqual([{ state: "member", role: "member", login: true }]);
    },
    [
      { name: "the invitation isn't looked for", mutate: breakFunction("public.review_suggested(uuid,boolean)", "IF v_invited IS NOT NULL THEN", "IF false THEN"), fails: "approving fills in the invited person" },
      { name: "trips are dropped", mutate: breakFunction("private.join_person(uuid,uuid)", "WHERE tp.person_id = v_request", "WHERE false"), fails: "with the trips of both" },
      { name: "waiting counts as being in", mutate: breakFunction("public.accept_invite(uuid)", " AND x.state <> 'suggested'", ""), fails: "the invite still works" },
    ],
  );

  rule(
    "65: an invited admin",
    async (db) => {
      const w = await world(db);
      const promote = (l: Login, p: string) => refusal(db.as(l, "UPDATE people SET role = 'admin' WHERE id = $1", [p]));
      const add = async (name: string) => {
        const p = await db.oneAs<string>(w.ann, "SELECT add_person($1, $2, $3)", [w.crew, name, `${name.toLowerCase()}@guard.test`]);
        return [p, await invite(db, w.ann, p)];
      };
      const role = (p: string) => db.one("SELECT role FROM people WHERE id = $1", [p]);
      const [lou, louToken] = await add("Lou");
      const [moe, moeToken] = await add("Moe");
      expect(await promote(w.ann, lou), "an admin picks Admin for someone invited").toBe("accepted");
      await promote(w.ann, moe);
      expect(await accept(db, await db.login("Lou"), louToken)).toBe("accepted");
      expect(await role(lou), "joining with the email invited, they are one").toBe("admin");
      expect(await accept(db, await db.login("Somebody"), moeToken), "with another email they still join").toBe("accepted");
      expect(await role(moe), "but as a member").toBe("member");

      const [ned] = await add("Ned");
      await promote(w.ann, ned);
      const sam = await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
      expect(await promote(w.ann, sam), "someone only suggested can't be one").toBe("55000 person_not_current");
      expect(await promote(w.dan, w.p.dan), "nobody makes themselves one").toBe("42501");
      // An invited admin runs nothing yet, so they are not the admin a crew must keep.
      await db.as(w.ann, "UPDATE people SET role = 'member' WHERE id = ANY ($1)", [[lou, w.p.fay]]);
      expect(await refusal(db.as(w.ann, "UPDATE people SET role = 'member' WHERE id = $1", [w.p.ann])), "and doesn't count as the crew's admin").toBe("55000 last_admin");
    },
    [
      { name: "any email will do", mutate: breakFunction("private.join_person(uuid,uuid)", "CASE WHEN v_invited_as THEN role ELSE 'member' END", "role"), fails: "but as a member" },
      { name: "the role is lost on joining", mutate: breakFunction("private.join_person(uuid,uuid)", "CASE WHEN v_invited_as THEN role ELSE 'member' END", "'member'"), fails: "joining with the email invited" },
      { name: "the guard lets anyone", mutate: breakFunction("private.people_role_guard()", "NOT private.is_crew_admin(OLD.crew_id)", "false"), fails: "nobody makes themselves one" },
      { name: "an invited admin counts", mutate: breakFunction("private.keep_one_admin()", "p.state = 'member' AND p.role = 'admin'", "p.role = 'admin'"), fails: "doesn't count as the crew's admin" },
    ],
  );

  rule(
    "66: does an email have an account",
    async (db) => {
      const w = await world(db);
      const ask = (l: Login, email: string, crew = w.crew) => db.service("SELECT email_has_account($1, $2, $3) AS yes", [l.id, crew, email]);
      const yes = async (email: string) => (await ask(w.ann, email)).rows[0].yes;
      expect([await yes(" Eve@guard.test "), await yes("nobody@guard.test")], "yes or no").toEqual([true, false]);
      expect(await refusal(ask(w.dan, "eve@guard.test")), "only for an admin").toBe("42501");
      expect(await refusal(ask(w.eve, "ann@guard.test")), "of that crew").toBe("42501");
      expect(await refusal(db.as(w.ann, "SELECT email_has_account($1, $2, 'eve@guard.test')", [w.ann.id, w.crew])), "and never from a login").toBe("42501");

      for (let i = 2; i < 60; i++) await ask(w.ann, "x@guard.test");
      expect(await refusal(ask(w.ann, "eve@guard.test")), "sixty an hour").toBe("55000 lookup_limit");
      const other = await db.oneAs<string>(w.ann, "SELECT create_crew('Another')");
      expect(await refusal(ask(w.ann, "eve@guard.test", other)), "another crew is not another sixty").toBe("55000 lookup_limit");
      expect(await refusal(ask(w.fay, "eve@guard.test")), "another admin has their own").toBe("accepted");
      await db.sql("UPDATE private.account_lookups SET hour_began = now() - interval '61 minutes'");
      expect(await refusal(ask(w.ann, "eve@guard.test")), "an hour later it starts again").toBe("accepted");
      expect(await db.one("SELECT count FROM private.account_lookups WHERE account_id = $1", [w.ann.id])).toBe(1);
    },
    [
      { name: "any member asks", mutate: breakFunction("public.email_has_account(uuid,uuid,text)", " AND p.role = 'admin'", ""), fails: "only for an admin" },
      { name: "an admin of anything asks", mutate: breakFunction("public.email_has_account(uuid,uuid,text)", "p.crew_id = p_crew_id AND ", ""), fails: "of that crew" },
      { name: "no limit", mutate: breakFunction("public.email_has_account(uuid,uuid,text)", "l.count < c_per_hour OR", "true OR"), fails: "sixty an hour" },
      { name: "the hour never ends", mutate: breakFunction("public.email_has_account(uuid,uuid,text)", "l.count < c_per_hour OR l.hour_began <= now() - interval '1 hour'", "l.count < c_per_hour"), fails: "an hour later" },
    ],
  );
});

describe("two at the same moment", () => {
  rule(
    "67: the last two",
    async (db) => {
      const small = async (name: string) => {
        const zed = await db.login(`Zed ${name}`);
        const crew = await db.oneAs<string>(zed, "SELECT create_crew($1)", [name]);
        const zedP = await db.one<string>("SELECT id FROM people WHERE crew_id = $1", [crew]);
        const [yan, yanP] = await member(db, crew, `Yan ${name}`, "admin");
        return { crew, zed, zedP, yan, yanP };
      };
      const count = (crew: string, where: string) => db.one(`SELECT count(*) FROM people WHERE crew_id = $1 AND state = 'member' AND ${where}`, [crew]);
      const demote = (p: string) => `UPDATE people SET role = 'member' WHERE id = '${p}'`;
      const leave = (p: string) => `SELECT remove_person('${p}')`;

      const a = await small("Demote");
      expect(await db.together([a.zed, demote(a.zedP)], [a.yan, demote(a.yanP)]), "the second of two last admins is refused").toEqual(["accepted", "55000 last_admin"]);
      expect(await count(a.crew, "role = 'admin'")).toBe(1);

      const b = await small("Leave");
      expect(await db.together([b.zed, leave(b.zedP)], [b.yan, leave(b.yanP)])).toEqual(["accepted", "accepted"]);
      expect(await count(b.crew, "true")).toBe(0);
      expect(await db.one("SELECT deleted_at IS NOT NULL FROM crews WHERE id = $1", [b.crew]), "both members leaving deletes the crew").toBe(true);

      const w = await world(db);
      await db.sql("INSERT INTO trip_organizers (trip_id, person_id) VALUES ($1, $2)", [w.trip, w.p.cat]);
      const stop = (p: string) => `DELETE FROM trip_organizers WHERE trip_id = '${w.trip}' AND person_id = '${p}'`;
      expect(await db.together([w.bob, stop(w.p.bob)], [w.cat, stop(w.p.cat)]), "the second of two last organizers is refused").toEqual(["accepted", "55000 last_organizer"]);
    },
    [
      { name: "admins don't wait", mutate: breakFunction("private.keep_one_admin()", "PERFORM 1 FROM public.crews c WHERE c.id = OLD.crew_id FOR NO KEY UPDATE;", "NULL;"), fails: "the second of two last admins" },
      { name: "leaving doesn't wait", mutate: breakFunction("private.person_leaves(uuid)", "PERFORM 1 FROM public.crews c WHERE c.id = p.crew_id FOR NO KEY UPDATE;", ""), fails: "both members leaving deletes the crew" },
      { name: "organizers don't wait", mutate: breakFunction("private.keep_trip_organizer(uuid,uuid,boolean)", " FOR NO KEY UPDATE OF x", ""), fails: "the second of two last organizers" },
    ],
  );
});

describe("the last organizer", () => {
  const organizers = async (db: GuardDb, kind: "trip" | "competition", of: string) =>
    (await db.sql(`SELECT p.name FROM ${kind}_organizers o JOIN people p ON p.id = o.person_id WHERE o.${kind}_id = $1 AND p.state = 'member' ORDER BY 1`, [of])).map((r) => r.name);
  /** Cat has been on both longest; Ann came later. */
  const order = (db: GuardDb, w: World) =>
    db.sql(`UPDATE trip_people SET created_at = now() - interval '1 day' WHERE person_id = '${w.p.cat}'`).then(() => db.sql(`UPDATE competition_people SET created_at = now() - interval '1 day' WHERE person_id = '${w.p.cat}'`));

  rule(
    "68: they can't go until they name another",
    async (db) => {
      const w = await world(db);
      await order(db, w);
      await db.sql("DELETE FROM competitions WHERE id = $1", [w.tripComp]);
      const stop = (kind: string, of: string) => refusal(db.as(w.bob, `DELETE FROM ${kind}_organizers WHERE ${kind}_id = $1 AND person_id = $2`, [of, w.p.bob]));
      const leave = () => refusal(db.as(w.bob, "SELECT remove_person($1)", [w.p.bob]));
      expect(await stop("trip", w.trip), "stepping down from a trip").toBe("55000 last_organizer");
      expect(await stop("competition", w.comp), "or a competition").toBe("55000 last_organizer");
      expect(await refusal(db.as(w.bob, "DELETE FROM trip_people WHERE trip_id = $1 AND person_id = $2", [w.trip, w.p.bob])), "coming off the trip").toBe("55000 last_organizer");
      expect(await refusal(db.as(w.bob, "DELETE FROM competition_people WHERE competition_id = $1 AND person_id = $2", [w.comp, w.p.bob])), "out of Who's in").toBe("55000 last_organizer");
      expect(await leave(), "leaving the crew").toBe("55000 last_organizer");
      expect(await db.one("SELECT state FROM people WHERE id = $1", [w.p.bob]), "refused whole").toBe("member");

      await db.as(w.bob, "INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, now())", [w.trip, w.p.ivy, w.crew]);
      await db.as(w.bob, "INSERT INTO trip_organizers (trip_id, person_id) VALUES ($1, $2)", [w.trip, w.p.ivy]);
      expect(await stop("trip", w.trip), "naming someone who hasn't joined isn't enough").toBe("55000 last_organizer");
      await db.as(w.bob, "INSERT INTO trip_organizers (trip_id, person_id) VALUES ($1, $2)", [w.trip, w.p.cat]);
      await db.as(w.bob, "INSERT INTO competition_organizers (competition_id, person_id) VALUES ($1, $2)", [w.comp, w.p.cat]);
      expect(await leave(), "with others named, he leaves").toBe("accepted");
      expect([await organizers(db, "trip", w.trip), await organizers(db, "competition", w.comp)]).toEqual([["Cat"], ["Cat"]]);

      const alone = await db.oneAs<string>(w.dan, "SELECT create_trip($1, 'Alone')", [w.crew]);
      expect(await refusal(db.as(w.dan, "SELECT remove_person($1)", [w.p.dan])), "nobody else on it: he may go").toBe("accepted");
      expect(await db.one("SELECT count(*) FROM trips WHERE id = $1", [alone])).toBe(1);
    },
    [
      { name: "trips don't ask", mutate: breakFunction("private.keep_trip_organizer(uuid,uuid,boolean)", "IF p_by_self AND NOT t.is_over THEN", "IF false THEN"), fails: "stepping down from a trip" },
      { name: "competitions don't ask", mutate: breakFunction("private.keep_competition_organizer(uuid,uuid,boolean)", "IF p_by_self AND NOT c.is_over THEN", "IF false THEN"), fails: "or a competition" },
      { name: "Who's in isn't watched", mutate: run("DROP TRIGGER organizer_gone ON competition_people"), fails: "out of Who's in" },
      { name: "an invited person will do", mutate: breakFunction("private.keep_trip_organizer(uuid,uuid,boolean)", "o.trip_id = p_trip_id AND p.state = 'member'", "o.trip_id = p_trip_id"), fails: "hasn't joined isn't enough" },
      { name: "nobody to name still refuses", mutate: breakFunction("private.keep_trip_organizer(uuid,uuid,boolean)", "IF v_next IS NULL THEN RETURN; END IF;", ""), fails: "nobody else on it" },
    ],
  );

  rule(
    "69: taken off by someone else, the longest-standing takes over",
    async (db) => {
      const w = await world(db);
      await order(db, w);
      const all = async () => [await organizers(db, "trip", w.trip), await organizers(db, "competition", w.tripComp), await organizers(db, "competition", w.comp)];
      expect(await all()).toEqual([["Bob"], ["Bob"], ["Bob"]]);
      expect(await refusal(db.as(w.ann, "SELECT remove_person($1)", [w.p.bob])), "an admin removes the only organizer").toBe("accepted");
      expect(await all(), "whoever was on each longest has it").toEqual([["Cat"], ["Cat"], ["Cat"]]);
      expect(await changed(db.as(w.cat, "UPDATE trips SET name = 'Hers' WHERE id = $1", [w.trip])), "and runs it").toBe(1);

      // Off the trip, and so out of its competition's people, but still in the crew; then back to a draft.
      await db.as(w.ann, "UPDATE trip_people SET invited_at = NULL WHERE trip_id = $1 AND person_id = $2", [w.trip, w.p.cat]);
      expect((await all())[1], "a draft doesn't run its competition").toEqual(["Ann", "Cat"]);

      // A competition with nobody running it isn't handed out when a player goes.
      const c = await db.oneAs<string>(w.fay, "SELECT create_competition($1, 'Solo', 'cup', 'head_to_head')", [w.crew]);
      await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1, $2, $3), ($1, $4, $3)", [c, w.p.dan, w.crew, w.p.cat]);
      await db.as(w.fay, "DELETE FROM competition_people WHERE competition_id = $1 AND person_id = $2", [c, w.p.dan]);
      expect(await organizers(db, "competition", c), "a player going changes nothing").toEqual(["Fay"]);
      expect(await refusal(db.as(w.ann, "SELECT delete_crew_now($1)", [w.crew])), "deleting it all isn't held up").toBe("accepted");
    },
    [
      { name: "nobody takes over a trip", mutate: breakFunction("private.keep_trip_organizer(uuid,uuid,boolean)", "INSERT INTO public.trip_organizers (trip_id, person_id) VALUES (p_trip_id, v_next) ON CONFLICT DO NOTHING;", ""), fails: "whoever was on each longest" },
      { name: "the newest takes over", mutate: breakFunction("private.keep_competition_organizer(uuid,uuid,boolean)", "ORDER BY x.created_at,", "ORDER BY x.created_at DESC,"), fails: "whoever was on each longest" },
      { name: "a draft isn't noticed", mutate: run("DROP TRIGGER organizer_drafted ON trip_people"), fails: "a draft doesn't run its competition" },
    ],
  );

  rule(
    "70: what is over holds nobody back, and a deleted login leaves nothing unrun",
    async (db) => {
      const w = await world(db);
      await order(db, w);
      await db.sql("UPDATE trips SET start_date = current_date - 9, end_date = current_date - 5 WHERE id = $1", [w.trip]);
      await db.sql("UPDATE competitions SET status = 'completed' WHERE id = $1", [w.comp]);
      expect(await refusal(db.as(w.bob, "SELECT remove_person($1)", [w.p.bob])), "the organizer of finished things leaves").toBe("accepted");
      expect([await organizers(db, "trip", w.trip), await organizers(db, "competition", w.tripComp), await organizers(db, "competition", w.comp)], "and each still has someone").toEqual([["Cat"], ["Cat"], ["Cat"]]);

      const t = await db.oneAs<string>(w.dan, "SELECT create_trip($1, 'Next')", [w.crew]);
      await db.sql("INSERT INTO trip_people (trip_id, person_id, crew_id, invited_at) VALUES ($1, $2, $3, now())", [t, w.p.gus, w.crew]);
      await db.sql("DELETE FROM auth.users WHERE id = $1", [w.dan.id]);
      expect(await organizers(db, "trip", t), "a deleted login's trip passes on").toEqual(["Gus"]);
    },
    [
      { name: "over or not, he is held", mutate: breakFunction("private.keep_competition_organizer(uuid,uuid,boolean)", "IF p_by_self AND NOT c.is_over THEN", "IF p_by_self THEN"), fails: "the organizer of finished things leaves" },
      { name: "leaving the crew isn't watched", mutate: noop("private.organizer_left_crew()", "RETURN NULL"), fails: "and each still has someone" },
    ],
  );
});

describe("what may I do with this", () => {
  rule(
    "71: the server's question gets the policies' answer",
    async (db) => {
      const w = await world(db);
      const plan = await db.oneAs<string>(w.bob, "SELECT create_competition($1, 'Planned', 'cup', 'head_to_head')", [w.crew]);
      await db.sql("INSERT INTO competition_people (competition_id, person_id, crew_id) VALUES ($1, $2, $3)", [plan, w.p.cat, w.crew]);
      const ask = async (kind: string, thing: string) => {
        const answers: unknown[] = [];
        for (const l of [w.ann, w.bob, w.cat, w.fay, w.gus, w.eve]) answers.push(await db.oneAs(l, "SELECT my_access($1, $2)", [kind, thing]));
        return answers;
      };
      // ann admin and in it · bob organizer · cat in it · fay admin, not in it · gus a draft on the trip · eve outside
      expect(await ask("crew", w.crew), "a crew").toEqual(["manage", "see", "see", "manage", "see", null]);
      expect(await ask("trip", w.trip), "a trip").toEqual(["manage", "manage", "see", null, null, null]);
      expect(await ask("competition", w.comp), "a competition").toEqual(["manage", "manage", "see", null, null, null]);
      expect(await ask("competition", plan), "one in planning").toEqual([null, "manage", "locked", null, null, null]);
      expect(await ask("game", w.compGame), "its game").toEqual(["manage", "manage", "see", null, null, null]);
      expect(await ask("game", id()), "nothing there").toEqual([null, null, null, null, null, null]);
    },
    [
      { name: "admins run every trip", mutate: breakFunction("public.my_access(text,uuid)", "private.can_manage_trip(p_id)", "private.is_crew_admin((SELECT crew_id FROM public.trips WHERE id = p_id))"), fails: "a trip" },
      { name: "in planning reads as open", mutate: breakFunction("public.my_access(text,uuid)", "'locked'", "'see'"), fails: "one in planning" },
    ],
  );
});

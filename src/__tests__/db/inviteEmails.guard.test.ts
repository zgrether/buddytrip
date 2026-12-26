import { describe, expect } from "vitest";
import { breakFunction, noop, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { goLive, id, world, type World } from "./world";

/** Section 16, rows 95 to 99: emailing an invite (P1-37, migration 007). */

interface Claim { id: number; attempts: number; status: string; payload: { inviteSendId: string } }

/** As our server asks, for a login. */
const queue = async (db: GuardDb, by: Login, crew: string, people: string[], note: string | null = null) =>
  (await db.service("SELECT result FROM queue_invites($1, $2, $3, $4)", [by.id, crew, people, note])).rows.map((r) => r.result);
/** The world's own events are standings to work out; they are claimed and left. */
const claim = async (db: GuardDb) => (await db.service("SELECT id, attempts, status, payload FROM claim_events(200) WHERE kind = 'email_send'")).rows as unknown as Claim[];
const mail = async (db: GuardDb, e: Claim) => (await db.service("SELECT invite_to_send($1, $2) AS mail", [e.id, e.attempts])).rows[0].mail as Record<string, unknown> | null;
const end = async (db: GuardDb, e: Claim, outcome: string) =>
  (await db.service("SELECT end_invite_send($1, $2, $3) AS ok", [e.id, e.attempts, outcome])).rows[0].ok;
const finish = (db: GuardDb, e: Claim, error: string | null = null) => db.service("SELECT finish_event($1, $2, $3)", [e.id, e.attempts, error]);
/** What the worker does with everything that is due. */
async function deliver(db: GuardDb, outcome: "sent" | "failed" = "sent") {
  for (const e of await claim(db)) {
    if (await mail(db, e)) await end(db, e, outcome);
    await finish(db, e);
  }
}
const add = (db: GuardDb, w: World, name: string, email = `${name.toLowerCase()}@guard.test`) =>
  db.oneAs<string>(w.ann, "SELECT add_person($1, $2, $3)", [w.crew, name, email]);
const correct = (db: GuardDb, w: World, person: string, email: string) =>
  db.as(w.ann, "UPDATE person_contacts SET email = $2 WHERE person_id = $1", [person, email]);
/** What Members shows an admin. */
const shown = async (db: GuardDb, w: World, person: string) =>
  (await db.rowsAs(w.ann, "SELECT k.send_state, p.invited_at IS NOT NULL AS invited, p.invite_count AS times FROM people p JOIN person_contacts k ON k.person_id = p.id WHERE p.id = $1", [person]))[0];
const NOT_YET = { send_state: null, invited: false, times: 0 };

describe("emailing an invite", () => {
  rule(
    "95: who may ask, and for whom",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const ask = (l: Login, crew = w.crew) => refusal(queue(db, l, crew, [ivy]));
      const direct = "SELECT * FROM queue_invites($1, $2, $3)";
      expect(await refusal(db.as(w.ann, direct, [w.ann.id, w.crew, [ivy]])), "not from a browser, an admin's included").toBe("42501");
      expect(await refusal(db.anon(direct, [w.ann.id, w.crew, [ivy]])), "or signed out").toBe("42501");
      expect(await ask(w.dan), "a member can't").toBe("42501");
      expect(await ask(w.eve), "an outsider can't").toBe("42501");
      const sam = await db.oneAs<string>(w.dan, "SELECT suggest_person($1, 'Sam', 'sam@guard.test')", [w.crew]);
      const theirs = await db.one<string>("SELECT crew_id FROM people WHERE account_id = $1", [w.eve.id]);
      const zoe = await db.oneAs<string>(w.eve, "SELECT add_person($1, 'Zoe', 'zoe@guard.test')", [theirs]);
      expect(await db.sql("SELECT 1 FROM events WHERE kind = 'email_send'"), "none of that queued anything").toEqual([]);

      expect(await queue(db, w.ann, w.crew, [w.p.cat, sam, zoe, id(), ivy, ivy]).catch(String), "only this crew's invited people, once each").toEqual(["not_invited", "not_invited", "not_invited", "not_invited", "queued"]);
      expect(await db.sql("SELECT payload ? 'inviteSendId' AS named, payload::text LIKE '%@%' AS address FROM events WHERE kind = 'email_send'"), "one email, and no address in the queue").toEqual([{ named: true, address: false }]);
      expect(await shown(db, w, ivy), "on its way").toEqual({ ...NOT_YET, send_state: "sending" });
      expect(await db.rowsAs(w.dan, "SELECT send_state FROM person_contacts"), "which members don't see").toEqual([]);
      for (const change of ["archived_at", "deleted_at"]) {
        await db.sql(`UPDATE crews SET ${change} = now() WHERE id = $1`, [w.crew]);
        expect(await ask(w.ann), `not in a crew with ${change}`).toBe("42501");
        await db.sql(`UPDATE crews SET ${change} = NULL WHERE id = $1`, [w.crew]);
      }
    },
    [
      { name: "a browser may ask", mutate: run("GRANT EXECUTE ON FUNCTION queue_invites(uuid, uuid, uuid[], text) TO authenticated"), fails: "not from a browser" },
      { name: "any member may ask", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", " AND p.role = 'admin'", ""), fails: "a member can't" },
      { name: "an admin of anything may ask", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "WHERE p.crew_id = p_crew_id AND p.account_id", "WHERE p.account_id"), fails: "an outsider can't" },
      { name: "anybody can be invited", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", " AND p.state = 'pending'", ""), fails: "only this crew's invited people" },
      { name: "another crew's people too", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "p.id = v_person AND p.crew_id = p_crew_id", "p.id = v_person"), fails: "only this crew's invited people" },
      { name: "an archived crew still invites", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", " AND c.archived_at IS NULL", ""), fails: "not in a crew with archived_at" },
    ],
  );

  rule(
    "96: once a day per address per crew, 50 a day per admin; a failed one doesn't count",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const ask = async (by: Login, person: string) => (await queue(db, by, w.crew, [person]))[0];
      const later = (hours: number) => db.sql(`UPDATE private.invite_sends SET ended_at = ended_at - interval '${hours} hours'`);

      expect(await ask(w.ann, ivy)).toBe("queued");
      expect(await ask(w.fay, ivy), "one on its way counts, whoever asked").toBe("sent_today");
      await deliver(db);
      expect(await ask(w.ann, ivy), "sent: not again today").toBe("sent_today");
      await correct(db, w, ivy, "ivy.new@guard.test");
      expect(await ask(w.ann, ivy), "a corrected address is another address").toBe("queued");
      await deliver(db);
      await correct(db, w, ivy, "ivy@guard.test");
      expect(await ask(w.ann, ivy), "changing it back doesn't get round it").toBe("sent_today");
      await db.as(w.ann, "SELECT remove_person($1)", [ivy]);
      const again = await add(db, w, "Ivy");
      expect(await ask(w.ann, again), "nor does removing and adding them again").toBe("sent_today");
      const other = await db.oneAs<string>(w.ann, "SELECT create_crew('Other')");
      const there = await db.oneAs<string>(w.ann, "SELECT add_person($1, 'Ivy', 'ivy@guard.test')", [other]);
      expect(await queue(db, w.ann, other, [there]), "another crew may invite them").toEqual(["queued"]);
      await deliver(db);
      await later(23);
      expect(await ask(w.ann, again), "23 hours is not a day").toBe("sent_today");
      await later(2);
      expect(await ask(w.ann, again), "a day later").toBe("queued");
      await deliver(db, "failed");
      expect(await ask(w.ann, again), "a failed one doesn't count").toBe("queued");
      await deliver(db);

      await db.sql("DELETE FROM private.invite_sends");
      const many: string[] = [];
      for (let i = 0; i < 52; i++) many.push(await add(db, w, `P${i}`));
      expect((await queue(db, w.ann, w.crew, many)).slice(48), "fifty from one admin").toEqual(["queued", "queued", "daily_limit", "daily_limit"]);
      const third = await db.oneAs<string>(w.ann, "SELECT create_crew('Third')");
      const kim = await db.oneAs<string>(w.ann, "SELECT add_person($1, 'Kim', 'kim@guard.test')", [third]);
      await db.as(w.ann, "SELECT remove_person($1)", [many[0]]);
      expect(await queue(db, w.ann, third, [kim]), "across all their crews").toEqual(["daily_limit"]);
      expect(await ask(w.fay, many[51]), "another admin has their own").toBe("queued");
    },
    [
      { name: "counted by person", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "AND s.address = v_address", "AND s.person_id = v_person AND s.address = v_address"), fails: "nor does removing and adding" },
      { name: "only the last address counts", mutate: breakFunction("private.contact_corrected()", "UPDATE public.invites SET", "DELETE FROM private.invite_sends WHERE person_id = NEW.person_id; UPDATE public.invites SET"), fails: "changing it back doesn't get round it" },
      { name: "counted across crews", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "s.crew_id = p_crew_id AND s.address", "s.address"), fails: "another crew may invite them" },
      { name: "one on its way doesn't count", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "s.address = v_address\n                AND (s.state = 'queued' OR", "s.address = v_address\n                AND (false OR"), fails: "one on its way counts" },
      { name: "a failed one counts", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "s.state = 'sent' AND", "s.state <> 'dropped' AND", 2), fails: "a failed one doesn't count" },
      { name: "an hour is a day", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "interval '24 hours'", "interval '1 hour'", 2), fails: "23 hours is not a day" },
      { name: "no limit for an admin", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "v_left <= 0", "false"), fails: "fifty from one admin" },
      { name: "fifty per crew", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "WHERE s.asked_by = p_asker", "WHERE s.crew_id = p_crew_id AND s.asked_by = p_asker"), fails: "across all their crews" },
      { name: "fifty between them", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "WHERE s.asked_by = p_asker", "WHERE true"), fails: "another admin has their own" },
    ],
  );

  rule(
    "97: the note is plain text with no web link",
    async (db) => {
      const w = await world(db);
      const ask = (note: string) => refusal(queue(db, w.ann, w.crew, [w.p.ivy], note));
      const LINK = "55000 invite_note_link";
      for (const note of ["see https://evil.test/x", "HTTP://EVIL", "www.evil.test", "go to evil.com now", "evil．com", "evil。com", "пример.рф", "me@mail.test"])
        expect(await ask(note), `a link: ${note}`).toBe(LINK);
      const said = await queue(db, w.ann, w.crew, [w.p.ivy], "Look at evil.com/win today").catch((e: { detail?: string }) => e.detail);
      expect(said, "and which bit it was").toBe("evil.com/win");
      expect(await ask("x".repeat(501)), "too long").toBe("55000 invite_note_long");
      expect(await db.sql("SELECT 1 FROM private.invite_sends"), "a refused note sends nothing").toEqual([]);
      // Each of these is an ordinary note: checked without sending, since only the first could go today.
      for (const note of ["Tee off at 8:30 a.m. on No. 4... bring $2.50 <3", "Hi Ivy.\nCome play! We keep score now.", "x".repeat(500)])
        expect(await db.one("SELECT private.check_invite_note($1)", [note]).catch(String), `not a link: ${note.slice(0, 40)}`).toBe(note);
      expect(await queue(db, w.ann, w.crew, [w.p.ivy], "  Come play! \n")).toEqual(["queued"]);
      const [e] = await claim(db);
      expect((await mail(db, e))?.note, "it reaches the email as written").toBe("Come play!");
    },
    [
      { name: "only http is a link", mutate: breakFunction("private.check_invite_note(text)", "|[^[:space:].。][.。][^[:space:][:digit:][:punct:]]{2}", ""), fails: "a link: www.evil.test" },
      { name: "a wide dot gets past", mutate: breakFunction("private.check_invite_note(text)", "normalize(v_note, NFKC)", "v_note"), fails: "a link: evil．com" },
      { name: "any dot is a link", mutate: breakFunction("private.check_invite_note(text)", "[^[:space:][:digit:][:punct:]]{2}", "."), fails: "not a link: Tee off" },
      { name: "nobody checks", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "private.check_invite_note(p_note)", "p_note"), fails: "a link: see" },
    ],
  );

  rule(
    "98: what goes in it, and when it doesn't go",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      await db.sql("INSERT INTO game_players (game_id, person_id) VALUES ($1, $2)", [w.crewGame, ivy]);
      await goLive(db, w.crewGame);
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [w.crewGame]);
      await queue(db, w.fay, w.crew, [ivy], "Come play!");
      const [first] = await claim(db);
      const m = await mail(db, first);
      const token = await db.one("SELECT token FROM invites WHERE person_id = $1", [ivy]);
      expect(m, "what the email says").toEqual({
        to: "ivy@guard.test", token, note: "Come play!", personName: "Ivy", inviterName: "Fay",
        crewName: "The Crew", crewColor: "default", crewMark: "pmdf",
        members: 6, memberNames: ["Fay", "Ann", "Bob", "Cat", "Dan"], games: 1, personGames: 1,
      });
      expect(await mail(db, { ...first, attempts: 9 }), "only for whoever holds the event").toBeNull();
      expect(await end(db, { ...first, attempts: 9 }, "sent")).toBe(false);
      expect(await shown(db, w, ivy), "still on its way").toMatchObject({ send_state: "sending", invited: false });
      expect(await end(db, first, "sent")).toBe(true);
      expect(await shown(db, w, ivy), "sent: invited, by the worker").toEqual({ send_state: null, invited: true, times: 1 });
      // The worker stopped here, before finishing the event, and another picks it up.
      expect(await mail(db, first), "one that was sent isn't sent twice").toBeNull();
      expect(await shown(db, w, ivy)).toMatchObject({ times: 1 });
      await finish(db, first);

      /** Asked for, then something changes before the worker gets there. */
      const meanwhile = async (what: string, change: (person: string) => Promise<unknown>) => {
        const person = await add(db, w, what.replace(/\W/g, ""));
        expect(await queue(db, w.fay, w.crew, [person])).toEqual(["queued"]);
        await change(person);
        const [e] = await claim(db);
        const going = await mail(db, e);
        await finish(db, e);
        expect(going, `not sent: ${what}`).toBeNull();
        expect(await db.one("SELECT state FROM private.invite_sends WHERE id = $1", [e.payload.inviteSendId]), "and it doesn't count").toBe("dropped");
        return person;
      };
      await meanwhile("joined", async (p) => {
        const link = await db.oneAs<string>(w.ann, "SELECT person_invite($1)", [p]);
        await db.as(await db.login("Joiner"), "SELECT accept_invite($1)", [link]);
      });
      await meanwhile("removed", (p) => db.as(w.ann, "SELECT remove_person($1)", [p]));
      const moved = await meanwhile("corrected", (p) => correct(db, w, p, "right@guard.test"));
      expect(await shown(db, w, moved), "a corrected one starts again").toEqual(NOT_YET);
      expect(await queue(db, w.fay, w.crew, [moved])).toEqual(["queued"]);
      await deliver(db);
      await meanwhile("archived", () => db.sql("UPDATE crews SET archived_at = now() WHERE id = $1", [w.crew]));
      await db.sql("UPDATE crews SET archived_at = NULL WHERE id = $1", [w.crew]);
      await meanwhile("not their admin now", () => db.sql("UPDATE people SET role = 'member' WHERE id = $1", [w.p.fay]));
    },
    [
      { name: "any worker's word will do", mutate: breakFunction("private.claimed_send(bigint,integer)", " AND e.attempts = p_attempt", ""), fails: "only for whoever holds the event" },
      { name: "sending isn't recorded", mutate: breakFunction("private.end_send(uuid,text)", "IF p_outcome = 'sent' THEN", "IF false THEN"), fails: "sent: invited, by the worker" },
      { name: "sent twice", mutate: breakFunction("public.invite_to_send(bigint,integer)", "WHERE s.id = v_send AND s.state = 'queued'", "WHERE s.id = v_send"), fails: "isn't sent twice" },
      { name: "sent to someone who joined", mutate: breakFunction("public.invite_to_send(bigint,integer)", "ON p.id = s.person_id AND p.state = 'pending'\n    JOIN public.person_contacts k ON k.person_id = p.id AND private.address_hash(k.email) = s.address", "ON p.id = s.person_id\n    LEFT JOIN public.person_contacts k ON k.person_id = p.id"), fails: "not sent: joined" },
      { name: "sent to the new address with the dead link", mutate: breakFunction("public.invite_to_send(bigint,integer)", " AND private.address_hash(k.email) = s.address\n    JOIN public.invites i ON i.token = s.token AND i.revoked_at IS NULL", "\n    JOIN public.invites i ON i.token = s.token"), fails: "not sent: corrected" },
      { name: "sent for an archived crew", mutate: breakFunction("public.invite_to_send(bigint,integer)", " AND c.archived_at IS NULL", ""), fails: "not sent: archived" },
      { name: "sent for someone who isn't an admin", mutate: breakFunction("public.invite_to_send(bigint,integer)", " AND me.role = 'admin'", ""), fails: "not sent: not their admin now" },
    ],
  );

  rule(
    "99: one that fails says so, and one that must wait does",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const send = async () => {
        expect(await queue(db, w.ann, w.crew, [ivy])).toEqual(["queued"]);
        return (await claim(db))[0];
      };
      const told = () => db.one<number>("SELECT count(*) FROM realtime.messages WHERE topic = $1", [`crew:${w.crew}`]);
      const refused = await send();
      const before = await told();
      await end(db, refused, "failed");
      await finish(db, refused);
      expect(await shown(db, w, ivy), "refused for good: failed, and not invited").toEqual({ ...NOT_YET, send_state: "failed" });
      expect(await told(), "and the crew's open screens hear").toBe(before + 1);

      let e = await send();
      expect(await shown(db, w, ivy), "asked again: on its way").toMatchObject({ send_state: "sending" });
      for (let n = 1; n < 5; n++) {
        await finish(db, e, "boom");
        await db.sql("UPDATE events SET run_after = now() WHERE id = $1", [e.id]);
        [e] = await claim(db);
      }
      expect(await shown(db, w, ivy), "not until the last try").toMatchObject({ send_state: "sending" });
      await finish(db, e, "boom");
      expect(await shown(db, w, ivy), "five tries: failed").toMatchObject({ send_state: "failed" });
      e = await send();
      await db.sql("UPDATE events SET attempts = 5, claimed_at = now() - interval '6 minutes' WHERE id = $1", [e.id]);
      expect((await claim(db)).map((x) => x.status)).toEqual(["dead"]);
      expect(await shown(db, w, ivy), "a worker that stopped each time: failed").toMatchObject({ send_state: "failed" });
      await correct(db, w, ivy, "ivy.right@guard.test");
      expect(await shown(db, w, ivy), "corrected: no longer failed").toEqual(NOT_YET);

      e = await send();
      const wait = async (until: string, attempts = e.attempts) =>
        (await db.service(`SELECT postpone_event($1, $2, now() + interval '${until}', 'daily limit') AS ok`, [e.id, attempts])).rows[0].ok;
      const row = async () => (await db.sql("SELECT status, attempts, last_error, round(extract(epoch FROM run_after - now()) / 3600) AS hours FROM events WHERE id = $1", [e.id]))[0];
      expect(await wait("3 hours", 9), "only for whoever holds it").toBe(false);
      expect(await wait("3 hours")).toBe(true);
      expect(await row(), "it waits, and the try doesn't count").toEqual({ status: "queued", attempts: 0, last_error: "daily limit", hours: 3 });
      expect(await claim(db)).toEqual([]);
      expect(await shown(db, w, ivy), "still on its way").toMatchObject({ send_state: "sending" });
      await db.sql("UPDATE events SET run_after = now() WHERE id = $1", [e.id]);
      [e] = await claim(db);
      await wait("40 days");
      expect((await row()).hours, "a day at most").toBe(25);
      expect(await refusal(db.as(w.ann, "SELECT postpone_event(1, 1, now(), '')")), "and not from a login").toBe("42501");

      await db.sql("INSERT INTO private.invite_sends (crew_id, person_id, address, token, state, ended_at) SELECT $1, $2, '', gen_random_uuid(), 'sent', now() - d FROM unnest(ARRAY[interval '25 hours', interval '3 days']) d", [w.crew, ivy]);
      await db.sql("UPDATE private.invite_sends SET asked_at = now() - interval '9 days' WHERE state = 'queued'");
      await db.sql("SELECT private.prune_events()");
      expect(await db.sql("SELECT state, count(*) AS n FROM private.invite_sends WHERE state IN ('queued', 'sent') GROUP BY state ORDER BY state"), "what ended goes after two days; what waits stays").toEqual([{ state: "queued", n: 1 }, { state: "sent", n: 1 }]);
    },
    [
      { name: "a refusal isn't shown", mutate: breakFunction("private.end_send(uuid,text)", "CASE WHEN p_outcome = 'failed' THEN 'failed' END", "NULL"), fails: "refused for good" },
      { name: "nobody is told", mutate: breakFunction("private.end_send(uuid,text)", "PERFORM realtime.send(", "PERFORM jsonb_build_array("), fails: "the crew's open screens hear" },
      { name: "giving up isn't noticed", mutate: noop("private.invite_send_dead()", "RETURN NULL"), fails: "five tries: failed" },
      { name: "a corrected one still reads failed", mutate: breakFunction("private.contact_corrected()", "SET send_state = NULL", "SET send_state = send_state"), fails: "corrected: no longer failed" },
      { name: "waiting uses up a try", mutate: breakFunction("public.postpone_event(bigint,integer,timestamptz,text)", "e.attempts - 1", "e.attempts"), fails: "the try doesn't count" },
      { name: "any attempt may postpone", mutate: breakFunction("public.postpone_event(bigint,integer,timestamptz,text)", " AND e.attempts = p_attempt", ""), fails: "only for whoever holds it" },
      { name: "a wrong date loses it", mutate: breakFunction("public.postpone_event(bigint,integer,timestamptz,text)", "interval '25 hours'", "interval '99 days'"), fails: "a day at most" },
      { name: "what waits is pruned", mutate: breakFunction("private.prune_events()", "state <> 'queued' AND ended_at", "asked_at"), fails: "what waits stays" },
    ],
  );

  rule(
    "96b: two asks at the same moment are counted one after the other",
    async (db) => {
      const w = await world(db);
      await db.sql("GRANT EXECUTE ON FUNCTION queue_invites(uuid, uuid, uuid[], text) TO authenticated"); // `together` runs as logins
      await db.sql("CREATE TABLE answers (result text)");
      await db.sql("GRANT INSERT ON answers TO authenticated");
      const ask = (by: Login): [Login, string] => [by, `INSERT INTO answers SELECT result FROM queue_invites('${by.id}', '${w.crew}', ARRAY['${w.p.ivy}']::uuid[])`];
      await db.together(ask(w.ann), ask(w.fay));
      expect((await db.sql("SELECT result FROM answers ORDER BY result")).map((r) => r.result), "one goes").toEqual(["queued", "sent_today"]);
      expect(await db.one("SELECT count(*) FROM events WHERE kind = 'email_send'")).toBe(1);

      const people: string[] = [];
      for (let i = 0; i < 49; i++) people.push(await add(db, w, `P${i}`));
      const other = await db.oneAs<string>(w.ann, "SELECT create_crew('Other')");
      const mo = await db.oneAs<string>(w.ann, "SELECT add_person($1, 'Mo', 'mo@guard.test')", [other]);
      await db.sql("DELETE FROM private.invite_sends");
      await queue(db, w.ann, w.crew, people);
      await db.sql("DELETE FROM answers");
      await db.together(ask(w.ann), [w.ann, `INSERT INTO answers SELECT result FROM queue_invites('${w.ann.id}', '${other}', ARRAY['${mo}']::uuid[])`]);
      expect((await db.sql("SELECT result FROM answers ORDER BY result")).map((r) => r.result), "the fiftieth is one of them").toEqual(["daily_limit", "queued"]);
    },
    [
      { name: "the admin's count isn't held", mutate: breakFunction("public.queue_invites(uuid,uuid,uuid[],text)", "PERFORM pg_advisory_xact_lock(hashtextextended('invites by ' || p_asker, 0));", ""), fails: "the fiftieth is one of them" },
    ],
  );
});

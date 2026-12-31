import { describe, expect } from "vitest";
import { breakFunction, refusal, rule, run, type GuardDb, type Login } from "./guardDb";
import { add, address, claim, correct, deliver, end, finish, hashes, hashOf, later, mail, PRINT, printOf, queue, queueWithout, stop, words } from "./invites";
import { goLive, id, member, world } from "./world";

/** Section 16, rows 160 to 168: the invite rules (P3-07, migrations 019 and 020). */

const QUEUE = "public.queue_invites(uuid,uuid,uuid[],text,jsonb,text)";
const SEND = "public.invite_to_send(bigint,integer,text,text)";
/** The person's state in the crew, or "gone". */
const state = async (db: GuardDb, person: string) => ((await db.sql("SELECT state FROM people WHERE id = $1", [person]))[0]?.state ?? "gone") as string;
const crewOf = (db: GuardDb, by: Login, name: string) => db.oneAs<string>(by, "SELECT create_crew($1)", [name]);
const link = (db: GuardDb, by: Login, person: string) => db.oneAs<string>(by, "SELECT person_invite($1)", [person]);
const stoppedAmong = async (db: GuardDb, asker: string, ...emails: string[]) =>
  (await db.service("SELECT * FROM stopped_emails($1, $2, $3)", [asker, hashes(...emails), PRINT])).rows.map((r) => Object.values(r)[0]);
const confirm = (db: GuardDb, l: Login) => db.sql("UPDATE auth.users SET email_confirmed_at = now() WHERE id = $1", [l.id]);
const preview = async (db: GuardDb, token: string) => (await db.anon("SELECT * FROM invite_preview($1)", [token])).rows[0];

describe("the invite rules", () => {
  rule(
    "160: stop takes them out of every crew that asked, and nothing else",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;      // a player's seat in a finished game is a result
      await db.sql("INSERT INTO game_players (game_id, person_id) VALUES ($1, $2)", [w.crewGame, ivy]);
      await goLive(db, w.crewGame);
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [w.crewGame]);
      const other = await crewOf(db, w.ann, "Other");
      const listed = await add(db, w.ann, other, "Ivy");
      const third = await crewOf(db, w.ann, "Third");
      const [, tom] = await member(db, third, "Tom");
      const suggested = await db.oneAs<string>(w.ann, "SELECT suggest_person($1, 'Ivy', 'ivy@guard.test')", [third]);
      const jo = await add(db, w.ann, other, "Jo");
      expect(await queue(db, w.ann, w.crew, [ivy])).toEqual(["queued"]);
      expect(await deliver(db)).toEqual(["ivy@guard.test"]);
      const token = await link(db, w.ann, ivy);

      await stop(db, "ivy@guard.test");
      expect(await state(db, ivy), "with results: a past member").toBe("former");
      expect(await db.one("SELECT count(*) FROM game_players WHERE person_id = $1", [ivy]), "whose results stay").toBe(1);
      expect(await db.sql("SELECT 1 FROM person_contacts WHERE email = 'ivy@guard.test'"), "and no crew keeps the address").toEqual([]);
      expect(await state(db, listed), "without: gone, never emailed there or not").toBe("gone");
      expect(await state(db, suggested), "suggested: gone too").toBe("gone");
      expect([await state(db, jo), await state(db, tom)], "nobody else is touched").toEqual(["pending", "member"]);
      expect(await preview(db, token), "and the link is over").toBeUndefined();
      expect(await db.sql("SELECT s::text AS row FROM private.stopped_addresses s WHERE s::text LIKE '%@%'"), "the list holds no address").toEqual([]);

      // Someone in a crew already, by a link sent to another address of theirs, stays in it.
      await stop(db, w.dan.email);
      expect(await state(db, w.p.dan), "a crew they joined isn't touched").toBe("member");
      await stop(db, "ivy@guard.test");
      expect(await db.one("SELECT count(*) FROM private.stopped_addresses"), "said twice is once").toBe(2);
      await db.service("SELECT allow_invites($1, $2)", [hashOf("ivy@guard.test"), PRINT]);
      expect(await state(db, ivy), "allowed again: back in no crew").toBe("former");
      expect(await stoppedAmong(db, w.ann.id, "ivy@guard.test", w.dan.email), "and may be asked").toEqual([w.dan.email]);
    },
    [
      { name: "the row goes, results or not", mutate: breakFunction("public.stop_invites(text,text)", "PERFORM private.person_leaves(v_person);", "DELETE FROM public.game_players WHERE person_id = v_person; DELETE FROM public.people WHERE id = v_person;"), fails: "with results: a past member" },
      { name: "only where they were emailed", mutate: breakFunction("public.stop_invites(text,text)", "OR k.email IN (SELECT x.email FROM public.person_contacts x WHERE x.address_hash = p_address_hash)", ""), fails: "and no crew keeps the address" },
      { name: "everyone goes", mutate: breakFunction("public.stop_invites(text,text)", "WHERE k.address_hash = p_address_hash", "WHERE true"), fails: "nobody else is touched" },
      { name: "allowing does nothing", mutate: breakFunction("public.allow_invites(text,text)", "DELETE FROM private.stopped_addresses WHERE address_hash = p_address_hash;", ""), fails: "and may be asked" },
    ],
  );

  rule(
    "161: no key, no email",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const sends = () => db.one<string>("SELECT state FROM private.invite_sends");
      expect(await queueWithout(db, w.ann, w.crew, [ivy]), "asked with no key: it waits").toEqual(["queued"]);
      const [e] = await claim(db);
      expect(await address(db, e)).toBe("ivy@guard.test");
      expect(await refusal(words(db, e, hashOf("ivy@guard.test"), null)), "no key: refused").toBe("22023");
      expect(await refusal(words(db, e, null)), "no hash: refused").toBe("22023");
      expect(await refusal(words(db, e, "ivy@guard.test")), "an address where the hash goes: refused").toBe("22023");
      expect(await sends(), "and each is still there to try again").toBe("queued");
      expect((await words(db, e, hashOf("ivy@guard.test")))?.to, "with the key: it goes").toBe("ivy@guard.test");

      const another = printOf("another key");
      expect(await refusal(words(db, e, hashOf("ivy@guard.test", "another key"), another)), "another key: refused").toBe("22023");
      for (const call of ["stop_invites", "allow_invites", "invites_stopped"])
        expect(await refusal(db.service(`SELECT ${call}($1, $2)`, [hashOf("x@guard.test"), another])), `${call}: refused with another key`).toBe("22023");
      expect(await refusal(db.service("SELECT * FROM stopped_emails($1, $2, $3)", [w.ann.id, "{}", another])), "stopped_emails: refused with another key").toBe("22023");
      expect(await refusal(db.service("SELECT * FROM queue_invites($1, $2, $3, NULL, '{}', $4)", [w.ann.id, w.crew, [ivy], another])), "queue_invites: refused with another key").toBe("22023");
      expect(await words(db, { ...e, attempts: 9 }, hashOf("ivy@guard.test")), "and only for whoever holds the event").toBeNull();
    },
    [
      { name: "a missing key passes", mutate: breakFunction("private.check_email_key(text)", "IF p_key_print IS NULL OR", "IF p_key_print IS NULL THEN RETURN; END IF; IF"), fails: "no key: refused" },
      { name: "a missing hash passes", mutate: breakFunction("private.hold_address(text)", "IF p_hash IS NULL OR", "IF"), fails: "no hash: refused" },
      { name: "any key will do", mutate: breakFunction("private.check_email_key(text)", "IF p_key_print IS DISTINCT FROM", "IF false AND p_key_print IS DISTINCT FROM"), fails: "another key: refused" },
    ],
  );

  rule(
    "162: a stopped address isn't emailed, however it got there",
    async (db) => {
      const w = await world(db);
      await stop(db, "sue@guard.test");
      expect(await stoppedAmong(db, w.ann.id, "sue@guard.test", "ivy@guard.test"), "the check before a save finds them").toEqual(["sue@guard.test"]);
      // An admin's login can call add_person itself, and so gets past that check.
      const sue = await add(db, w.ann, w.crew, "Sue");
      expect(await queue(db, w.ann, w.crew, [sue, w.p.ivy]), "asked for: stopped, and the rest go").toEqual(["stopped", "queued"]);
      expect(await state(db, sue), "and they are taken out").toBe("gone");
      expect(await deliver(db)).toEqual(["ivy@guard.test"]);

      const again = await add(db, w.ann, w.crew, "Sue");
      await db.sql("INSERT INTO game_players (game_id, person_id) VALUES ($1, $2)", [w.crewGame, again]);
      await goLive(db, w.crewGame);
      await db.sql("UPDATE games SET status = 'complete' WHERE id = $1", [w.crewGame]);
      expect(await queueWithout(db, w.ann, w.crew, [again]), "with no key nobody can tell yet").toEqual(["queued"]);
      expect(await deliver(db), "the check before the send holds").toEqual([]);
      expect(await state(db, again), "with results: a past member").toBe("former");
      expect(await db.sql("SELECT state, count(*) AS n FROM private.invite_sends GROUP BY state ORDER BY state"), "and it doesn't count").toEqual([{ state: "dropped", n: 1 }, { state: "sent", n: 1 }]);

      const third = await add(db, w.ann, w.crew, "Kay");
      expect(await queue(db, w.ann, w.crew, [third])).toEqual(["queued"]);
      await stop(db, "kay@guard.test");
      expect(await deliver(db), "stopped while one was on its way").toEqual([]);

      // Making an account with the address lifts it, once they have shown the address is theirs.
      const login = await db.login("Sue", false);
      const asked = () => stoppedAmong(db, w.ann.id, "sue@guard.test");
      expect(await asked(), "an account nobody confirmed lifts nothing").toEqual(["sue@guard.test"]);
      await confirm(db, login);
      expect(await asked(), "a confirmed one does").toEqual([]);
      const page = async () => Object.values((await db.service("SELECT invites_stopped($1, $2)", [hashOf("sue@guard.test"), PRINT])).rows[0])[0];
      expect(await page(), "which the stop page can't know yet").toBe(true);
      expect(await queue(db, w.ann, w.crew, [await add(db, w.ann, w.crew, "Sue")])).toEqual(["queued"]);
      expect(await deliver(db)).toEqual(["sue@guard.test"]);
      expect(await page(), "invited since: the stop page asks again").toBe(false);
      await stop(db, "sue@guard.test");
      expect(await asked(), "and stopping after that counts").toEqual(["sue@guard.test"]);
      expect(await page(), "and the page says so").toBe(true);
    },
    [
      { name: "asking doesn't check", mutate: breakFunction(QUEUE, "IF private.is_stopped(v_hash, k.email) THEN", "IF false THEN"), fails: "asked for: stopped" },
      { name: "sending doesn't check", mutate: breakFunction(SEND, "IF private.is_stopped(p_address_hash, v_mail ->> 'to') THEN", "IF false THEN"), fails: "the check before the send holds" },
      { name: "they stay in the crew", mutate: breakFunction(SEND, "PERFORM private.person_leaves(s.person_id);", ""), fails: "with results: a past member" },
      { name: "any account lifts it", mutate: breakFunction("private.is_stopped(text,text)", "AND u.email_confirmed_at > s.stopped_at", ""), fails: "an account nobody confirmed" },
      { name: "once lifted, always lifted", mutate: breakFunction("private.is_stopped(text,text)", "u.email_confirmed_at > s.stopped_at", "u.email_confirmed_at IS NOT NULL"), fails: "stopping after that counts" },
      { name: "the stop page doesn't know", mutate: breakFunction("public.invites_stopped(text,text)", "AND NOT private.is_stopped(p_address_hash, k.email)", "AND false"), fails: "the stop page asks again" },
      { name: "an account never lifts it", mutate: breakFunction("private.is_stopped(text,text)", "u.email_confirmed_at > s.stopped_at", "false"), fails: "a confirmed one does" },
    ],
  );

  rule(
    "163: only a refused address starts the 30 days, and only an invite really on its way ends them",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const began = () => db.one<string | null>("SELECT failed_at FROM person_contacts WHERE person_id = $1", [ivy]);
      const reads = () => db.one<string | null>("SELECT send_state FROM person_contacts WHERE person_id = $1", [ivy]);
      const ask = () => queue(db, w.ann, w.crew, [ivy]);
      const elsewhere = await db.one<string>("SELECT crew_id FROM people WHERE account_id = $1", [w.eve.id]);

      await ask();
      await deliver(db, "failed");
      expect([await reads(), await began()], "our mistake, or an outage: failed, and no count").toEqual(["failed", null]);
      await ask();
      for (let n = 0; n < 5; n++) {
        await db.sql("UPDATE events SET run_after = now() WHERE kind = 'email_send' AND status = 'queued'");
        const [e] = await claim(db);
        await finish(db, e, "boom");
      }
      expect([await reads(), await began()], "given up after five tries: the same").toEqual(["failed", null]);
      await ask();
      await deliver(db, "refused");
      expect(await reads()).toBe("failed");
      expect(await began(), "a refused address: the count starts").not.toBeNull();
      await db.sql("UPDATE person_contacts SET failed_at = now() - interval '29 days' WHERE person_id = $1", [ivy]);
      const start = await began();

      // Over a daily limit: not queued at all.
      await db.sql("INSERT INTO private.invite_sends (crew_id, person_id, token, asked_by, state, ended_at) SELECT $1, $2, gen_random_uuid(), $3, 'sent', now() FROM generate_series(1, 50)", [w.crew, w.p.gus, w.ann.id]);
      expect(await ask()).toEqual(["daily_limit"]);
      expect(await began(), "over the admin's limit: it runs on").toBe(start);
      await db.sql("DELETE FROM private.invite_sends");
      await db.sql("INSERT INTO private.invite_sends (crew_id, person_id, address_hash, token, state, ended_at) SELECT $1, $2, $3, gen_random_uuid(), 'sent', now() FROM generate_series(1, 3)", [elsewhere, w.p.gus, hashOf("ivy@guard.test")]);
      expect(await ask()).toEqual(["address_limit"]);
      expect(await began(), "over the address's limit: it runs on").toBe(start);
      await db.sql("DELETE FROM private.invite_sends");
      // Queued, and then held by the list of who Production may email.
      expect(await ask()).toEqual(["queued"]);
      expect([await reads(), await began()], "really on its way: it ends").toEqual(["sending", null]);
      await deliver(db, "dropped");
      expect([await reads(), await began()], "held before it went: it runs on, from the same day").toEqual(["failed", start]);

      await ask();
      await deliver(db);
      expect([await reads(), await began()], "sent: nothing to count").toEqual([null, null]);
      await later(db, 25);
      await ask();
      await deliver(db, "refused");
      expect(await began(), "refused again: a new 30 days").not.toBe(start);
      await correct(db, w, ivy, "ivy.right@guard.test");
      expect(await db.sql("SELECT send_state, failed_at, address_hash FROM person_contacts WHERE person_id = $1", [ivy]), "a corrected email starts clean").toEqual([{ send_state: null, failed_at: null, address_hash: null }]);
    },
    [
      { name: "any failure starts it", mutate: breakFunction("private.end_send(uuid,text)", "CASE p_outcome WHEN 'refused' THEN now()", "CASE p_outcome WHEN 'refused' THEN now() WHEN 'failed' THEN now()"), fails: "our mistake, or an outage" },
      { name: "a refusal doesn't", mutate: breakFunction("private.end_send(uuid,text)", "CASE p_outcome WHEN 'refused' THEN now()", "CASE p_outcome WHEN 'refused' THEN NULL"), fails: "a refused address: the count starts" },
      { name: "asking is enough to end it", mutate: breakFunction(QUEUE, "IF v_left <= 0 THEN", "UPDATE public.person_contacts x SET failed_at = NULL WHERE x.person_id = v_person; IF v_left <= 0 THEN"), fails: "over the admin's limit" },
      { name: "sending doesn't end it", mutate: breakFunction(QUEUE, "SET send_state = 'sending', failed_at = NULL,", "SET send_state = 'sending',"), fails: "really on its way: it ends" },
      { name: "one held ends it", mutate: breakFunction("private.end_send(uuid,text)", "WHEN 'dropped' THEN s.failed_before", ""), fails: "held before it went" },
      { name: "a corrected one keeps it", mutate: breakFunction("private.contact_corrected()", "failed_at = NULL, ", ""), fails: "a corrected email starts clean" },
    ],
  );

  rule(
    "164: three a day to one address, from all crews together",
    async (db) => {
      const w = await world(db);
      const at: [string, string][] = [];
      for (let i = 0; i < 6; i++) {
        const crew = await crewOf(db, w.ann, `Crew ${i}`);
        at.push([crew, await add(db, w.ann, crew, "Ned")]);
      }
      const ask = async (n: number) => (await queue(db, w.ann, at[n][0], [at[n][1]]))[0];
      expect([await ask(0), await ask(1)]).toEqual(["queued", "queued"]);
      await deliver(db);
      expect(await ask(2)).toBe("queued");
      expect(await ask(3), "a fourth crew: not today, one on its way counted").toBe("address_limit");
      await deliver(db, "failed");
      expect(await ask(3), "a failed one doesn't count").toBe("queued");
      await deliver(db);
      expect(await ask(4), "and the third that went does").toBe("address_limit");
      await later(db, 25);
      expect(await ask(4), "tomorrow").toBe("queued");
      await deliver(db);

      // Asked for with no key, nobody could count them. The check before each send does.
      await db.sql("DELETE FROM private.invite_sends");
      for (const [crew, ned] of at.slice(0, 5)) expect(await queueWithout(db, w.ann, crew, [ned])).toEqual(["queued"]);
      expect((await deliver(db)).length, "three go, and the rest are dropped").toBe(3);

      await db.sql("DELETE FROM private.invite_sends");
      await queue(db, w.ann, at[0][0], [at[0][1]]);
      await queue(db, w.ann, at[1][0], [at[1][1]]);
      await db.sql("GRANT EXECUTE ON FUNCTION queue_invites(uuid, uuid, uuid[], text, jsonb, text) TO authenticated"); // `together` runs as logins
      await db.sql("CREATE TABLE answers (result text)");
      await db.sql("GRANT INSERT ON answers TO authenticated");
      await db.sql("INSERT INTO people (crew_id, account_id, name, state, role) VALUES ($1, $2, 'Fay', 'member', 'admin')", [at[3][0], w.fay.id]);
      const one = (by: Login, n: number): [Login, string] => [by, `INSERT INTO answers SELECT result FROM queue_invites('${by.id}', '${at[n][0]}', ARRAY['${at[n][1]}']::uuid[], NULL, '${hashes("ned@guard.test")}', '${PRINT}')`];
      await db.together(one(w.ann, 2), one(w.fay, 3));
      expect((await db.sql("SELECT result FROM answers ORDER BY result")).map((r) => r.result), "two admins at the same moment: one of them").toEqual(["address_limit", "queued"]);
    },
    [
      { name: "no limit", mutate: breakFunction("private.address_limit(uuid,text,uuid,uuid)", ">= 3", ">= 99"), fails: "a fourth crew: not today" },
      { name: "sending doesn't check", mutate: breakFunction(SEND, "IF private.address_limit(s.crew_id, p_address_hash, s.token, v_send) IS NOT NULL THEN", "IF false THEN"), fails: "three go, and the rest are dropped" },
      { name: "nobody takes turns", mutate: run("CREATE OR REPLACE FUNCTION private.hold_address(p_hash text) RETURNS void LANGUAGE sql AS 'SELECT NULL::void'"), fails: "two admins at the same moment" },
    ],
  );

  rule(
    "165: an invite is answered by whoever has shown the address is theirs",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const me = await db.login("Ivy", false);
      const cards = async (l: Login = me) => (await db.rowsAs(l, "SELECT person_id FROM my_waiting_invites()")).map((r) => r.person_id);
      const join = (l: Login, person = ivy) => refusal(db.as(l, "SELECT join_waiting_invite($1)", [person]));
      const decline = (l: Login, person = ivy) => refusal(db.as(l, "SELECT decline_waiting_invite($1)", [person]));
      await confirm(db, me);
      expect(await cards(), "only listed: nobody has asked yet").toEqual([]);
      expect(await join(me), "so there is nothing to join").toBe("42501");
      const token = await link(db, w.ann, ivy);
      expect(await db.rowsAs(me, "SELECT * FROM my_waiting_invites()"), "a copied link is asking, and the card says who").toEqual([
        { person_id: ivy, crew_id: w.crew, crew_name: "The Crew", crew_color: "default", crew_mark: "pmdf", person_name: "Ivy", inviter_name: "Ann" },
      ]);
      await db.sql("UPDATE auth.users SET email_confirmed_at = NULL WHERE id = $1", [me.id]);
      expect(await cards(), "an address nobody confirmed has no card").toEqual([]);
      expect([await join(me), await decline(me)], "and no answer").toEqual(["42501", "42501"]);
      await confirm(db, me);
      expect(await cards(w.eve), "nobody else has it").toEqual([]);
      expect([await join(w.eve), await decline(w.eve)], "or answers it").toEqual(["42501", "42501"]);
      expect([await join(w.eve, id()), await decline(w.eve, id())], "and one that isn't there is refused the same way").toEqual(["42501", "42501"]);
      for (const change of ["archived_at", "deleted_at"]) {
        await db.sql(`UPDATE crews SET ${change} = now() WHERE id = $1`, [w.crew]);
        expect([await cards(), await join(me)], `not for a crew with ${change}`).toEqual([[], "42501"]);
        await db.sql(`UPDATE crews SET ${change} = NULL WHERE id = $1`, [w.crew]);
      }
      const third = await crewOf(db, w.ann, "Third");
      const sug = await db.oneAs<string>(w.ann, "SELECT suggest_person($1, 'Ivy', 'ivy@guard.test')", [third]);
      await db.sql("INSERT INTO invites (kind, crew_id, person_id) VALUES ('person', $1, $2)", [third, sug]);      // nothing makes one; if something did
      expect(await cards(), "a suggestion isn't an invite").toEqual([ivy]);
      expect([await join(me, sug), await decline(me, sug)]).toEqual(["42501", "42501"]);

      const told = () => db.one<number>("SELECT count(*) FROM realtime.messages WHERE topic = $1", [`crew:${w.crew}`]);
      const before = await told();
      expect(await decline(me)).toBe("accepted");
      expect(await db.rowsAs(w.ann, "SELECT p.state, k.declined_at IS NOT NULL AS declined FROM people p JOIN person_contacts k ON k.person_id = p.id WHERE p.id = $1", [ivy]), "dismissed: the admins see it").toEqual([{ state: "pending", declined: true }]);
      expect(await told(), "at once").toBe(before + 1);
      expect([await cards(), await join(me)], "the card is gone").toEqual([[], "42501"]);
      expect((await preview(db, token)).status, "and the link is over").toBe("not_valid");
      expect(await decline(me), "said twice is once").toBe("accepted");
      expect(await refusal(link(db, w.ann, ivy)), "no new link").toBe("55000 invite_declined");
      expect(await queue(db, w.ann, w.crew, [ivy]), "and no email").toEqual(["declined"]);
      await db.as(w.ann, "UPDATE invites SET revoked_at = NULL WHERE token = $1", [token]);
      expect([(await preview(db, token)).status, await refusal(db.as(me, "SELECT accept_invite($1)", [token]))], "an old link brought back stays over").toEqual(["not_valid", "55000 invite_not_valid"]);

      await db.as(w.ann, "SELECT remove_person($1)", [ivy]);
      const again = await add(db, w.ann, w.crew, "Ivy");
      await db.sql("UPDATE people SET role = 'admin' WHERE id = $1", [again]);
      await link(db, w.ann, again);
      expect(await cards(), "removed and added again: asked again").toEqual([again]);
      expect(await db.oneAs(me, "SELECT join_waiting_invite($1)", [again]), "Join: in that crew").toBe(w.crew);
      expect(await db.sql("SELECT state, role, account_id FROM people WHERE id = $1", [again]), "as they were invited").toEqual([{ state: "member", role: "admin", account_id: me.id }]);
      expect(await db.sql("SELECT 1 FROM person_contacts WHERE person_id = $1", [again]), "and the crew keeps no address").toEqual([]);
      expect([await cards(), await join(me, again)], "once").toEqual([[], "42501"]);
      // In the crew already, and then their sign-in email becomes one that was invited: nothing to join.
      const twin = await add(db, w.ann, w.crew, "Ivy2");
      await link(db, w.ann, twin);
      await db.sql("UPDATE auth.users SET email = 'ivy2@guard.test' WHERE id = $1", [me.id]);
      expect(await cards(), "no card for a crew they're in").toEqual([]);

      // An invited admin is one only with the address confirmed.
      const max = await add(db, w.ann, w.crew, "Max");
      await db.sql("UPDATE people SET role = 'admin' WHERE id = $1", [max]);
      await db.as(await db.login("Max", false), "SELECT accept_invite($1)", [await link(db, w.ann, max)]);
      expect(await db.sql("SELECT state, role FROM people WHERE id = $1", [max]), "by the link, with nothing confirmed: a member").toEqual([{ state: "member", role: "member" }]);
    },
    [
      { name: "a card for a crew they're in", mutate: breakFunction("public.my_waiting_invites()", "AND x.state <> 'suggested')", "AND false)"), fails: "no card for a crew they're in" },
      { name: "an unconfirmed address will do", mutate: breakFunction("private.my_confirmed_email()", " AND u.email_confirmed_at IS NOT NULL", ""), fails: "an address nobody confirmed" },
      { name: "everybody's cards", mutate: breakFunction("public.my_waiting_invites()", "k.email = (SELECT private.my_confirmed_email())", "(SELECT private.my_confirmed_email()) IS NOT NULL"), fails: "nobody else has it" },
      { name: "anyone declines", mutate: breakFunction("public.decline_waiting_invite(uuid)", " AND k.email = private.my_confirmed_email()", ""), fails: "and no answer" },
      { name: "a card for an archived crew", mutate: breakFunction("public.my_waiting_invites()", " AND c.archived_at IS NULL", ""), fails: "not for a crew with archived_at" },
      { name: "a suggestion is an invite", mutate: async (db) => {
        await db.mutateFunction("public.my_waiting_invites()", " AND p.state = 'pending'", "");
        await db.mutateFunction("public.my_waiting_invites()", " AND NOT k.is_suggestion", "");
      }, fails: "a suggestion isn't an invite" },
      { name: "nobody is told", mutate: breakFunction("private.tell_people_changed(uuid)", "PERFORM realtime.send(", "PERFORM jsonb_build_array("), fails: "at once" },
      { name: "a declined one gets a new link", mutate: breakFunction("public.person_invite(uuid)", " AND k.declined_at IS NOT NULL", " AND false"), fails: "no new link" },
      { name: "a declined one is emailed", mutate: breakFunction(QUEUE, "IF k.declined_at IS NOT NULL THEN", "IF false THEN"), fails: "and no email" },
      { name: "an old link still works", mutate: breakFunction("public.accept_invite(uuid)", " AND k.declined_at IS NOT NULL", " AND false"), fails: "an old link brought back" },
      { name: "an unconfirmed admin", mutate: breakFunction("private.join_person(uuid,uuid)", " AND u.email_confirmed_at IS NOT NULL", ""), fails: "with nothing confirmed: a member" },
    ],
  );

  rule(
    "166: what the page behind the link says",
    async (db) => {
      const w = await world(db);
      const { ivy } = w.p;
      const token = await link(db, w.ann, ivy);
      const from = async (t = token) => (await preview(db, t)).inviter_name;
      expect(await preview(db, token), "who it is for: not to someone signed out").toMatchObject({ status: "ok", person_name: null, inviter_name: "Ann" });
      expect(await link(db, w.fay, ivy), "one link").toBe(token);
      expect(await from(), "from the last who asked").toBe("Fay");
      await db.sql("UPDATE people SET state = 'former', role = 'member', left_at = now(), account_id = NULL WHERE id = $1", [w.p.fay]);
      expect(await from(), "not one who has left").toBeNull();
      const forged = id();
      await db.as(w.ann, "INSERT INTO invites (token, kind, crew_id, person_id, created_by) VALUES ($1, 'person', $2, $3, $4)", [forged, w.crew, ivy, w.p.bob]);
      expect(await from(forged), "a login can't sign for someone else").toBe("Ann");
      const crewLink = id();
      await db.as(w.ann, "INSERT INTO invites (token, kind, crew_id) VALUES ($1, 'crew_link', $2)", [crewLink, w.crew]);
      expect(await from(crewLink), "a crew link names nobody").toBeNull();

      const mine = async (l: Login, t = token) => (await db.rowsAs(l, "SELECT * FROM invite_and_me($1)", [t]))[0];
      const me = await db.login("Ivy", false);
      expect(await refusal(db.anon("SELECT * FROM invite_and_me($1)", [token])), "the invited address: not to someone signed out").toBe("42501");
      expect(await mine(me), "not confirmed: not known to be theirs").toMatchObject({ is_mine: false });
      await confirm(db, me);
      expect(await mine(me), "never the whole address").toEqual({ invited_as: "i•••@guard.test", is_mine: true, in_crew: false, asked: false, crew_id: null, my_name: null });
      const named = async (l: Login) => (await db.rowsAs(l, "SELECT * FROM invite_preview($1)", [token]))[0].person_name;
      expect(await named(w.eve), "who it is for, once signed in").toBe("Ivy");
      expect(await mine(w.eve), "another login is told which address, and not all of it").toEqual({ invited_as: "i•••@guard.test", is_mine: false, in_crew: false, asked: false, crew_id: null, my_name: null });
      expect(await mine(w.dan), "in it already: which crew, and as whom").toMatchObject({ is_mine: false, in_crew: true, crew_id: w.crew, my_name: "Dan" });
      const masked = (await db.sql("SELECT private.masked_email(e) AS m FROM unnest($1::text[]) WITH ORDINALITY t(e, n) ORDER BY n", [["dad.r@home.test", "mary@home.test", "dad@home.test", "d@home.test", '"a@b"@home.test']])).map((r) => r.m);
      expect(masked, "a short one shows only its first letter").toEqual(["d•••r@home.test", "m•••y@home.test", "d•••@home.test", "d•••@home.test", '"•••"@home.test']);
      expect(await mine(w.eve, id()), "a link that isn't one says nothing").toBeUndefined();
      await db.sql("UPDATE invites SET revoked_at = now() WHERE token = $1", [token]);
      expect(await mine(w.eve), "one that is over gives no address").toMatchObject({ invited_as: null });
      expect(await mine(w.dan), "and still opens the crew for someone in it").toMatchObject({ in_crew: true, crew_id: w.crew });
      await db.sql("UPDATE crews SET deleted_at = now() WHERE id = $1", [w.crew]);
      expect(await mine(w.dan), "but not a deleted one").toMatchObject({ in_crew: true, crew_id: null });
    },
    [
      { name: "from whoever made the link", mutate: breakFunction("private.invite_link(uuid,uuid,uuid)", "SET created_by = p_by", "SET created_by = created_by"), fails: "from the last who asked" },
      { name: "from someone who left", mutate: breakFunction("public.invite_preview(uuid)", " AND m.state = 'member'", ""), fails: "not one who has left" },
      { name: "a login signs for anyone", mutate: run("DROP TRIGGER maker ON invites"), fails: "a login can't sign" },
      { name: "a dead link gives the address", mutate: breakFunction("public.invite_and_me(uuid)", "= 'ok'", "<> 'x'"), fails: "one that is over" },
      { name: "a stranger reads the name", mutate: breakFunction("public.invite_preview(uuid)", "(SELECT auth.uid()) IS NOT NULL", "true"), fails: "not to someone signed out" },
      { name: "the whole address", mutate: breakFunction("public.invite_and_me(uuid)", "private.masked_email(k.email)", "k.email"), fails: "never the whole address" },
      { name: "a short address gives itself away", mutate: breakFunction("private.masked_email(text)", ">= 4", ">= 1"), fails: "never the whole address" },
      { name: "a deleted crew opens", mutate: breakFunction("public.invite_and_me(uuid)", " AND c.deleted_at IS NULL", ""), fails: "not a deleted one" },
    ],
  );

  rule(
    "167: nobody but our server asks who stopped, and it doesn't ask much",
    async (db) => {
      const w = await world(db);
      const h = hashOf("sue@guard.test");
      const calls = {
        stopped_emails: `SELECT * FROM stopped_emails('${w.ann.id}', '${hashes("sue@guard.test")}', '${PRINT}')`,
        stop_invites: `SELECT stop_invites('${h}', '${PRINT}')`,
        allow_invites: `SELECT allow_invites('${h}', '${PRINT}')`,
        invites_stopped: `SELECT invites_stopped('${h}', '${PRINT}')`,
      };
      for (const [name, call] of Object.entries(calls))
        expect([await refusal(db.as(w.ann, call)), await refusal(db.anon(call)), await refusal(db.service(call))], `${name}: only our server`).toEqual(["42501", "42501", "accepted"]);
      for (const t of ["stopped_addresses", "email_key", "invite_sends"])
        expect([await refusal(db.as(w.ann, `SELECT 1 FROM private.${t}`)), await refusal(db.service(`SELECT 1 FROM private.${t}`))], `${t}: read by nobody`).toEqual(["42501", "42501"]);
      expect(await refusal(db.as(w.ann, "SELECT address_hash FROM person_contacts")), "an admin doesn't read the hash").toBe("42501");
      expect(await refusal(db.as(w.ann, "SELECT person_id, crew_id, email, is_suggestion, created_at, send_state, failed_at, declined_at FROM person_contacts")), "and reads the rest").toBe("accepted");
      for (const col of ["address_hash", "failed_at", "declined_at"])
        expect(await refusal(db.as(w.ann, `UPDATE person_contacts SET ${col} = NULL`)), `nor writes ${col}`).toBe("42501");

      const many = Array.from({ length: 59 }, (_, i) => `n${i}@guard.test`);
      await db.sql("DELETE FROM private.account_lookups");
      expect(await stoppedAmong(db, w.ann.id, ...many)).toEqual([]);
      const lookUp = () => refusal(db.service("SELECT email_has_account($1, $2, 'x@guard.test')", [w.ann.id, w.crew]));
      expect(await lookUp(), "sixty an hour, with the other checks").toBe("accepted");
      expect(await refusal(stoppedAmong(db, w.ann.id, "one@guard.test")), "and no more").toBe("55000 lookup_limit");
      expect(await lookUp()).toBe("55000 lookup_limit");
      expect(await refusal(stoppedAmong(db, w.bob.id, ...many, "a@guard.test", "b@guard.test")), "nor more than that at once").toBe("55000 lookup_limit");
    },
    [
      { name: "a login asks", mutate: run("GRANT EXECUTE ON FUNCTION stopped_emails(uuid, jsonb, text) TO authenticated"), fails: "stopped_emails: only our server" },
      { name: "an admin reads the hash", mutate: run("GRANT SELECT ON person_contacts TO authenticated"), fails: "doesn't read the hash" },
      { name: "it isn't counted", mutate: breakFunction("public.stopped_emails(uuid,jsonb,text)", "PERFORM private.count_lookups", "PERFORM jsonb_build_array"), fails: "and no more" },
      { name: "a long list is one check", mutate: breakFunction("private.count_lookups(uuid,integer)", "IF p_many <= c_per_hour THEN", "IF true THEN"), fails: "nor more than that at once" },
    ],
  );

  rule(
    "168: the version before 019 sends to nobody it can't check, and names nobody",
    async (db) => {
      const w = await world(db);
      expect(await queueWithout(db, w.ann, w.crew, [w.p.ivy])).toEqual(["queued"]);
      expect(await queueWithout(db, w.fay, w.crew, [w.p.ivy]), "once a day from a crew, with no hash").toEqual(["sent_today"]);
      const [e] = await claim(db);
      const old = () => db.service("SELECT invite_to_send($1, $2) AS mail", [e.id, e.attempts]);
      expect((await old()).rows[0].mail, "nobody else's name").toMatchObject({ to: "ivy@guard.test", memberNames: [], games: 0, personGames: 0 });
      await stop(db, "sue@guard.test");
      expect(await refusal(old()), "anyone on the list: it sends nothing").toBe("22023");
      expect(await mail(db, e), "and the new one carries on").toMatchObject({ to: "ivy@guard.test" });
      expect(await end(db, e, "sent")).toBe(true);
    },
    [{ name: "it sends without checking", mutate: breakFunction("public.invite_to_send(bigint,integer)", "IF EXISTS (SELECT 1 FROM private.stopped_addresses) THEN", "IF false THEN"), fails: "it sends nothing" }],
  );
});

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { TEST_EMAIL_KEY } from "@/__tests__/helpers/emailKey";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { CREW_REFUSAL_WORD, INVITE_SEND_WORD, INVITES_NOT_HERE_WORD, inviteNoteLinkWords, NO_ACCESS_WORD, stoppedEmailWords } from "@/lib/vocabulary";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";
import { addressHash, addressKeyPrint } from "./addressHash";
import { stopLinks } from "./stopLink";
import { runWorker } from "./worker";

/**
 * An invite email from the admin's tap to the mail service, on the local stack. The mail service is a fake: no test
 * may reach the real one. Who may ask, the limits and the stop list are the database's, tested in src/__tests__/db (rows
 * 95 to 99 and 160 to 168).
 */

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: function FakeResend() {
    return { emails: { send } };
  },
}));

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const as = (u: Pick<SharedUser, "id" | "email" | "access_token">) =>
  createCallerFactory(appRouter)({
    supabase: createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { ...options, accessToken: async () => u.access_token }),
    user: { id: u.id, email: u.email },
    membershipCache: new Map(),
  });
const bob = as(users.planner);
/** Its own each run: an address takes three invites a day, and the record of them outlives the crew. */
const HOST = `${randomUUID().slice(0, 8)}.invite.test`;
const KEY = TEST_EMAIL_KEY;

/** An admin of our own each run: a person has sixty email checks an hour. */
let me: { id: string; email: string; access_token: string };
let ann: ReturnType<typeof as>;
beforeAll(async () => {
  const [email, password] = [`ann@${HOST}`, randomUUID()];
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: "Ann" } });
  if (error) throw error;
  const signedIn = await createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options).auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  me = { id: data.user.id, email, access_token: signedIn.data.session.access_token };
  ann = as(me);
});

const crews: string[] = [];
const crewWith = async (name: string, ...emails: string[]) => {
  const { id: crewId } = await ann.crews.create({ name });
  crews.push(crewId);
  const ids: string[] = [];
  // Saved where nothing can be sent, as everyone was before saves did. They are pending, and nobody has emailed them.
  vi.stubEnv("VERCEL_ENV", "preview");
  for (const email of emails) ids.push((await ann.people.add({ crewId, name: email.split("@")[0], email })).id);
  vi.stubEnv("VERCEL_ENV", "production");
  return { crewId, ids };
};
const invited = async (crewId: string) => (await ann.people.list({ crewId, state: "pending" })).people;
const sends = async () => {
  const { data, error } = await admin.from("events").select("id, status, attempts, run_after, last_error").eq("kind", "email_send").order("id", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return data[0];
};
const answer = (name: string, statusCode: number, message = "no") => ({ data: null, error: { name, statusCode, message } });
const contact = async (personId: string) => (await admin.from("person_contacts").select("send_state, failed_at").eq("person_id", personId).single()).data;
/** The button on the stop page, and its undo. */
const stopList = async (press: "stop_invites" | "allow_invites", email: string) => {
  const { error } = await admin.rpc(press, { p_address_hash: addressHash(email), p_key_print: addressKeyPrint() });
  if (error) throw new Error(error.message);
};
/** Due now, whatever it was waiting for. */
const tryAgain = async () => {
  await admin.from("events").update({ run_after: new Date().toISOString() }).eq("id", (await sends()).id);
  await runWorker(admin);
};

beforeEach(() => {
  send.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("EMAIL_ONLY_TO", "everyone");
  vi.stubEnv("EMAIL_POSTAL_ADDRESS", "PO Box 12, Town, ST 00000");
  vi.stubEnv("EMAIL_HASH_KEY", KEY);
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("RESEND_FROM", "Put Me Down For <onboarding@resend.dev>");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await admin.from("events").delete().eq("kind", "email_send").eq("status", "queued");
});
afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
  await admin.auth.admin.deleteUser(me.id);
});

describe("an invite email", () => {
  it("goes once, with the person's own link, and then they read as invited", async () => {
    const { crewId, ids } = await crewWith("Free prize at evil.com", `dad@${HOST}`);
    expect(await ann.crewInvites.send({ crewId, personIds: ids, note: "Come play!" })).toEqual([{ personId: ids[0], result: "queued" }]);
    expect(send).toHaveBeenCalledOnce();
    const [mail, options] = send.mock.calls[0];
    expect(mail).toMatchObject({ to: `dad@${HOST}`, subject: expect.stringMatching(/ invited you to Free prize at evil\. com$/) });
    const { token } = await ann.crewInvites.forPerson({ personId: ids[0] });
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain(`/invite?token=${token}`);
      expect(part).toContain("Come play!");
      expect(part).not.toContain("evil.com");
    }
    expect(mail.attachments).toMatchObject([{ contentId: "logo" }]);
    const stop = stopLinks(addressHash(`dad@${HOST}`));
    expect(mail.text, "the way to say stop").toContain(stop.page);
    expect(mail.headers).toEqual({ "List-Unsubscribe": `<${stop.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    expect(options.idempotencyKey).toMatch(/^invite\/[0-9a-f-]{36}$/);
    expect(await invited(crewId)).toMatchObject([{ invited_at: expect.any(String), invite_count: 1, sendState: null }]);

    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toEqual([{ personId: ids[0], result: "sent_today" }]);
    expect(send).toHaveBeenCalledOnce();
  });

  it("goes again after an outage, with the same key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId, ids } = await crewWith("Outage", `mom@${HOST}`);
    send.mockResolvedValueOnce(answer("internal_server_error", 500));
    await ann.crewInvites.send({ crewId, personIds: ids });
    expect(await sends()).toMatchObject({ status: "queued", attempts: 1, last_error: "internal_server_error: no" });
    expect(await invited(crewId)).toMatchObject([{ invited_at: null, sendState: "sending" }]);

    await admin.from("events").update({ run_after: new Date().toISOString() }).eq("id", (await sends()).id);
    await runWorker(admin);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]).toEqual([send.mock.calls[0][0], { ...send.mock.calls[0][1], signal: expect.anything() }]);
    expect(await invited(crewId)).toMatchObject([{ invited_at: expect.any(String), sendState: null }]);
  });

  it("waits out the mail service's daily limit without using up a try", async () => {
    const { crewId, ids } = await crewWith("Quota", `kate@${HOST}`);
    send.mockResolvedValueOnce(answer("daily_quota_exceeded", 429));
    await ann.crewInvites.send({ crewId, personIds: ids });
    const waiting = await sends();
    expect(waiting).toMatchObject({ status: "queued", attempts: 0, last_error: "daily_quota_exceeded: no" });
    expect(new Date(waiting.run_after).getTime()).toBeGreaterThan(Date.now());
    expect(new Date(waiting.run_after).getUTCHours()).toBe(0);
    expect(await invited(crewId)).toMatchObject([{ sendState: "sending" }]);
  });

  it("reads as failed when the address is refused, and can be sent again once it is", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId, ids } = await crewWith("Refused", `bad@${HOST}`);
    send.mockResolvedValueOnce(answer("validation_error", 422, "Invalid `to` field."));
    await ann.crewInvites.send({ crewId, personIds: ids });
    expect(await sends()).toMatchObject({ status: "done" });
    expect(await invited(crewId)).toMatchObject([{ invited_at: null, sendState: "failed" }]);
    expect(await contact(ids[0])).toMatchObject({ failed_at: expect.any(String) });
    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toMatchObject([{ result: "queued" }]);
    expect(await invited(crewId)).toMatchObject([{ invited_at: expect.any(String), sendState: null }]);
  });
});

/** Who the mail service was asked to email, in order. */
const sentTo = () => send.mock.calls.map(([mail]) => mail.to);

describe("a save sends", () => {
  it("to someone added, once, and not for a member's suggestion until an admin's yes", async () => {
    const { crewId } = await crewWith("Saves");
    const [jo, sue] = [`jo@${HOST}`, `sue@${HOST}`];
    expect(await ann.people.checkEmail({ crewId, email: jo })).toEqual({ has: "none", sends: true });
    expect(send, "a check sends nothing").not.toHaveBeenCalled();
    expect(await ann.people.add({ crewId, name: "Jo", email: ` Jo@${HOST} ` })).toMatchObject({ invite: "queued" });
    expect(sentTo()).toEqual([jo]);
    expect(await invited(crewId)).toMatchObject([{ name: "Jo", invited_at: expect.any(String), invite_count: 1 }]);
    await expect(ann.people.add({ crewId, name: "Jo", email: jo }), "tapped twice").rejects.toMatchObject({ code: "CONFLICT" });

    const { id } = await ann.people.suggest({ crewId, name: "Sue", email: sue });
    expect(sentTo()).toEqual([jo]);
    expect(await ann.people.review({ personId: id, approve: true })).toEqual({ invite: "queued" });
    expect(sentTo()).toEqual([jo, sue]);
  });

  it("nothing when a suggestion is dismissed, or for someone who asked by the crew link", async () => {
    const { crewId } = await crewWith("No send");
    const { id } = await ann.people.suggest({ crewId, name: "Sam", email: `sam@${HOST}` });
    expect(await ann.people.review({ personId: id, approve: false })).toEqual({ invite: null });
    const { token } = await ann.crewInvites.crewLink({ crewId });
    const { personId } = await bob.crewInvites.ask({ token });
    expect(await ann.people.review({ personId, approve: true })).toEqual({ invite: null });
    expect(send).not.toHaveBeenCalled();
  });

  it("to a past member, whichever way they come back", async () => {
    const { crewId, ids: [dave, mike] } = await crewWith("Back", `olddave@${HOST}`, `oldmike@${HOST}`);
    for (const personId of [dave, mike]) {
      await admin.from("people").update({ state: "former", left_at: new Date().toISOString() }).eq("id", personId).throwOnError();
      await admin.from("person_contacts").delete().eq("person_id", personId).throwOnError();
    }
    expect(await ann.people.inviteBack({ personId: dave, email: `dave@${HOST}` })).toEqual({ invite: "queued" });
    const { id } = await ann.people.suggest({ crewId, name: "Michael", email: `mike@${HOST}` });
    expect(await ann.people.review({ personId: id, approve: true, asPast: mike })).toEqual({ invite: "queued" });
    expect(sentTo()).toEqual([`dave@${HOST}`, `mike@${HOST}`]);
  });

  it("to a corrected email, and not for the same one again or one that had it today", async () => {
    const { crewId, ids: [personId] } = await crewWith("Typo", `typo2@${HOST}`);
    const right = `right@${HOST}`;
    expect(await ann.people.correctEmail({ personId, email: ` TYPO2@${HOST}` }), "the same one").toEqual({ invite: null });
    expect(send).not.toHaveBeenCalled();
    expect(await ann.people.correctEmail({ personId, email: right })).toEqual({ invite: "queued" });
    expect(await ann.people.correctEmail({ personId, email: `typo2@${HOST}` })).toEqual({ invite: "queued" });
    expect(await ann.people.correctEmail({ personId, email: right }), "changed back").toEqual({ invite: "sent_today" });
    expect(sentTo()).toEqual([right, `typo2@${HOST}`]);
    expect(await invited(crewId)).toMatchObject([{ email: right, invited_at: null, sendState: null }]);
  });

  it("to everyone in a new crew, once however often it's sent", async () => {
    const people = ["mom", "lou"].map((n) => ({ name: n, email: `new-${n}@${HOST}`, role: "member" as const }));
    const made = { id: randomUUID(), name: "New", people };
    crews.push(made.id);
    await ann.crews.create(made);
    await ann.crews.create(made);
    expect(sentTo().sort()).toEqual(people.map((p) => p.email).sort());
  });

  it("to everyone in a crew made from a game, and to nobody when the game had a crew already", async () => {
    const gameId = randomUUID();
    await ann.play.start({ gameId, crewId: null, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { players: [{ id: randomUUID(), name: "Me", seat: 0, isMe: true }, { id: randomUUID(), name: "Kate", seat: 1, isMe: false }] } });
    const people = [{ name: "Kate", email: `game-kate@${HOST}`, role: "member" as const }];
    const make = { gameId, name: "From a game", color: "blue" as const, mark: "pmdf" as const, people };
    const crewId = randomUUID();
    await ann.gameCrew.make({ ...make, crewId });
    crews.push(crewId);
    await ann.gameCrew.make({ ...make, crewId });
    expect(sentTo()).toEqual([`game-kate@${HOST}`]);
    // Somebody pending in it, and another New crew from a phone that hadn't heard.
    vi.stubEnv("VERCEL_ENV", "preview");
    await ann.people.add({ crewId, name: "Al", email: `game-al@${HOST}` });
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await ann.gameCrew.make({ ...make, crewId: randomUUID(), people: [{ name: "Al", email: `game-al@${HOST}`, role: "member" }] })).toEqual({ crewId });
    expect(sentTo()).toEqual([`game-kate@${HOST}`]);
  });

  it("and is a save whatever comes of the email", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId } = await crewWith("Kept");
    vi.stubEnv("EMAIL_ONLY_TO", `only@${HOST}`);
    expect(await ann.people.checkEmail({ crewId, email: `held@${HOST}` })).toMatchObject({ sends: false });
    expect(await ann.people.add({ crewId, name: "Held", email: `held@${HOST}` })).toMatchObject({ invite: "held" });
    // The database refuses another key, so nothing can be asked.
    vi.stubEnv("EMAIL_ONLY_TO", "everyone");
    await stopList("allow_invites", `nobody@${HOST}`);
    vi.stubEnv("EMAIL_HASH_KEY", "f".repeat(64));
    expect(await ann.people.add({ crewId, name: "Key", email: `key2@${HOST}` })).toMatchObject({ id: expect.any(String), invite: null });
    expect(send).not.toHaveBeenCalled();
    expect(await invited(crewId)).toMatchObject([{ name: "Held", sendState: null }, { name: "Key", sendState: null }]);
  });
});

describe("whoever is pending already", () => {
  it("is emailed by nothing but a tap meant for them", async () => {
    const before = [`kate1@${HOST}`, `lou1@${HOST}`];
    const { crewId, ids } = await crewWith("Before", ...before);
    const waiting = { invited_at: null, invite_count: 0, sendState: null };

    // Everything an admin and the worker do around them, on Production.
    await runWorker(admin);
    expect((await ann.people.members({ crewId })).about).toMatchObject({ ready: 2, notYet: 0 });
    expect((await ann.people.toEmail({ crewId, follow: false })).map((p) => p.id)).toEqual(ids);
    await ann.people.checkEmail({ crewId, email: before[0] });
    await ann.people.rename({ personId: ids[0], name: "Kate" });
    await ann.people.setRole({ personId: ids[0], role: "admin" });
    await ann.crewInvites.forPerson({ personId: ids[0] });
    await ann.crews.update({ crewId, name: "After" });
    await ann.people.add({ crewId, name: "New", email: `new1@${HOST}` });
    await runWorker(admin);
    expect(sentTo(), "only the one just added").toEqual([`new1@${HOST}`]);
    expect((await invited(crewId)).filter((p) => ids.includes(p.id))).toMatchObject([waiting, waiting]);

    // Send invites, with one of them ticked.
    expect(await ann.crewInvites.send({ crewId, personIds: [ids[1]] })).toEqual([{ personId: ids[1], result: "queued" }]);
    expect(sentTo()).toEqual([`new1@${HOST}`, before[1]]);
  });

  it("can be followed up a day after their email, and not before", async () => {
    const { crewId, ids: [personId] } = await crewWith("Follow", `follow@${HOST}`);
    await ann.crewInvites.send({ crewId, personIds: [personId] });
    const due = async () => [(await ann.people.members({ crewId })).about, await ann.people.toEmail({ crewId, follow: true })];
    expect(await due()).toMatchObject([{ ready: 0, notYet: 0 }, []]);
    await admin.from("people").update({ invited_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() }).eq("id", personId).throwOnError();
    expect(await due()).toMatchObject([{ ready: 0, notYet: 1 }, [{ id: personId, email: `follow@${HOST}` }]]);
    await expect(bob.people.toEmail({ crewId, follow: true }), "for its admins").rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("the invite rules", () => {
  it("our own mistake goes again five times, and starts no 30 days", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId, ids } = await crewWith("Our mistake", `ours@${HOST}`);
    send.mockResolvedValue(answer("validation_error", 422, "Invalid `from` field."));
    await ann.crewInvites.send({ crewId, personIds: ids });
    for (let n = 1; n < 5; n++) {
      expect(await sends()).toMatchObject({ status: "queued", attempts: n });
      await tryAgain();
    }
    expect(await sends()).toMatchObject({ status: "dead" });
    expect(await contact(ids[0])).toEqual({ send_state: "failed", failed_at: null });
  });

  it.each([["", "is not set"], ["abc", "is not 64 hex characters"], ["f".repeat(64), "is not the key this database has seen"]])(
    "sends nothing with the key %o, and goes once it is right", async (key, why) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { crewId, ids } = await crewWith("Key", `key@${HOST}`);
      // The database has seen ours by now, whichever test runs first.
      await stopList("allow_invites", `nobody@${HOST}`);
      const { error } = await admin.rpc("queue_invites", { p_asker: me.id, p_crew_id: crewId, p_person_ids: ids });
      expect(error).toBeNull();
      vi.stubEnv("EMAIL_HASH_KEY", key);
      await runWorker(admin);
      expect(send).not.toHaveBeenCalled();
      expect(await sends()).toMatchObject({ status: "queued", attempts: 1, last_error: expect.stringContaining(why) });
      vi.stubEnv("EMAIL_HASH_KEY", KEY);
      await tryAgain();
      expect(send).toHaveBeenCalledOnce();
    },
  );

  it("asks with no key all the same, and the worker waits for one", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId, ids } = await crewWith("No key", `nokey@${HOST}`);
    vi.stubEnv("EMAIL_HASH_KEY", "");
    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toMatchObject([{ result: "queued" }]);
    expect(send).not.toHaveBeenCalled();
    expect(await sends()).toMatchObject({ status: "queued", last_error: "EMAIL_HASH_KEY is not set" });
  });

  it("names no other member, and counts nothing", async () => {
    const { crewId, ids } = await crewWith("Quiet", `quiet@${HOST}`, `Wilhelmina@${HOST}`);
    await ann.crewInvites.send({ crewId, personIds: [ids[0]] });
    expect(send).toHaveBeenCalledOnce();
    const [mail] = send.mock.calls[0];
    for (const part of [mail.subject, mail.html, mail.text]) expect(part).not.toMatch(/wilhelmina|games? played/i);
    expect(mail.text).toContain("PO Box 12, Town, ST 00000");
  });

  it("someone who said stop can't be saved, or emailed when they were", async () => {
    const email = `stopped@${HOST}`;
    const { crewId, ids } = await crewWith("Stopped", `typo@${HOST}`, `fine@${HOST}`);
    await stopList("stop_invites", email);
    try {
      const refused = { code: "CONFLICT", message: INVITE_SEND_WORD.stopped };
      // A member's suggestion always goes through (D16). Approving it is the save.
      const { id: suggested } = await ann.people.suggest({ crewId, name: "Sue", email });
      await expect(ann.people.add({ crewId, name: "Sue", email: ` Stopped@${HOST} ` })).rejects.toMatchObject(refused);
      await expect(ann.people.correctEmail({ personId: ids[0], email })).rejects.toMatchObject(refused);
      await expect(ann.people.review({ personId: suggested, approve: true })).rejects.toMatchObject(refused);
      await ann.people.review({ personId: suggested, approve: false });
      const people = [{ name: "Sue", email, role: "member" as const }, { name: "Moe", email: `moe@${HOST}`, role: "member" as const }];
      await expect(ann.crews.create({ name: "New", people })).rejects.toMatchObject({ code: "CONFLICT", message: stoppedEmailWords([email]) });
      await expect(ann.gameCrew.make({ gameId: randomUUID(), name: "New", color: "blue", mark: "pmdf", people }), "nor from a game").rejects.toMatchObject({ code: "CONFLICT", message: stoppedEmailWords([email]) });
      expect(await invited(crewId), "nothing was saved").toMatchObject([{ email: `fine@${HOST}` }, { email: `typo@${HOST}` }]);
      await expect(bob.people.add({ crewId, name: "Sue", email }), "someone who may not add learns nothing").rejects.toMatchObject({ code: "FORBIDDEN" });

      // Saved while the check couldn't be made: the save goes through, and the send finds them.
      vi.stubEnv("EMAIL_HASH_KEY", "");
      const { id } = await ann.people.add({ crewId, name: "Sue", email });
      vi.stubEnv("EMAIL_HASH_KEY", KEY);
      expect(await ann.crewInvites.send({ crewId, personIds: [id] })).toEqual([{ personId: id, result: "stopped" }]);
      expect(send).not.toHaveBeenCalled();
    } finally {
      await stopList("allow_invites", email);
    }
    expect(await ann.people.add({ crewId, name: "Sue", email })).toMatchObject({ id: expect.any(String) });
  });

  it("a check that fails never stops the save", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId } = await crewWith("Outage at save");
    await stopList("allow_invites", `nobody@${HOST}`);
    vi.stubEnv("EMAIL_HASH_KEY", "f".repeat(64));
    expect(await ann.people.add({ crewId, name: "Al", email: `al@${HOST}` })).toMatchObject({ id: expect.any(String) });
    expect(said).toHaveBeenCalledWith(expect.stringContaining("stopped emails"));
    expect(said.mock.calls.flat().join(" "), "with no address in the log").not.toContain(`al@${HOST}`);
  });
});

describe("the locks", () => {
  it("queues nothing for an address Production may not email, and sends the rest", async () => {
    const { crewId, ids } = await crewWith("Held", `zach@${HOST}`, `stranger@${HOST}`);
    vi.stubEnv("EMAIL_ONLY_TO", `zach@${HOST}`);
    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toEqual([
      { personId: ids[0], result: "queued" },
      { personId: ids[1], result: "held" },
    ]);
    expect(send.mock.calls.map(([mail]) => mail.to)).toEqual([`zach@${HOST}`]);
  });

  it("holds one that was queued before the list changed", async () => {
    const { crewId, ids } = await crewWith("Changed", `late@${HOST}`);
    const { error } = await admin.rpc("queue_invites", { p_asker: me.id, p_crew_id: crewId, p_person_ids: ids });
    expect(error).toBeNull();
    vi.stubEnv("EMAIL_ONLY_TO", `zach@${HOST}`);
    await runWorker(admin);
    expect(send).not.toHaveBeenCalled();
    expect(await invited(crewId)).toMatchObject([{ invited_at: null, sendState: null }]);
  });

  it.each([["VERCEL_ENV", "preview"], ["SUPABASE_SERVICE_ROLE_KEY", ""]])("a preview refuses to ask (%s)", async (name, value) => {
    const { crewId, ids } = await crewWith("Preview", `real@${HOST}`);
    vi.stubEnv(name, value);
    await expect(ann.crewInvites.send({ crewId, personIds: ids })).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: INVITES_NOT_HERE_WORD });
    vi.unstubAllEnvs();
    expect(await invited(crewId)).toMatchObject([{ sendState: null }]);
  });
});

describe("what an admin is told", () => {
  it("why a note is refused, and nobody but an admin asks", async () => {
    const { crewId, ids } = await crewWith("Notes", `note@${HOST}`);
    const ask = (note: string) => ann.crewInvites.send({ crewId, personIds: ids, note });
    await expect(ask("See evil.com now")).rejects.toMatchObject({ code: "CONFLICT", message: inviteNoteLinkWords("evil.com") });
    await expect(ask("a".repeat(501))).rejects.toMatchObject({ code: "CONFLICT", message: CREW_REFUSAL_WORD.invite_note_long });
    await expect(as(users.outsider).crewInvites.send({ crewId, personIds: ids })).rejects.toMatchObject({ code: "FORBIDDEN", message: NO_ACCESS_WORD });
    expect(send).not.toHaveBeenCalled();
  });
});

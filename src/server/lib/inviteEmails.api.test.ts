import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { CREW_REFUSAL_WORD, INVITES_NOT_HERE_WORD, inviteNoteLinkWords, NO_ACCESS_WORD } from "@/lib/vocabulary";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";
import { runWorker } from "./worker";

/**
 * An invite email from the admin's tap to the mail service, on the local stack. The mail service is a fake: no test
 * may reach the real one. Who may ask and the limits are the database's, tested in src/__tests__/db (rows 95 to 99).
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
const as = (u: SharedUser) =>
  createCallerFactory(appRouter)({
    supabase: createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { ...options, accessToken: async () => u.access_token }),
    user: { id: u.id, email: u.email },
    membershipCache: new Map(),
  });
const ann = as(users.owner);

const crews: string[] = [];
const crewWith = async (name: string, ...emails: string[]) => {
  const { id: crewId } = await ann.crews.create({ name });
  crews.push(crewId);
  const ids: string[] = [];
  for (const email of emails) ids.push((await ann.people.add({ crewId, name: email.split("@")[0], email })).id);
  return { crewId, ids };
};
const invited = async (crewId: string) => (await ann.people.list({ crewId, state: "pending" })).people;
const sends = async () => {
  const { data, error } = await admin.from("events").select("id, status, attempts, run_after, last_error").eq("kind", "email_send").order("id", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return data[0];
};
const answer = (name: string, statusCode: number) => ({ data: null, error: { name, statusCode, message: "no" } });

beforeEach(() => {
  send.mockReset().mockResolvedValue({ data: { id: "1" }, error: null });
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("EMAIL_ONLY_TO", "everyone");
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
});

describe("an invite email", () => {
  it("goes once, with the person's own link, and then they read as invited", async () => {
    const { crewId, ids } = await crewWith("Free prize at evil.com", "dad@invite.test");
    expect(await ann.crewInvites.send({ crewId, personIds: ids, note: "Come play!" })).toEqual([{ personId: ids[0], result: "queued" }]);
    expect(send).toHaveBeenCalledOnce();
    const [mail, options] = send.mock.calls[0];
    expect(mail).toMatchObject({ to: "dad@invite.test", subject: expect.stringMatching(/ invited you to Free prize at evil\. com$/) });
    const { token } = await ann.crewInvites.forPerson({ personId: ids[0] });
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain(`/invite?token=${token}`);
      expect(part).toContain("Come play!");
      expect(part).not.toContain("evil.com");
    }
    expect(mail.attachments).toMatchObject([{ contentId: "logo" }]);
    expect(options.idempotencyKey).toMatch(/^invite\/[0-9a-f-]{36}$/);
    expect(await invited(crewId)).toMatchObject([{ invited_at: expect.any(String), invite_count: 1, sendState: null }]);

    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toEqual([{ personId: ids[0], result: "sent_today" }]);
    expect(send).toHaveBeenCalledOnce();
  });

  it("goes again after an outage, with the same key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { crewId, ids } = await crewWith("Outage", "mom@invite.test");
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
    const { crewId, ids } = await crewWith("Quota", "kate@invite.test");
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
    const { crewId, ids } = await crewWith("Refused", "bad@invite.test");
    send.mockResolvedValueOnce(answer("validation_error", 422));
    await ann.crewInvites.send({ crewId, personIds: ids });
    expect(await sends()).toMatchObject({ status: "done" });
    expect(await invited(crewId)).toMatchObject([{ invited_at: null, sendState: "failed" }]);
    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toMatchObject([{ result: "queued" }]);
    expect(await invited(crewId)).toMatchObject([{ invited_at: expect.any(String), sendState: null }]);
  });
});

describe("the locks", () => {
  it("queues nothing for an address Production may not email, and sends the rest", async () => {
    const { crewId, ids } = await crewWith("Held", "zach@invite.test", "stranger@invite.test");
    vi.stubEnv("EMAIL_ONLY_TO", "zach@invite.test");
    expect(await ann.crewInvites.send({ crewId, personIds: ids })).toEqual([
      { personId: ids[0], result: "queued" },
      { personId: ids[1], result: "held" },
    ]);
    expect(send.mock.calls.map(([mail]) => mail.to)).toEqual(["zach@invite.test"]);
  });

  it("holds one that was queued before the list changed", async () => {
    const { crewId, ids } = await crewWith("Changed", "late@invite.test");
    const { error } = await admin.rpc("queue_invites", { p_asker: users.owner.id, p_crew_id: crewId, p_person_ids: ids });
    expect(error).toBeNull();
    vi.stubEnv("EMAIL_ONLY_TO", "zach@invite.test");
    await runWorker(admin);
    expect(send).not.toHaveBeenCalled();
    expect(await invited(crewId)).toMatchObject([{ invited_at: null, sendState: null }]);
  });

  it.each([["VERCEL_ENV", "preview"], ["SUPABASE_SERVICE_ROLE_KEY", ""]])("a preview refuses to ask (%s)", async (name, value) => {
    const { crewId, ids } = await crewWith("Preview", "real@invite.test");
    vi.stubEnv(name, value);
    await expect(ann.crewInvites.send({ crewId, personIds: ids })).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: INVITES_NOT_HERE_WORD });
    vi.unstubAllEnvs();
    expect(await invited(crewId)).toMatchObject([{ sendState: null }]);
  });
});

describe("what an admin is told", () => {
  it("why a note is refused, and nobody but an admin asks", async () => {
    const { crewId, ids } = await crewWith("Notes", "note@invite.test");
    const ask = (note: string) => ann.crewInvites.send({ crewId, personIds: ids, note });
    await expect(ask("See evil.com now")).rejects.toMatchObject({ code: "CONFLICT", message: inviteNoteLinkWords("evil.com") });
    await expect(ask("a".repeat(501))).rejects.toMatchObject({ code: "CONFLICT", message: CREW_REFUSAL_WORD.invite_note_long });
    await expect(as(users.outsider).crewInvites.send({ crewId, personIds: ids })).rejects.toMatchObject({ code: "FORBIDDEN", message: NO_ACCESS_WORD });
    expect(send).not.toHaveBeenCalled();
  });
});

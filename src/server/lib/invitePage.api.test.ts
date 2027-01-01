import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import type { AuthData } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";
import { inviteView } from "./invitePage";

/** What `/invite` tells each reader, and which of them a typed code lets in, on the local stack. */
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const [URL_, ANON] = [process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!];
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const as = (who: AuthData["owner"]) => ({
  supabase: createClient(URL_, ANON, { ...options, accessToken: async () => who.access_token }),
  user: { id: who.id, email: who.email }, membershipCache: new Map(),
});
const call = createCallerFactory(appRouter);
const [ann, bob] = [as(users.owner), as(users.planner)];
const stranger = { supabase: createClient(URL_, ANON, options), user: null };

const crews: string[] = [];
afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
});
/** Ann's crew, with an invite for "Dad" at this address. */
const invited = async (email = `dad.r@${crypto.randomUUID().slice(0, 8)}.test`) => {
  const { id: crewId } = await call(ann).crews.create({ name: "Mom, Dad & me" });
  crews.push(crewId);
  const { id: personId } = await call(ann).people.add({ crewId, name: "Dad", email });
  const { token } = await call(ann).crewInvites.forPerson({ personId });
  return { crewId, personId, token, email };
};
const inCrew = async (crewId: string) => (await call(ann).people.list({ crewId })).people.length;

describe("what the page tells", () => {
  it("someone signed out: the crew, and never who it's for", async () => {
    const { token, email } = await invited();
    const view = await inviteView(stranger, token);
    expect(view).toEqual({ shows: "signIn", by: expect.any(String), crew: { name: "Mom, Dad & me", color: "default", mark: "pmdf" } });
    expect(JSON.stringify(view)).not.toMatch(new RegExp(`"Dad"|${email.split("@")[1]}`));
  });

  it("someone at another address: who it's for, and the address hidden", async () => {
    const { token, email } = await invited();
    const view = await inviteView(bob, token);
    expect(view).toMatchObject({ shows: "other", name: "Dad", sentTo: `d\u2022\u2022\u2022r@${email.split("@")[1]}`, me: users.planner.email });
    expect(JSON.stringify(view)).not.toContain(email);
  });

  it("the invited person, someone in the crew already, and nobody it doesn't know", async () => {
    const { token, crewId } = await invited(users.planner.email);
    expect(await inviteView(bob, token)).toMatchObject({ shows: "mine", name: "Dad" });
    expect(await inviteView(ann, token)).toMatchObject({ shows: "alreadyIn", crewId, name: "Dad", myName: expect.any(String) });
    for (const nothing of [undefined, "", "abc", ["a", "b"], crypto.randomUUID()]) expect(await inviteView(stranger, nothing)).toEqual({ shows: "dead" });
  });

  it("a used one opens the crew for whoever is in it, and a corrected one is dead", async () => {
    const { token, crewId } = await invited(users.planner.email);
    await call(bob).crewInvites.accept({ token });
    expect(await inviteView(bob, token)).toEqual({ shows: "crew", crewId });
    expect(await inviteView(stranger, token)).toMatchObject({ shows: "used", signedIn: false });
    const other = await invited();
    await call(ann).people.correctEmail({ personId: other.personId, email: `new@${crypto.randomUUID().slice(0, 8)}.test` });
    expect(await inviteView(stranger, other.token)).toEqual({ shows: "dead" });
    expect(await inviteView(bob, other.token)).toEqual({ shows: "dead" });
  });

  it("a read that fails is an error, and never a dead invite", async () => {
    const { token } = await invited();
    const broken = { supabase: createClient("http://127.0.0.1:1", ANON, options), user: null };
    await expect(inviteView(broken, token)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: expect.stringContaining("invite") });
  });
});

describe("the crew's link", () => {
  const linked = async (maxUses?: number) => {
    const { id: crewId } = await call(ann).crews.create({ name: "Mom, Dad & me" });
    crews.push(crewId);
    const { token } = await call(ann).crewInvites.crewLink({ crewId });
    if (maxUses) await admin.from("invites").update({ max_uses: maxUses }).eq("token", token).throwOnError();
    return { crewId, token };
  };
  const crew = { name: "Mom, Dad & me", color: "default", mark: "pmdf" };

  it("asks, waits for an admin, and then opens the crew", async () => {
    const { token, crewId } = await linked();
    expect(await inviteView(stranger, token)).toEqual({ shows: "askSignIn", crew });
    expect(await inviteView(ann, token)).toEqual({ shows: "crew", crewId });
    expect(await inviteView(bob, token)).toEqual({ shows: "ask", crew });
    const { personId } = await call(bob).crewInvites.ask({ token });
    expect(await inviteView(bob, token), "and lets nobody in by itself").toEqual({ shows: "asked", crew });
    await expect(call(bob).crews.get({ crewId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await call(ann).people.review({ personId, approve: true });
    expect(await inviteView(bob, token)).toEqual({ shows: "crew", crewId });
  });

  it("used up: whoever asked is still waiting, and it's dead for the rest, as an ended one is", async () => {
    const { token, crewId } = await linked(1);
    await call(bob).crewInvites.ask({ token });
    expect(await inviteView(bob, token)).toEqual({ shows: "asked", crew });
    expect(await inviteView(stranger, token)).toEqual({ shows: "dead" });
    await call(ann).crewInvites.crewLink({ crewId, replaces: token });
    expect(await inviteView(bob, token)).toEqual({ shows: "dead" });
  });
});

describe("the cards on Crews", () => {
  const waiting = async (who: typeof ann, crewId: string) => (await call(who).crewInvites.waiting()).filter((w) => w.crewId === crewId);

  it("are for the invited address, and Join opens the crew", async () => {
    const { crewId, personId } = await invited(users.planner.email);
    expect(await waiting(bob, crewId)).toEqual([{ personId, crewId, name: "Mom, Dad & me", color: "default", mark: "pmdf", by: expect.any(String) }]);
    expect(await waiting(ann, crewId)).toEqual([]);
    for (const tap of ["joinWaiting", "dismiss"] as const) await expect(call(ann).crewInvites[tap]({ personId }), tap).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await inCrew(crewId)).toBe(1);
    expect(await call(bob).crewInvites.joinWaiting({ personId })).toEqual({ crewId });
    expect(await waiting(bob, crewId)).toEqual([]);
    expect(await call(bob).crewPage.numbers({ crewId })).toEqual({ played: 0, on: 0, week: 0 });
    const stays = await invited();
    await expect(call(bob).crewPage.numbers({ crewId: stays.crewId })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("aren't there for someone only listed, and Dismiss ends one and its link", async () => {
    const { id: crewId } = await call(ann).crews.create({ name: "Listed" });
    crews.push(crewId);
    const { id: personId } = await call(ann).people.add({ crewId, name: "Dad", email: users.planner.email });
    expect(await waiting(bob, crewId)).toEqual([]);
    const { token } = await call(ann).crewInvites.forPerson({ personId });
    expect(await waiting(bob, crewId)).toHaveLength(1);
    await call(bob).crewInvites.dismiss({ personId });
    expect(await waiting(bob, crewId)).toEqual([]);
    expect(await inviteView(bob, token)).toEqual({ shows: "dead" });
    await expect(call(bob).crewInvites.joinWaiting({ personId })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("a typed code", () => {
  it("joins at the invited address, once", async () => {
    const { token, crewId } = await invited(users.planner.email);
    expect(await call(bob).crewInvites.acceptIfMine({ token })).toEqual({ crewId });
    expect(await inCrew(crewId)).toBe(2);
    expect(await call(bob).crewInvites.acceptIfMine({ token })).toBeNull();
  });

  it("joins nobody at another address", async () => {
    const { token, crewId } = await invited();
    expect(await call(bob).crewInvites.acceptIfMine({ token })).toBeNull();
    expect(await inCrew(crewId)).toBe(1);
  });
});

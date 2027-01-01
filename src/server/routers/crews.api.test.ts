import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { CREW_REFUSAL_WORD, GAME_REFUSAL_WORD, lastOrganizerWords, NO_ACCESS_WORD, NOT_ON_IT_WORD } from "@/lib/vocabulary";
import { appAdminProcedure, accessTo, isAppAdmin } from "../access";
import { appRouter } from "../router";
import { createCallerFactory, router } from "../trpc";

/**
 * Crews, people, invites and organizers through the app's own procedures, on the local stack. The rules have
 * their own tests (src/__tests__/db); here is that each call reaches them, and what a person is told.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const client = (u?: SharedUser) =>
  createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { ...options, ...(u && { accessToken: async () => u.access_token }) });
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const context = (u?: SharedUser) => ({ supabase: client(u), user: u ? { id: u.id, email: u.email } : null, membershipCache: new Map() });
const as = (u?: SharedUser) => createCallerFactory(appRouter)(context(u));

const ann = as(users.owner);
const bob = as(users.planner);
const cat = as(users.member);
const eve = as(users.outsider);

const crews: string[] = [];
const newCrew = async (name: string) => {
  const { id } = await ann.crews.create({ name });
  crews.push(id);
  return id;
};
/** Someone signed in joins the way a person does: added, invited, Join. */
const join = async (crewId: string, u: SharedUser, name: string) => {
  const { id } = await ann.people.add({ crewId, name, email: u.email });
  const { token } = await ann.crewInvites.forPerson({ personId: id });
  await as(u).crewInvites.accept({ token });
  return id;
};
const says = (code: string, message: string) => ({ code, message });
const FORBIDDEN = says("FORBIDDEN", NO_ACCESS_WORD);
const conflict = (hint: keyof typeof CREW_REFUSAL_WORD) => says("CONFLICT", CREW_REFUSAL_WORD[hint]);

let crewId: string;
let bobP: string;
let catP: string;
beforeAll(async () => {
  crewId = await newCrew("Router test crew");
  bobP = await join(crewId, users.planner, "Bob");
  catP = await join(crewId, users.member, "Cat");
});
afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
});

describe("crews", () => {
  it("makes one, with its maker as admin, and lists mine", async () => {
    const mine = (await ann.crews.mine()).find((c) => c.id === crewId);
    expect(mine).toMatchObject({ name: "Router test crew", myRole: "admin" });
    const plain = await newCrew("Plain");
    expect((await ann.crews.mine()).find((c) => c.id === plain)).toMatchObject({ color: "default", mark: "pmdf" });
    expect((await bob.crews.mine()).find((c) => c.id === crewId)).toMatchObject({ myRole: "member", myPersonId: bobP });
    expect((await eve.crews.mine()).some((c) => c.id === crewId)).toBe(false);
  });
  it("makes one with its people, once however often it's sent, and never into someone else's", async () => {
    const id = crypto.randomUUID();
    crews.push(id);
    const sent = { id, name: "Thursday cards", people: [{ name: "Mom", email: `mom-${id}@example.com`, role: "admin" as const }, { name: "Sam", email: `sam-${id}@example.com`, role: "member" as const }] };
    expect(await ann.crews.create(sent)).toEqual({ id });
    expect(await ann.crews.create(sent)).toEqual({ id });
    const { data } = await admin.from("people").select("name, role, state").eq("crew_id", id).neq("name", "Mom").neq("name", "Sam");
    expect(data).toMatchObject([{ role: "admin", state: "member" }]);
    const { data: added } = await admin.from("people").select("name, role, state").eq("crew_id", id).eq("state", "pending").order("name");
    expect(added).toEqual([{ name: "Mom", role: "admin", state: "pending" }, { name: "Sam", role: "member", state: "pending" }]);
    await expect(eve.crews.create({ id, name: "Mine now" })).rejects.toMatchObject(FORBIDDEN);
  });
  it("opens for its members, and only its admins change it", async () => {
    await ann.crews.update({ crewId, color: "green", mark: "golf" });
    expect(await bob.crews.get({ crewId })).toMatchObject({ color: "green", mark: "golf", access: "see" });
    expect((await ann.crews.get({ crewId })).access).toBe("manage");
    await expect(eve.crews.get({ crewId })).rejects.toMatchObject(FORBIDDEN);
    await expect(bob.crews.update({ crewId, name: "Mine now" })).rejects.toMatchObject(FORBIDDEN);
    expect(await ann.crews.update({ crewId, color: "blue" }), "all three, as they are now").toEqual({ name: "Router test crew", color: "blue", mark: "golf" });
  });
});

describe("ending a crew", () => {
  const ended = async (name: string) => {
    const id = await newCrew(name);
    await join(id, users.planner, "Bob");
    return id;
  };
  const state = async (id: string) => (await admin.from("crews").select("archived_at, deleted_at").eq("id", id).maybeSingle()).data;

  it("is an admin's, every way of it", async () => {
    const id = await ended("Not Bob's to end");
    for (const change of ["archive", "bringBack", "delete", "restore", "deleteNow"] as const) {
      await expect(bob.crews[change]({ crewId: id }), `${change}, a member`).rejects.toMatchObject(FORBIDDEN);
      await expect(eve.crews[change]({ crewId: id }), `${change}, a stranger`).rejects.toMatchObject(FORBIDDEN);
    }
    expect(await state(id)).toEqual({ archived_at: null, deleted_at: null });
  });
  it("archived: everyone still opens it, nobody changes it, and it comes back", async () => {
    const id = await ended("Put away");
    await ann.crews.archive({ crewId: id });
    expect((await bob.crews.get({ crewId: id })).archived_at).not.toBeNull();
    await expect(ann.crews.update({ crewId: id, name: "Renamed" })).rejects.toMatchObject(conflict("crew_ended"));
    await expect(ann.people.add({ crewId: id, name: "New", email: "new@example.com" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await ann.crews.bringBack({ crewId: id });
    await ann.crews.update({ crewId: id, name: "Renamed" });
    expect(await bob.crews.get({ crewId: id })).toMatchObject({ name: "Renamed", archived_at: null });
  });
  it("deleted: nobody but an admin finds it, and restored it's archived again if it was", async () => {
    const id = await ended("Deleted and back");
    await ann.crews.archive({ crewId: id });
    await ann.crews.delete({ crewId: id });
    await expect(bob.crews.get({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
    await ann.crews.restore({ crewId: id });
    expect(await bob.crews.get({ crewId: id })).toMatchObject({ archived_at: expect.any(String), deleted_at: null });
  });
  it("Delete everything now is only for a deleted one, and nobody restores it after", async () => {
    const id = await ended("Gone for good");
    await expect(ann.crews.deleteNow({ crewId: id })).rejects.toMatchObject(conflict("crew_not_deleted"));
    await ann.crews.delete({ crewId: id });
    await ann.crews.deleteNow({ crewId: id });
    await expect(ann.crews.restore({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
    await expect(ann.crews.get({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("people", () => {
  it("pages by name, whatever is in the names", async () => {
    const id = await newCrew("Paging");
    const names = ['Al "Ace", Jr.', "Bo (the elder)", "Bo (the elder)", "Cy\\Di", "Di"];
    for (const [i, name] of names.entries()) await ann.people.add({ crewId: id, name, email: `p${i}@router.test` });
    const seen: string[] = [];
    let cursor: { name: string; id: string } | null = null;
    let pages = 0;
    do {
      const page: Awaited<ReturnType<typeof ann.people.list>> = await ann.people.list({ crewId: id, state: "pending", limit: 2, cursor });
      seen.push(...page.people.map((p) => p.email!));
      cursor = page.nextCursor;
      pages++;
    } while (cursor && pages < 9);
    expect(pages).toBe(3);
    expect(seen.length).toBe(5);
    expect(new Set(seen).size).toBe(5);
  });

  it("counts them all with the first page, and finds a name by any part of it", async () => {
    const id = await newCrew("Searching");
    const names = ["Bill Ames", "bill Yates", "100% Bill", "1000 Bill", "Jo_Ann", "JoxAnn", "Di\\Ann", "A*b, (c)", "Axxb, (c)", "Moe"];
    for (const [i, name] of names.entries()) await ann.people.add({ crewId: id, name, email: `s${i}@router.test` });
    const find = async (search: string, limit = 50) => {
      const { people, total } = await ann.people.list({ crewId: id, state: "pending", search, limit });
      return { names: people.map((p) => p.name).sort(), total };
    };
    expect((await find("")).total).toBe(10);
    expect(await find(" BILL ")).toEqual({ names: ["100% Bill", "1000 Bill", "Bill Ames", "bill Yates"], total: 4 });
    expect(await find("0% b")).toEqual({ names: ["100% Bill"], total: 1 });
    expect(await find("o_a")).toEqual({ names: ["Jo_Ann"], total: 1 });
    expect(await find("i\\a")).toEqual({ names: ["Di\\Ann"], total: 1 });
    expect(await find("a*b, (")).toEqual({ names: ["A*b, (c)"], total: 1 });
    expect(await find("nobody")).toEqual({ names: [], total: 0 });

    const first = await ann.people.list({ crewId: id, state: "pending", search: "bill", limit: 3 });
    expect([first.people.length, first.total]).toEqual([3, 4]);
    const rest = await ann.people.list({ crewId: id, state: "pending", search: "bill", limit: 3, cursor: first.nextCursor });
    expect([rest.people.length, rest.total, rest.nextCursor]).toEqual([1, null, null]);
  });

  it("two people with one name are both marked, and the admin who adds the second is told (#1559)", async () => {
    const id = await newCrew("Two Bills");
    expect((await ann.people.add({ crewId: id, name: "Bill", email: "b1@router.test" })).sameName).toBe(false);
    const second = await ann.people.add({ crewId: id, name: "bill ", email: "b2@router.test" });
    expect(second.sameName).toBe(true);
    await ann.people.add({ crewId: id, name: "Billy", email: "b3@router.test" });
    const marked = async () => {
      const { people } = await ann.people.list({ crewId: id, state: "pending" });
      return people.filter((p) => p.sameName).map((p) => p.email).sort();
    };
    expect(await marked()).toEqual(["b1@router.test", "b2@router.test"]);
    await ann.people.remove({ personId: second.id });
    expect(await marked()).toEqual([]);
  });

  it("an add whose name check fails is still an add", async () => {
    const id = await newCrew("Check fails");
    const ctx = context(users.owner);
    const rpc = ctx.supabase.rpc.bind(ctx.supabase);
    vi.spyOn(ctx.supabase, "rpc").mockImplementation(((fn: string, args: object) =>
      fn === "shared_names" ? Promise.resolve({ data: null, error: { message: "down" } }) : rpc(fn, args)) as never);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const added = await createCallerFactory(appRouter)(ctx).people.add({ crewId: id, name: "Al", email: "al@router.test" });
    quiet.mockRestore();
    expect(added.sameName).toBeNull();
    expect((await ann.people.list({ crewId: id, state: "pending" })).people.map((p) => p.id)).toEqual([added.id]);
  });

  it("shows an invited person's email to admins only, and the crew to its members only", async () => {
    const { id } = await ann.people.add({ crewId, name: "Ivy", email: " Ivy@Router.test " });
    const ivy = async (who: typeof ann) => (await who.people.list({ crewId, state: "pending" })).people.find((p) => p.id === id);
    expect(await ivy(ann)).toMatchObject({ name: "Ivy", email: "ivy@router.test", role: "member", invited_at: null, account: null });
    expect(await ivy(bob)).toMatchObject({ name: "Ivy", email: null });
    expect((await bob.people.list({ crewId })).people.find((p) => p.id === bobP)?.account?.id).toBe(users.planner.id);
    await expect(eve.people.list({ crewId })).rejects.toMatchObject(FORBIDDEN);
    await ann.people.remove({ personId: id });
    expect(await ivy(ann)).toBeUndefined();
  });

  it("is added to by admins and suggested to by members, and says why not", async () => {
    await expect(bob.people.add({ crewId, name: "Moe", email: "moe@router.test" })).rejects.toMatchObject(FORBIDDEN);
    await expect(ann.people.add({ crewId, name: "Moe", email: "nope" })).rejects.toMatchObject(conflict("email_invalid"));
    await expect(ann.people.add({ crewId, name: "Cat again", email: users.member.email })).rejects.toMatchObject(conflict("email_in_crew"));
    const moe = await bob.people.suggest({ crewId, name: "Moe", email: "moe@router.test" });
    await expect(bob.people.review({ personId: moe.id, approve: true })).rejects.toMatchObject(FORBIDDEN);
    await ann.people.review({ personId: moe.id, approve: true });
    expect((await ann.people.list({ crewId, state: "pending" })).people.map((p) => p.id)).toContain(moe.id);
    const no = await bob.people.suggest({ crewId, name: "No", email: "no@router.test" });
    await ann.people.review({ personId: no.id, approve: false });
    expect((await ann.people.list({ crewId, state: "suggested" })).people).toEqual([]);
  });

  it("renames and changes roles by the right people", async () => {
    await bob.people.rename({ personId: bobP, name: "Bobby" });
    await expect(bob.people.rename({ personId: catP, name: "Kitty" })).rejects.toMatchObject(FORBIDDEN);
    await expect(bob.people.setRole({ personId: bobP, role: "admin" })).rejects.toMatchObject(FORBIDDEN);
    await expect(bob.people.remove({ personId: catP })).rejects.toMatchObject(FORBIDDEN);
    const annP = (await ann.crews.mine()).find((c) => c.id === crewId)!.myPersonId;
    await expect(ann.people.setRole({ personId: annP, role: "member" })).rejects.toMatchObject(conflict("last_admin"));
    await expect(ann.people.leave({ crewId })).rejects.toMatchObject(conflict("last_admin"));
    await expect(eve.people.leave({ crewId })).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("the email check", () => {
  const ask = (who: typeof ann, email: string) => who.people.checkEmail({ crewId, email });
  it("says yes or no to an admin, and nothing to a member", async () => {
    expect(await ask(ann, users.outsider.email)).toEqual({ has: "account", sends: false });
    expect(await ask(ann, "nobody@router.test")).toEqual({ has: "none", sends: false });
    await expect(ask(bob, users.outsider.email)).rejects.toMatchObject(FORBIDDEN);
  });
  it("without the service key, doesn't know", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    try {
      expect(await ask(ann, users.outsider.email)).toEqual({ has: "unknown", sends: false });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("invites", () => {
  it("one person's: linked, corrected, joined", async () => {
    const id = await newCrew("Invites");
    const { id: personId } = await ann.people.add({ crewId: id, name: "Eve", email: "typo@router.test" });
    const { token } = await ann.crewInvites.forPerson({ personId });
    // Copying a link is not inviting them: only an email that was sent is.
    expect((await ann.people.list({ crewId: id, state: "pending" })).people[0].invited_at).toBeNull();

    await ann.people.correctEmail({ personId, email: users.outsider.email });
    await expect(eve.crewInvites.accept({ token })).rejects.toMatchObject(conflict("invite_not_valid"));

    const next = await ann.crewInvites.forPerson({ personId });
    await ann.people.setRole({ personId, role: "admin" });
    expect(await eve.crewInvites.accept(next)).toEqual({ crewId: id });
    expect((await eve.crews.get({ crewId: id })).access).toBe("manage");
    await expect(eve.crewInvites.accept(next)).rejects.toMatchObject(conflict("invite_used"));
    await expect(ann.crewInvites.forPerson({ personId })).rejects.toMatchObject(conflict("person_not_invited"));
    await expect(as().crewInvites.accept(next)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("the crew's link: one at a time, reset once however often it's sent, and it asks an admin", async () => {
    const crewId = await newCrew("Link");
    const first = await ann.crewInvites.crewLink({ crewId });
    expect(await ann.crewInvites.crewLink({ crewId }), "copied again").toEqual(first);
    const second = await ann.crewInvites.crewLink({ crewId, replaces: first.token });
    expect(second).not.toEqual(first);
    expect(await ann.crewInvites.crewLink({ crewId, replaces: first.token }), "the same reset, sent again").toEqual(second);
    await expect(eve.crewInvites.ask({ token: first.token })).rejects.toMatchObject(conflict("invite_not_valid"));
    const { personId } = await eve.crewInvites.ask({ token: second.token });
    await expect(eve.crews.get({ crewId })).rejects.toMatchObject(FORBIDDEN);
    await ann.people.review({ personId, approve: true });
    expect((await eve.crews.get({ crewId })).access).toBe("see");
    await expect(eve.crewInvites.crewLink({ crewId }), "a member").rejects.toMatchObject(FORBIDDEN);
  });
});

describe("past members", () => {
  /** Someone who was in the crew, as leaving it with results makes them. */
  const was = async (crewId: string, name: string) =>
    (await admin.from("people").insert({ crew_id: crewId, name, state: "former", left_at: new Date().toISOString() }).select("id").single().throwOnError()).data.id as string;
  const emailed = (personId: string) => admin.from("person_contacts").select("email, send_state").eq("person_id", personId);

  it("are for its admins, a page at a time or by exact name, and counted on Members", async () => {
    const id = await newCrew("Past");
    await join(id, users.planner, "Bob");
    const [dad] = [await was(id, "Dad"), await was(id, "Mike"), await was(id, "Daddy")];
    const first = await ann.people.past({ crewId: id, limit: 2 });
    expect(first.people.map((p) => p.name)).toEqual(["Dad", "Daddy"]);
    expect((await ann.people.past({ crewId: id, limit: 2, cursor: first.nextCursor })).people.map((p) => p.name)).toEqual(["Mike"]);
    expect((await ann.people.past({ crewId: id, called: " dad " })).people).toEqual([{ id: dad, name: "Dad", games: 0, lastPlayed: null }]);
    await expect(bob.people.past({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
    expect((await ann.people.members({ crewId: id })).about?.past).toBe(3);
    expect((await bob.people.members({ crewId: id })).about?.past, "a member isn't told").toBe(0);
  });

  it("one is invited back as the same person, with nothing sent", async () => {
    const id = await newCrew("Back");
    await join(id, users.planner, "Bob");
    const dad = await was(id, "Dad");
    await expect(bob.people.inviteBack({ personId: dad, email: "dad@router.test" })).rejects.toMatchObject(FORBIDDEN);
    await expect(ann.people.inviteBack({ personId: dad, email: users.planner.email })).rejects.toMatchObject(conflict("email_in_crew"));
    await ann.people.inviteBack({ personId: dad, email: "dad@router.test" });
    expect((await ann.people.members({ crewId: id })).people.at(-1)).toMatchObject({ id: dad, state: "pending", email: "dad@router.test", role: "member" });
    expect((await emailed(dad)).data).toEqual([{ email: "dad@router.test", send_state: null }]);
    await expect(ann.people.inviteBack({ personId: dad, email: "dad2@router.test" })).rejects.toMatchObject(conflict("person_not_past"));
  });

  it("a yes to someone who waits can say they're one", async () => {
    const id = await newCrew("Was in it");
    await join(id, users.planner, "Bob");
    const [dad, mike] = [await was(id, "Dad"), await was(id, "Mike")];
    const { token } = await ann.crewInvites.crewLink({ crewId: id });
    const { personId } = await eve.crewInvites.ask({ token });
    await ann.people.review({ personId, approve: true, asPast: mike });
    expect((await eve.crews.mine()).find((c) => c.id === id)?.myPersonId, "her login is on Mike").toBe(mike);
    const { id: suggested } = await bob.people.suggest({ crewId: id, name: "Pop", email: "pop@router.test" });
    await ann.people.review({ personId: suggested, approve: true, asPast: dad });
    expect((await emailed(dad)).data, "the email is on Dad, who is invited").toEqual([{ email: "pop@router.test", send_state: null }]);
  });
});

describe("organizers", () => {
  it("of a trip and its cup: added from its people, and never none", async () => {
    const sb = client(users.planner);
    const trip = (await sb.rpc("create_trip", { p_crew_id: crewId, p_name: "Bandon" })).data as string;
    const cup = (await sb.rpc("create_competition", { p_crew_id: crewId, p_name: "Bandon Cup", p_kind: "cup", p_stage_kind: "head_to_head", p_trip_id: trip })).data as string;
    const on = { kind: "trip", id: trip } as const;
    const inCup = { kind: "competition", id: cup } as const;
    await expect(bob.organizers.add({ ...on, personId: catP })).rejects.toMatchObject(says("CONFLICT", NOT_ON_IT_WORD));
    await expect(bob.organizers.add({ ...inCup, personId: catP })).rejects.toMatchObject(says("CONFLICT", NOT_ON_IT_WORD));
    await expect(cat.organizers.list(on)).rejects.toMatchObject(FORBIDDEN);
    expect((await sb.from("trip_people").insert({ trip_id: trip, crew_id: crewId, person_id: catP, invited_at: new Date().toISOString() })).error).toBeNull();
    await expect(bob.organizers.remove({ ...on, personId: bobP })).rejects.toMatchObject(says("CONFLICT", lastOrganizerWords("Bandon")));
    await expect(cat.organizers.add({ ...on, personId: catP })).rejects.toMatchObject(FORBIDDEN);
    for (const t of [on, on, inCup]) await bob.organizers.add({ ...t, personId: catP });
    expect((await cat.organizers.list(on)).map((p) => p.id).sort()).toEqual([bobP, catP].sort());
    await bob.organizers.remove({ ...on, personId: bobP });
    expect((await bob.organizers.list(on)).map((p) => p.id)).toEqual([catP]);
    await expect(bob.organizers.remove({ ...on, personId: catP })).rejects.toMatchObject(FORBIDDEN);
    await bob.organizers.remove({ ...inCup, personId: bobP });
    expect((await cat.organizers.list(inCup)).map((p) => p.id)).toEqual([catP]);
  });

  it("of a game", async () => {
    const sb = client(users.planner);
    const game = { kind: "game", id: crypto.randomUUID() } as const;
    expect((await sb.from("games").insert({ id: game.id, crew_id: crewId, game_type_id: "gtt_stroke_play", name: "G" })).error).toBeNull();
    await bob.organizers.add({ ...game, personId: catP });
    expect((await cat.organizers.list(game)).map((p) => p.id).sort()).toEqual([bobP, catP].sort());
    await expect(eve.organizers.list(game)).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("access", () => {
  it("is asked once in a request, and a failed answer is not a no", async () => {
    const supabase = client(users.owner);
    const rpc = vi.spyOn(supabase, "rpc");
    const ctx = { supabase, accessCache: new Map() };
    expect(await Promise.all([accessTo(ctx, "crew", crewId), accessTo(ctx, "crew", crewId)])).toEqual(["manage", "manage"]);
    expect(rpc).toHaveBeenCalledTimes(1);
    const broken = { supabase: { rpc: async () => ({ data: null, error: { message: "timed out" } }) } as never };
    await expect(accessTo(broken, "crew", crewId)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });

  it("the app's admin is a row nobody can write", async () => {
    const page = createCallerFactory(router({ open: appAdminProcedure.query(() => "in") }));
    const { user, ...rest } = context(users.outsider);
    const ctx = { ...rest, user: user! };
    expect(await isAppAdmin(ctx)).toBe(false);
    await expect(page(ctx).open()).rejects.toMatchObject(FORBIDDEN);
    expect((await ctx.supabase.from("app_admins").insert({ account_id: users.outsider.id })).error?.code).toBe("42501");
    try {
      expect((await admin.from("app_admins").insert({ account_id: users.outsider.id })).error).toBeNull();
      expect(await page(ctx).open()).toBe("in");
      await expect(page(context(users.member)).open()).rejects.toMatchObject(FORBIDDEN);
    } finally {
      await admin.from("app_admins").delete().eq("account_id", users.outsider.id);
    }
  });
});

describe("words", () => {
  it("every reason the database gives has them, or is waiting for the screen that shows it", async () => {
    // Trips, competitions, names and games: their procedures come with the phase that uses them.
    const LATER = /^(recredit_|name_|stage_|typed_name_)|^(competition_started|game_started|trip_started|key_changed|kind_not_offered)$/;
    // Said another way: with the trip's name; as "unknown"; with the link; to the phone, not the person; the game as it is now.
    const ELSEWHERE = ["last_organizer", "lookup_limit", "invite_note_link", "clock_ahead", "correction_over"];
    const { readMigrations } = await import("@/__tests__/db/guardTemplate");
    const raised = new Set(readMigrations().flatMap((m) => [...m.sql.matchAll(/HINT = '([a-z_]+)'/g)].map((x) => x[1])));
    expect([...raised].filter((h) => !LATER.test(h) && !ELSEWHERE.includes(h)).sort()).toEqual(Object.keys({ ...CREW_REFUSAL_WORD, ...GAME_REFUSAL_WORD }).sort());
  });
});

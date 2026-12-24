import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { CREW_REFUSAL_WORD, lastOrganizerWords, NO_ACCESS_WORD, NOT_ON_IT_WORD } from "@/lib/vocabulary";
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
  it("opens for its members, and only its admins change it", async () => {
    await ann.crews.update({ crewId, color: "green", mark: "golf" });
    expect(await bob.crews.get({ crewId })).toMatchObject({ color: "green", mark: "golf", access: "see" });
    expect((await ann.crews.get({ crewId })).access).toBe("manage");
    await expect(eve.crews.get({ crewId })).rejects.toMatchObject(FORBIDDEN);
    await expect(bob.crews.update({ crewId, name: "Mine now" })).rejects.toMatchObject(FORBIDDEN);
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
    expect(await ask(ann, users.outsider.email)).toBe("account");
    expect(await ask(ann, "nobody@router.test")).toBe("none");
    await expect(ask(bob, users.outsider.email)).rejects.toMatchObject(FORBIDDEN);
  });
  it("without the service key, doesn't know", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    try {
      expect(await ask(ann, users.outsider.email)).toBe("unknown");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("invites", () => {
  it("one person's: sent, corrected, joined", async () => {
    const id = await newCrew("Invites");
    const { id: personId } = await ann.people.add({ crewId: id, name: "Eve", email: "typo@router.test" });
    const find = async () => (await ann.people.list({ crewId: id, state: "pending" })).people[0];
    const { token } = await ann.crewInvites.forPerson({ personId });
    expect(await ann.crewInvites.markSent({ personId, token })).toEqual({ recorded: true });
    expect((await find()).invited_at).not.toBeNull();
    expect(await as().crewInvites.preview({ token })).toMatchObject({ status: "ok", kind: "person", crew_name: "Invites", person_name: "Eve" });

    await ann.people.correctEmail({ personId, email: users.outsider.email });
    expect((await find()).invited_at).toBeNull();
    expect(await ann.crewInvites.markSent({ personId, token })).toEqual({ recorded: false });
    await expect(eve.crewInvites.accept({ token })).rejects.toMatchObject(conflict("invite_not_valid"));

    const next = await ann.crewInvites.forPerson({ personId });
    await ann.people.setRole({ personId, role: "admin" });
    expect(await eve.crewInvites.accept(next)).toEqual({ crewId: id });
    expect((await eve.crews.get({ crewId: id })).access).toBe("manage");
    await expect(eve.crewInvites.accept(next)).rejects.toMatchObject(conflict("invite_used"));
    await expect(ann.crewInvites.forPerson({ personId })).rejects.toMatchObject(conflict("person_not_invited"));
    expect(await as().crewInvites.preview({ token: crypto.randomUUID() })).toBeNull();
    await expect(as().crewInvites.accept(next)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("the crew's link: one at a time, asks an admin", async () => {
    const id = await newCrew("Link");
    expect(await ann.crewInvites.crewLink({ crewId: id })).toBeNull();
    const first = await ann.crewInvites.newCrewLink({ crewId: id });
    const second = await ann.crewInvites.newCrewLink({ crewId: id, expiresInDays: 7, maxUses: 1 });
    expect((await ann.crewInvites.crewLink({ crewId: id }))?.token).toBe(second.token);
    await expect(eve.crewInvites.ask({ token: first.token })).rejects.toMatchObject(conflict("invite_not_valid"));
    const { personId } = await eve.crewInvites.ask({ token: second.token });
    await expect(eve.crews.get({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
    expect(await ann.crewInvites.crewLink({ crewId: id }), "used up").toBeNull();
    await ann.people.review({ personId, approve: true });
    expect((await eve.crews.get({ crewId: id })).access).toBe("see");
    await expect(eve.crewInvites.newCrewLink({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
    await expect(eve.crewInvites.crewLink({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
    const third = await ann.crewInvites.newCrewLink({ crewId: id });
    await ann.crewInvites.endCrewLink({ crewId: id });
    await expect(cat.crewInvites.ask({ token: third.token })).rejects.toMatchObject(conflict("invite_not_valid"));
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
    const LATER = /^(recredit_|name_|stage_|typed_name_)|^(game_finished|game_has_scores|game_not_ready|glorious_played|scores_changed|setup_changed|competition_started|game_started|trip_started|key_changed|kind_not_offered|person_not_in_pool)$/;
    // Said another way: with the trip's name; as "unknown".
    const ELSEWHERE = ["last_organizer", "lookup_limit"];
    const { readMigrations } = await import("@/__tests__/db/guardTemplate");
    const raised = new Set(readMigrations().flatMap((m) => [...m.sql.matchAll(/HINT = '([a-z_]+)'/g)].map((x) => x[1])));
    expect([...raised].filter((h) => !LATER.test(h) && !ELSEWHERE.includes(h)).sort()).toEqual(Object.keys(CREW_REFUSAL_WORD).sort());
  });
});

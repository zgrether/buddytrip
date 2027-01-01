import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";

/** The Crews tab and a crew's page through the app's own procedures, on the local stack (P3-02). */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const auth = { persistSession: false, autoRefreshToken: false };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth });
const as = (u: Pick<SharedUser, "id" | "email" | "access_token">) =>
  createCallerFactory(appRouter)({
    supabase: createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth, accessToken: async () => u.access_token }),
    user: { id: u.id, email: u.email },
    membershipCache: new Map(),
  });
const [ann, bob, eve] = [as(users.owner), as(users.planner), as(users.outsider)];
const FORBIDDEN = { code: "FORBIDDEN", message: NO_ACCESS_WORD };

async function must<T>(result: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await result;
  if (error) throw new Error(error.message);
  return data;
}
const add = async (table: string, rows: Record<string, unknown>[]) => {
  const withIds = rows.map((r): Record<string, unknown> & { id: string } => ({ id: randomUUID(), ...r }));
  await must(admin.from(table).insert(withIds, { defaultToNull: false }));
  return withIds.map((r) => r.id);
};

const crews: string[] = [];
const logins: string[] = [];
/** Someone no other file uses, for a number that counts all of a person's crews (#1878). */
async function someoneNew() {
  const [email, password] = [`crew-page-${randomUUID().slice(0, 8)}@example.com`, randomUUID()];
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  const { id } = made.data.user;
  logins.push(id);
  const signedIn = await createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth }).auth.signInWithPassword({ email, password });
  if (signedIn.error) throw signedIn.error;
  return { email, caller: as({ id, email, access_token: signedIn.data.session.access_token }) };
}
async function crew(name: string, [ann, bob, email] = [as(users.owner), as(users.planner), users.planner.email]) {
  const { id } = await ann.crews.create({ name });
  crews.push(id);
  const { id: bobP } = await ann.people.add({ crewId: id, name: "Bob", email });
  await bob.crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: bobP })).token });
  const annP = (await ann.crews.mine()).find((c) => c.id === id)!.myPersonId;
  await ann.people.rename({ personId: annP, name: "Ann" });
  return { id, annP, bobP };
}
afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
  for (const id of logins) await admin.auth.admin.deleteUser(id);
});

let c: Awaited<ReturnType<typeof crew>>;
beforeAll(async () => {
  c = await crew("Crew page test crew");
});
const SHEET = { game_type_id: "gtt_generic_card", sheet: "blank_sheet" };
const UUID = /^[0-9a-f-]{36}$/;
const holes = (count: number) => ({ units: { labels: Array.from({ length: count }, (_, i) => String(i + 1)) } });
/** A finished game, and what each player came in with. A string is somebody typed. */
async function finished(at: string, over: object, seats: { who: string; position?: number; raw?: number | null }[]) {
  const [id] = await add("games", [{ crew_id: c.id, ...SHEET, status: "complete", started_at: at, finished_at: at, ...over }]);
  const players = await add("game_players", seats.map(({ who }, seat) => ({ game_id: id, seat, ...(UUID.test(who) ? { person_id: who } : { name: who }) })));
  const placed = seats.flatMap((s, i) => (s.position ? [{ game_id: id, player_id: players[i], value_kind: "rank", position: s.position, raw_score: s.raw ?? null }] : []));
  if (placed.length) await add("game_results", placed);
  return { id, players };
}

describe("Archived crews", () => {
  it("has the archived ones for everyone in them, and the deleted ones for an admin", async () => {
    const [annsLogin, bobsLogin] = [await someoneNew(), await someoneNew()];
    const [ann, bob] = [annsLogin.caller, bobsLogin.caller];
    const both = [ann, bob, bobsLogin.email] as const;
    const [put, gone, on] = [await crew("Put away with games", [...both]), await crew("Deleted with a game", [...both]), await crew("Still going", [...both])];
    const counted = [{ status: "complete" }, { status: "active" }, { status: "pending", scoring_enabled: true, pairings_published_at: "2026-12-30T12:00:00Z" }];
    // The last is still being set up, and isn't a game yet.
    await add("games", [...counted, { status: "pending", scoring_enabled: false }].map((g) => ({ crew_id: put.id, ...SHEET, ...g })));
    await add("games", [{ crew_id: gone.id, ...SHEET, status: "complete" }]);
    expect(await ann.crewPage.ending({ crewId: put.id })).toEqual({ games: 3, on: 2 });
    await expect(bob.crewPage.ending({ crewId: put.id })).rejects.toMatchObject(FORBIDDEN);
    await ann.crews.archive({ crewId: put.id });
    await ann.crews.delete({ crewId: gone.id });

    const [hers, his] = [await ann.crewPage.archived(), await bob.crewPage.archived()];
    expect(hers.archived.find((c) => c.id === put.id)).toMatchObject({ name: "Put away with games", games: 3, at: expect.any(String) });
    expect(his.archived.find((c) => c.id === put.id)).toMatchObject({ games: 3 });
    expect(hers.deleted.find((c) => c.id === gone.id)).toMatchObject({ name: "Deleted with a game", at: expect.any(String) });
    expect(hers.archived.some((c) => c.id === gone.id)).toBe(false);
    expect(his.deleted, "a member isn't shown it").toEqual([]);
    for (const list of [hers, his]) expect([...list.archived, ...list.deleted].some((c) => c.id === on.id)).toBe(false);
    expect((await eve.crewPage.archived()).archived.some((c) => crews.includes(c.id))).toBe(false);
    // The number on the link to it.
    expect((await ann.crewPage.list()).archived).toBe(2);
    expect((await bob.crewPage.list()).archived).toBe(1);

    // Archived and then deleted, it's only among the deleted.
    await ann.crews.delete({ crewId: put.id });
    const now = await ann.crewPage.archived();
    expect(now.archived.some((c) => c.id === put.id)).toBe(false);
    expect(now.deleted.some((c) => c.id === put.id)).toBe(true);
    await ann.crews.deleteNow({ crewId: put.id });
    expect((await ann.crewPage.archived()).deleted.some((c) => c.id === put.id)).toBe(false);
  });
});

describe("the Welcome card's numbers", () => {
  it("count the finished games, those on now and the last seven days, for the people in the crew", async () => {
    const { id } = await crew("Numbers");
    expect(await bob.crewPage.numbers({ crewId: id })).toEqual({ played: 0, on: 0, week: 0 });
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const done = (days: number) => ({ status: "complete", started_at: ago(days), finished_at: ago(days) });
    const ready = { status: "pending", scoring_enabled: true, pairings_published_at: ago(1) };
    await add("games", [done(1), done(6), done(8), { status: "active" }, ready].map((g) => ({ crew_id: id, ...SHEET, ...g })));
    expect(await bob.crewPage.numbers({ crewId: id })).toEqual({ played: 3, on: 1, week: 2 });
    await expect(eve.crewPage.numbers({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("the Crews tab", () => {
  it("lists mine, the last played first, and none that are archived or someone else's", async () => {
    const [played, archived] = [await crew("Played long ago"), await crew("Put away")];
    await add("games", [{ crew_id: played.id, ...SHEET, status: "complete", started_at: "2020-01-02T00:00:00Z", finished_at: "2020-01-02T01:00:00Z" }]);
    await must(admin.from("crews").update({ archived_at: "2026-01-01" }).eq("id", archived.id));
    const { crews: mine } = await ann.crewPage.list();
    const ids = mine.map((m) => m.id);
    expect(ids).toContain(c.id);
    expect(ids).not.toContain(archived.id);
    expect(ids.indexOf(c.id), "made today, and played long ago").toBeLessThan(ids.indexOf(played.id));
    expect(mine.find((m) => m.id === played.id)).toMatchObject({ name: "Played long ago", people: 2, others: ["Bob"], playedAt: expect.stringContaining("2020-01-02") });
    expect((await eve.crewPage.list()).crews.some((m) => crews.includes(m.id))).toBe(false);
  });
});

describe("a crew's page", () => {
  it("has my face first, the invited last, and counts everyone", async () => {
    const { id } = await crew("Faces");
    for (const name of ["Zed", "Abe", "Cal", "Dot"]) await ann.people.add({ crewId: id, name, email: `${randomUUID()}@example.com` });
    const { people } = await bob.crews.get({ crewId: id });
    expect(people.count).toBe(6);
    expect(people.faces.map((f) => [f.name, f.pending])).toEqual([["Bob", false], ["Ann", false], ["Abe", true], ["Cal", true], ["Dot", true]]);
    await expect(eve.crews.get({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
  });

  it("says what is on, to someone who isn't playing too, and not what's on a trip or being set up", async () => {
    const { id, annP } = await crew("On now");
    const [trip] = await add("trips", [{ crew_id: id, name: "Elsewhere" }]);
    const on = { crew_id: id, ...SHEET, scoring_enabled: true, pairings_published_at: "2026-01-01" };
    const [live, ready] = await add("games", [{ ...on, status: "active", started_at: "2026-01-01" }, { ...on, status: "pending" }]);
    await add("games", [{ ...on, status: "pending", scoring_enabled: false }, { ...on, status: "active", trip_id: trip }, { ...on, status: "complete", finished_at: "2026-01-01" }]);
    const [seat] = await add("game_players", [{ game_id: live, person_id: annP, seat: 0 }]);
    await add("score_entries", [{ game_id: live, player_id: seat, unit_label: "1", value: 12 }]);

    const { current } = await bob.crewPage.current({ crewId: id });
    expect(current.map((g) => g.id)).toEqual([live, ready]);
    expect(current[0]).toMatchObject({ state: "active", crew: { name: "On now" }, game: { meId: null, manage: false, players: [{ name: "Ann" }], scores: [{ unitId: seat, value: 12 }] } });
    expect((await ann.crewPage.current({ crewId: id })).current[1].game, "an admin runs one they aren't in").toMatchObject({ meId: null, manage: true });
    await expect(eve.crewPage.current({ crewId: id })).rejects.toMatchObject(FORBIDDEN);
  });

  it("pages its history, the newest first, and Mine has only the ones I played in", async () => {
    const other = await crew("History");
    const at = (finished_at: string, over: object = {}) => ({ crew_id: other.id, ...SHEET, status: "complete", started_at: finished_at, finished_at, ...over });
    // Two finished in the same microsecond, and two a microsecond apart; a page ends between each pair.
    const [old, tieA, tieB, late, later, newest] = await add("games", [
      at("2026-01-01T00:00:00Z"), at("2026-02-01T00:00:00.000001Z"), at("2026-02-01T00:00:00.000001Z"), at("2026-03-01T00:00:00.000001Z"), at("2026-03-01T00:00:00.000002Z"), at("2026-03-02T00:00:00Z"),
    ]);
    const [trip] = await add("trips", [{ crew_id: other.id, name: "Elsewhere" }]);
    await add("games", [at("2026-04-01T00:00:00Z", { trip_id: trip }), at("2026-04-01T00:00:00Z", { status: "canceled" }), at("2026-04-01T00:00:00Z", { sheet: null, game_type_id: "gtt_manual" })]);
    await add("game_players", [[late, other.bobP], [old, other.bobP], [old, other.annP]].map(([game_id, person_id]) => ({ game_id, person_id })));
    const walk = async (mine: boolean) => {
      const seen: string[] = [];
      for (let cursor: { value: string; id: string } | null = null, first = true; first || cursor; first = false) {
        const page: Awaited<ReturnType<typeof bob.crewPage.history>> = await bob.crewPage.history({ crewId: other.id, mine, limit: 2, cursor });
        expect(page.games.length).toBeLessThanOrEqual(2);
        seen.push(...page.games.map((g) => g.id));
        cursor = page.nextCursor;
      }
      return seen;
    };
    expect(await walk(false)).toEqual([newest, later, late, ...[tieA, tieB].sort(), old]);
    expect(await walk(true)).toEqual([late, old]);
    await expect(eve.crewPage.history({ crewId: other.id, mine: false })).rejects.toMatchObject(FORBIDDEN);
  });

  it("says what each player came in with, and who won, a guest too", async () => {
    const { id } = await finished("2026-01-01T00:00:00Z", { name: "Hearts" }, [{ who: c.annP, position: 2, raw: -3 }, { who: "Gus", position: 1, raw: 40 }, { who: c.bobP }]);
    const game = (await bob.crewPage.history({ crewId: c.id, mine: false })).games.find((g) => g.id === id);
    expect(game).toMatchObject({ title: "Hearts", winners: ["Gus"], tied: false, holes: null, course: null });
    expect(game!.players.map(({ name, personId, score, placed, first }) => ({ name, personId, score, placed, first }))).toEqual([
      { name: "Ann", personId: c.annP, score: "\u22123", placed: true, first: false },
      { name: "Gus", personId: null, score: "40", placed: true, first: true },
      { name: "Bob", personId: c.bobP, score: null, placed: false, first: false },
    ]);
    const open = async () => (await bob.crewPage.history({ crewId: c.id, mine: false })).games.find((g) => g.id === id)!.correctionsOpen;
    const stats = await bob.crewPage.stats({ crewId: c.id });
    expect(await open()).toBe(false);
    await must(admin.from("games").update({ corrections_open: true }).eq("id", id));
    expect(await open()).toBe(true);
    expect(await bob.crewPage.stats({ crewId: c.id }), "it counts as it finished until it's saved").toEqual(stats);
  });

  it("gives both of a pair their side's score, and a match its margin", async () => {
    const { id, players } = await finished("2026-01-02T00:00:00Z", { game_type_id: "gtt_match_play", sheet: null }, [{ who: c.annP }, { who: "Gus" }, { who: c.bobP }]);
    const [pair] = await add("play_groups", [{ game_id: id, display_name: null }]);
    await must(admin.from("game_players").update({ play_group_id: pair }).in("id", players.slice(0, 2)));
    await add("game_results", [{ game_id: id, play_group_id: pair, value_kind: "rank", position: 1 }, { game_id: id, player_id: players[2], value_kind: "rank", position: 2 }]);
    await add("game_matches", [{ game_id: id, side_a_group_id: pair, side_b_player_id: players[2], status: "complete", result: "a_win", margin: "3&2", display_order: 0 }]);
    const game = (await bob.crewPage.history({ crewId: c.id, mine: false })).games.find((g) => g.id === id);
    expect(game).toMatchObject({ winners: ["Ann", "Gus"], margin: "3&2", holes: null });
    expect(game!.players.map((p) => [p.score, p.placed, p.first])).toEqual([[null, true, true], [null, true, true], [null, true, false]]);
  });

  it("counts the holes a round was ranked on, all of them or as far as everyone got", async () => {
    const round = { game_type_id: "gtt_stroke_play", sheet: null, scorecard_schema: holes(9) };
    const score = (game_id: string, player_id: string, count: number) => add("score_entries", Array.from({ length: count }, (_, i) => ({ game_id, player_id, unit_label: String(i + 1), value: 4 })));
    const [whole, part] = [
      await finished("2026-01-03T00:00:00Z", round, [{ who: c.annP, position: 1, raw: 36 }, { who: c.bobP, position: 1, raw: 36 }]),
      await finished("2026-01-04T00:00:00Z", round, [{ who: c.annP, position: 1, raw: 20 }, { who: c.bobP, position: 1, raw: 20 }]),
    ];
    for (const p of whole.players) await score(whole.id, p, 9);
    await score(part.id, part.players[0], 7);
    await score(part.id, part.players[1], 5);
    const { games } = await bob.crewPage.history({ crewId: c.id, mine: true });
    expect([whole, part].map((r) => games.find((g) => g.id === r.id)?.holes)).toEqual([9, 5]);
  });

  it("has its stats, for its people only", async () => {
    const { id, annP, bobP } = await crew("Stats");
    await finished("2026-01-01T00:00:00Z", { crew_id: id }, [{ who: annP, position: 2, raw: 5 }, { who: bobP, position: 1, raw: 9 }]);
    await finished("2026-01-02T00:00:00Z", { crew_id: id, game_type_id: "gtt_skins", sheet: null }, [{ who: annP, position: 1, raw: 5 }, { who: bobP, position: 2, raw: 4 }]);
    const { people, ...stats } = await bob.crewPage.stats({ crewId: id });
    expect(stats).toMatchObject({ games: 1, rounds: 1, since: expect.stringContaining("2026-01-01") });
    expect(people[0]).toMatchObject({ mark: null, photo: null });
    expect(people.map(({ name, played, won, rounds }) => [name, played, won, rounds])).toEqual([["Bob", 1, 1, 1], ["Ann", 1, 0, 1]]);
    await expect(eve.crewPage.stats({ crewId: id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("Members", () => {
  let m: Awaited<ReturnType<typeof crew>>;
  beforeAll(async () => {
    m = await crew("Members test crew");
    // Invited, two with one name, and one whose name comes before everyone who has joined.
    for (const [name, n] of [["Zoe", 1], ["Aaron", 2], ["Zoe", 3]] as const) await ann.people.add({ crewId: m.id, name, email: `members${n}@example.com` });
  });

  it("has who joined first, then who is invited, and every page together has each once", async () => {
    const all = await ann.people.members({ crewId: m.id });
    expect(all.people.map((p) => p.name)).toEqual(["Ann", "Bob", "Aaron", "Zoe", "Zoe"]);
    expect(all.people.map((p) => p.sameName)).toEqual([false, false, false, true, true]);
    expect(all.about).toEqual({ total: 5, meId: m.annP, admins: [{ id: m.annP, name: "Ann" }], alone: false, past: 0, ready: 3, notYet: 0 });
    const seen: string[] = [];
    let cursor: Awaited<ReturnType<typeof ann.people.members>>["nextCursor"] = null;
    do {
      const page = await ann.people.members({ crewId: m.id, limit: 1, cursor });
      expect(page.about === null).toBe(cursor !== null);
      seen.push(...page.people.map((p) => p.id));
      cursor = page.nextCursor;
    } while (cursor && seen.length < 9);
    expect(seen).toEqual(all.people.map((p) => p.id));
  });

  it("gives an invited person's email to an admin only, and nothing to someone outside", async () => {
    const emails = async (who: typeof ann) => (await who.people.members({ crewId: m.id })).people.map((p) => p.email);
    expect(await emails(ann)).toEqual([null, null, "members2@example.com", expect.stringMatching(/^members[13]@/), expect.stringMatching(/^members[13]@/)]);
    expect(await emails(bob)).toEqual([null, null, null, null, null]);
    await expect(eve.people.members({ crewId: m.id })).rejects.toMatchObject(FORBIDDEN);
    await expect(eve.people.waiting({ crewId: m.id })).rejects.toMatchObject(FORBIDDEN);
  });

  it("says who waits: all of them with emails to an admin, and a member's own without", async () => {
    const w = await crew("Waiting test crew");
    const number = async (who: typeof ann) => (await who.crewPage.list()).crews.find((x) => x.id === w.id)!.waiting;
    const { token } = await ann.crewInvites.crewLink({ crewId: w.id });
    await eve.crewInvites.ask({ token });
    await bob.people.suggest({ crewId: w.id, name: "Sam", email: "sam@example.com" });
    const { people } = await ann.people.waiting({ crewId: w.id });
    expect(people.map(({ email, byLink, suggestedBy }) => ({ email, byLink, suggestedBy }))).toEqual([
      { email: users.outsider.email.toLowerCase(), byLink: true, suggestedBy: null },
      { email: "sam@example.com", byLink: false, suggestedBy: "Bob" },
    ]);
    const first = await ann.people.waiting({ crewId: w.id, limit: 1 });
    expect((await ann.people.waiting({ crewId: w.id, limit: 1, cursor: first.nextCursor })).people.map((p) => p.name)).toEqual(["Sam"]);
    // Not who else asked, and no email.
    expect((await bob.people.waiting({ crewId: w.id })).people).toEqual([{ id: people[1]!.id, name: "Sam", email: null, byLink: false, suggestedBy: null, invitedAs: null }]);
    expect([await number(ann), await number(bob)]).toEqual([2, 0]);
    const header = async (who: typeof ann) => (await who.crews.get({ crewId: w.id })).people;
    expect([(await header(ann)).waiting, (await header(bob)).waiting], "the same on the crew's page").toEqual([2, 0]);
    expect((await header(ann)).count, "nobody who waits is counted as in it").toBe(2);

    // Dismissed, or in: nobody has the email any more.
    await ann.people.review({ personId: people[1]!.id, approve: false });
    await ann.people.review({ personId: people[0]!.id, approve: true });
    expect(await ann.people.waiting({ crewId: w.id })).toEqual({ people: [], nextCursor: null });
    expect(await number(ann)).toBe(0);
    expect((await header(ann)).waiting).toBe(0);
    expect((await ann.people.members({ crewId: w.id })).people.find((p) => p.id === people[0]!.id)).toMatchObject({ state: "member", email: null });
    // Eve is in none of these crews, for the tests that run after this one.
    await ann.people.remove({ personId: people[0]!.id });
  });

  it("says nobody else has joined, whoever is invited", async () => {
    const { id } = await ann.crews.create({ name: "Members of one" });
    crews.push(id);
    await ann.people.add({ crewId: id, name: "Dad", email: "dad@example.com" });
    expect((await ann.people.members({ crewId: id })).about).toMatchObject({ total: 2, alone: true });
  });
});

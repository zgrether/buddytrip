import { randomUUID } from "node:crypto";
import { startedItem } from "@/lib/home";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { NO_ACCESS_WORD } from "@/lib/vocabulary";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";

/** Home and the paged lists through the app's own procedures, on the local stack (P1-19, P1-22). */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const auth = { persistSession: false, autoRefreshToken: false };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth });
/** Requests to the database since it was last set to 0. */
let asked = 0;
const as = (u: SharedUser) =>
  createCallerFactory(appRouter)({
    supabase: createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth,
      accessToken: async () => u.access_token,
      global: { fetch: (...args) => (asked++, fetch(...args)) },
    }),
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
async function crew(name: string) {
  const { id } = await ann.crews.create({ name });
  crews.push(id);
  const { id: bobP } = await ann.people.add({ crewId: id, name: "Bob", email: users.planner.email });
  await bob.crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: bobP })).token });
  const annP = (await ann.crews.mine()).find((c) => c.id === id)!.myPersonId;
  return { id, annP, bobP };
}
afterAll(async () => {
  for (const id of crews) await deleteTestCrew(admin, id);
});

/** Every id, a page of two at a time, with nothing seen twice. */
async function walk<C>(read: (cursor: C | null) => Promise<{ ids: string[]; nextCursor: C | null }>): Promise<string[]> {
  const seen: string[] = [];
  let cursor: C | null = null;
  for (let pages = 0; pages < 20; pages++) {
    const page: { ids: string[]; nextCursor: C | null } = await read(cursor);
    expect(page.ids.length).toBeLessThanOrEqual(2);
    seen.push(...page.ids);
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  expect(cursor).toBeNull();
  expect(new Set(seen).size).toBe(seen.length);
  return seen;
}
const byId = (...ids: string[]) => [...ids].sort();

describe("the paged lists", () => {
  let c: Awaited<ReturnType<typeof crew>>;
  beforeAll(async () => {
    c = await crew("Lists test crew");
  });

  it("a crew's games: newest first, one state, and not a trip's", async () => {
    const at = (s: string) => ({ crew_id: c.id, game_type_id: "gtt_skins", status: "complete", created_at: s });
    // Two made in the same microsecond, and two a microsecond apart; a page ends between each pair.
    const [old, tieA, tieB, late, later, newest] = await add("games", [
      at("2026-01-01T00:00:00Z"), at("2026-02-01T00:00:00.000001Z"), at("2026-02-01T00:00:00.000001Z"), at("2026-03-01T00:00:00.000001Z"), at("2026-03-01T00:00:00.000002Z"),
      at("2026-03-02T00:00:00Z"),
    ]);
    const [trip] = await add("trips", [{ crew_id: c.id, name: "Elsewhere" }]);
    await add("games", [{ ...at("2026-04-01T00:00:00Z"), trip_id: trip }, { ...at("2026-04-01T00:00:00Z"), status: "canceled" }]);
    const ids = await walk<{ value: string; id: string }>(async (cursor) => {
      const page = await bob.lists.crewGames({ crewId: c.id, status: "complete", limit: 2, cursor });
      return { ids: page.games.map((g) => g.id), nextCursor: page.nextCursor };
    });
    expect(ids).toEqual([newest, later, late, ...byId(tieA, tieB), old]);
  });

  it("a trip's games: in the organizer's order, then the ones without a place", async () => {
    const [trip] = await add("trips", [{ crew_id: c.id, name: "Ordered" }]);
    await must(admin.from("trip_people").insert({ trip_id: trip, person_id: c.bobP, crew_id: c.id, invited_at: "2026-01-01" }));
    const g = (display_order: number | null) => ({ crew_id: c.id, trip_id: trip, game_type_id: "gtt_skins", display_order });
    const [two, one, tie, noneA, noneB, noneC] = await add("games", [g(2), g(1), g(2), g(null), g(null), g(null)]);
    const ids = await walk<{ value: number | null; id: string }>(async (cursor) => {
      const page = await bob.lists.tripGames({ tripId: trip, limit: 2, cursor });
      return { ids: page.games.map((x) => x.id), nextCursor: page.nextCursor };
    });
    expect(ids).toEqual([one, ...byId(two, tie), ...byId(noneA, noneB, noneC)]);
    await expect(ann.lists.tripGames({ tripId: trip }), "an admin who isn't on it").rejects.toMatchObject(FORBIDDEN);
  });

  it("a crew's trips and competitions: undated first, then the latest, and only my own", async () => {
    const own = await crew("Dates test crew");
    const dates = [null, null, null, "2026-05-01", "2026-05-01", "2026-06-01"];
    const trips = await add("trips", dates.map((start_date) => ({ crew_id: own.id, name: "T", start_date })));
    const comps = await add("competitions", dates.map((starts_on) => ({ crew_id: own.id, name: "C", kind: "cup", starts_on })));
    await must(admin.from("trip_people").insert(trips.map((trip_id) => ({ trip_id, person_id: own.bobP, crew_id: own.id, invited_at: "2026-01-01" }))));
    await must(admin.from("competition_people").insert(comps.map((competition_id) => ({ competition_id, person_id: own.bobP, crew_id: own.id }))));
    const order = ([a, b, d, e, f, g]: string[]) => [...byId(a, b, d), g, ...byId(e, f)];
    type Dated = { value: string | null; id: string };
    expect(
      await walk<Dated>(async (cursor) => {
        const page = await bob.lists.crewTrips({ crewId: own.id, limit: 2, cursor });
        return { ids: page.trips.map((t) => t.id), nextCursor: page.nextCursor };
      }),
    ).toEqual(order(trips));
    expect(
      await walk<Dated>(async (cursor) => {
        const page = await bob.lists.crewCompetitions({ crewId: own.id, status: "upcoming", limit: 2, cursor });
        return { ids: page.competitions.map((x) => x.id), nextCursor: page.nextCursor };
      }),
    ).toEqual(order(comps));
    expect((await ann.lists.crewTrips({ crewId: own.id })).trips, "its admin, on none of them").toEqual([]);
    expect((await ann.lists.crewCompetitions({ crewId: own.id, status: "upcoming" })).competitions).toEqual([]);
  });

  it("the admin's list: every trip and competition, hers or not, and who is in one when she opens it", async () => {
    const own = await crew("Admin list crew");
    const dates = [null, null, "2026-05-01", "2026-05-01", "2026-06-01"];
    const [a, b, e, f] = await add("trips", dates.slice(0, 4).map((start_date) => ({ crew_id: own.id, name: "T", start_date })));
    const [g] = await add("competitions", [{ crew_id: own.id, name: "C", kind: "cup", starts_on: dates[4] }]);
    await must(admin.from("competition_people").insert({ competition_id: g, person_id: own.bobP, crew_id: own.id }));
    await add("competition_names", ["Zed", "Abe"].map((name) => ({ competition_id: g, name })));
    const ids = await walk<{ value: string | null; id: string }>(async (cursor) => {
      const page = await ann.lists.crewEvents({ crewId: own.id, limit: 2, cursor });
      return { ids: page.events.map((x) => x.id), nextCursor: page.nextCursor };
    });
    expect(ids).toEqual([...byId(a, b), g, ...byId(e, f)]);
    expect((await ann.lists.crewEvents({ crewId: own.id })).events.find((x) => x.id === g)).toMatchObject({ kind: "competition", name: "C", people: 3, has_results: false });

    const first = await ann.lists.crewEventPeople({ eventId: g, limit: 2 });
    const rest = await ann.lists.crewEventPeople({ eventId: g, limit: 2, cursor: first.nextCursor });
    expect([...first.people, ...rest.people].map((p) => p.name)).toEqual(["Abe", "Bob", "Zed"]);
    expect(rest.nextCursor).toBeNull();
    await expect(bob.lists.crewEvents({ crewId: own.id }), "a member").rejects.toMatchObject(FORBIDDEN);
    await expect(bob.lists.crewEventPeople({ eventId: g }), "a member, though he is in it").rejects.toMatchObject(FORBIDDEN);
    await expect(ann.lists.crewEventPeople({ eventId: randomUUID() }), "one that isn't there").rejects.toMatchObject(FORBIDDEN);
  });

  it("open to the crew only", async () => {
    await expect(eve.lists.crewGames({ crewId: c.id, status: "complete" })).rejects.toMatchObject(FORBIDDEN);
    await expect(eve.lists.crewTrips({ crewId: c.id })).rejects.toMatchObject(FORBIDDEN);
    await expect(eve.lists.crewCompetitions({ crewId: c.id, status: "active" })).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("Home", () => {
  it("says what is on, coming up and just finished, in three requests", async () => {
    const [here, old] = [await crew("Home test crew"), await crew("Archived test crew")];
    const today = "2031-06-15";
    const game = (name: string, over: object) => ({ crew_id: here.id, game_type_id: "gtt_skins", name, ...over });
    const done = (name: string, finished_at: string, over: object = {}) => game(name, { status: "complete", started_at: "2031-01-01", finished_at, ...over });
    const games = await add("games", [
      game("Live", { status: "active", scoring_enabled: true }),
      game("Ready", { pairings_published_at: "2031-06-01", scoring_enabled: true }),
      game("Being set up", { scoring_enabled: false }),
      done("Skins", "2031-06-14"),
      done("Skins", "2031-06-13"),
      done("Golf", "2031-06-12", { game_type_id: "gtt_stroke_play" }),
      done("Older", "2031-06-11"),
      done("Archived", "2031-06-14", { crew_id: old.id }),
    ]);
    await must(admin.from("game_players").insert(games.slice(0, 7).map((game_id) => ({ game_id, person_id: here.annP }))));
    await must(admin.from("game_players").insert({ game_id: games[7], person_id: old.annP }));
    const trips = await add("trips", [
      { crew_id: here.id, name: "On now", start_date: "2031-06-14", end_date: "2031-06-16" },
      { crew_id: here.id, name: "Over", start_date: "2031-06-01", end_date: "2031-06-14" },
      { crew_id: here.id, name: "Next", start_date: "2031-06-16" },
    ]);
    await must(admin.from("trip_people").insert(trips.map((trip_id) => ({ trip_id, person_id: here.annP, crew_id: here.id, invited_at: "2031-01-01" }))));
    await must(admin.from("crews").update({ archived_at: "2031-06-15" }).eq("id", old.id));

    asked = 0;
    const home = await ann.home.get({ today });
    expect(asked).toBe(3);
    // Ann is shared with other test files, whose games may be on her Home too.
    const mine = (items: typeof home.current) => items.filter((i) => i.crew?.id === here.id || i.crew?.id === old.id).map((i) => i.title);
    expect(mine(home.current)).toEqual(["Live", "On now", "Ready"]);
    expect(mine(home.comingUp)).toEqual(["Next"]);
    // The last three, and the same game with the same people twice is two of them (Zach, 27 Dec).
    expect(mine(home.recent)).toEqual(["Skins", "Skins", "Golf"]);
    expect(home.recent.map((i) => i.at.slice(0, 10))).toEqual(["2031-06-14", "2031-06-13", "2031-06-12"]);
    expect(home.current.find((i) => i.title === "Live")).toMatchObject({ kind: "game", gameTypeId: "gtt_skins", crew: { id: here.id, name: "Home test crew" }, sheet: null });
    expect(home.current.find((i) => i.title === "Live")!.game!.players).toHaveLength(1);
    expect(mine((await bob.home.get({ today })).current), "Bob is in none of it").toEqual([]);
  });

  it("knows each game's people, its scores while it's on, and who runs it as the database does", async () => {
    const { id: crewId, annP, bobP } = await crew("Home scores crew");
    const start = async (by: typeof ann, crewId: string | null) => {
      const [gameId, a, b] = [randomUUID(), randomUUID(), randomUUID()];
      const players = crewId ? [{ id: b, personId: bobP, seat: 0 }, { id: a, personId: annP, seat: 1 }] : [{ id: a, name: "Bob", isMe: true, seat: 0 }];
      await by.play.start({ gameId, crewId, gameTypeId: "gtt_generic_card", sheet: "blank_sheet", setup: { players } });
      await by.play.setScore({ gameId, enteredAt: new Date().toISOString(), playerId: a, label: "1", value: 12 });
      return { gameId, a, b };
    };
    // Ann's, in her crew; Bob's in the same crew; and Bob's own, in none.
    const games = [await start(ann, crewId), await start(bob, crewId), await start(bob, null)];
    for (const [who, login] of [["ann", ann], ["bob", bob]] as const) {
      asked = 0;
      const home = await login.home.get({ today: "2031-06-15" });
      expect(asked, "still three reads").toBe(3);
      for (const { gameId, a } of games) {
        const item = home.current.find((i) => i.id === gameId);
        if (who === "ann" && gameId === games[2].gameId) {
          expect(item).toBeUndefined();
          continue;
        }
        const read = await login.play.get({ gameId });
        expect(item!.game).toEqual({
          config: read.config, entryMode: read.entryMode, modifiers: read.modifiers, scorecardSchema: read.scorecardSchema,
          players: read.players.map(({ id, name, groupId, strokes }) => ({ id, name, groupId, strokes })), groups: [], matches: [], holes: [], skins: [],
          meId: read.meId, manage: read.access === "manage", correctionsOpen: false, hasRules: false, scores: [{ unitId: a, label: "1", value: 12, at: expect.any(String) }],
        });
      }
    }
    await ann.play.finish({ gameId: games[0].gameId });
    const home = await bob.home.get({ today: "2031-06-15" });
    expect(home.recent.find((i) => i.id === games[0].gameId)!.game).toMatchObject({ manage: false, scores: [{ value: 12 }] });
    await bob.play.delete({ gameId: games[2].gameId });
  });

  it("is what a game just started is drawn from, and says once it has Special rules (P2-22)", async () => {
    const { id: crewId, annP, bobP } = await crew("Just started crew");
    const [gameId, a, b] = [randomUUID(), randomUUID(), randomUUID()];
    const sent = { gameId, crewId, gameTypeId: "gtt_generic_card" as const, sheet: "blank_sheet" as const, setup: { players: [{ id: b, personId: bobP, seat: 0 }, { id: a, personId: annP, seat: 1 }] } };
    await ann.play.start(sent);
    const onHome = async () => (await ann.home.get({ today: "2031-06-15" })).current.find((i) => i.id === gameId)!;
    const home = await onHome();
    const started = startedItem(sent, home.game!.players.map((p) => p.name), home.crew);
    // Who is reading is the one thing Start doesn't know, and whoever started it scores for everyone.
    expect({ ...started, at: home.at, game: { ...started.game, meId: a } }).toEqual(home);

    const { version } = await ann.play.get({ gameId });
    await ann.play.saveSetup({ gameId, version, setup: { rulesForToday: "No phones" } });
    expect((await onHome()).game!.hasRules).toBe(true);
  });

  it("brings a live round of golf everything its line says, and a finished one none of its scores", async () => {
    const [gameId, a, b, matchId] = Array.from({ length: 4 }, () => randomUUID());
    const enteredAt = new Date().toISOString();
    const mine = (home: Awaited<ReturnType<typeof ann.home.get>>) => [...home.current, ...home.recent].find((i) => i.id === gameId)!.game!;
    await ann.play.start({
      gameId, crewId: null, gameTypeId: "gtt_match_play",
      setup: {
        entryMode: "outcome", scorecardSchema: { units: { count: 9, labels: Array.from({ length: 9 }, (_, i) => String(i + 1)) } },
        players: [{ id: a, name: "Ann", isMe: true, seat: 0 }, { id: b, name: "Lou", seat: 1 }],
        matches: [{ id: matchId, number: 1, aPlayerId: a, bPlayerId: b }],
      },
    });
    for (const hole of [1, 2, 3, 4, 5]) await ann.play.setHole({ gameId, enteredAt, matchId, hole, result: "side_a" });
    const live = mine(await ann.home.get({ today: "2031-06-15" }));
    expect(live.matches).toMatchObject([{ id: matchId }]);
    expect(live.holes).toHaveLength(5);

    // Recent is the last three, and Ann's other games are dated 2031.
    const finish = async (gameId: string) => {
      await ann.play.finish({ gameId });
      await must(admin.from("games").update({ finished_at: "2032-01-01" }).eq("id", gameId));
    };
    await finish(gameId);
    expect(mine(await ann.home.get({ today: "2031-06-15" }))).toMatchObject({ scores: [], holes: [], skins: [] });

    // Stroke play is where the scores are heavy.
    const [round, me] = [randomUUID(), randomUUID()];
    await ann.play.start({
      gameId: round, crewId: null, gameTypeId: "gtt_stroke_play",
      setup: { scorecardSchema: { units: { count: 9, labels: Array.from({ length: 9 }, (_, i) => String(i + 1)) } }, players: [{ id: me, name: "Ann", isMe: true, seat: 0 }] },
    });
    for (let hole = 1; hole <= 9; hole++) await ann.play.setScore({ gameId: round, enteredAt, playerId: me, label: String(hole), value: 4 });
    const scores = async () => { const h = await ann.home.get({ today: "2031-06-15" }); return [...h.current, ...h.recent].find((i) => i.id === round)!.game!.scores; };
    expect(await scores()).toHaveLength(9);
    await finish(round);
    expect(await scores()).toEqual([]);
    for (const id of [gameId, round]) await ann.play.delete({ gameId: id });
  });
});

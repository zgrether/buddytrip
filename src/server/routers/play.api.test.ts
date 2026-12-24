import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { FINISH_REFUSAL_WORD, GAME_REFUSAL_WORD, NO_ACCESS_WORD, SCORE_REFUSAL_WORD } from "@/lib/vocabulary";
import { appRouter } from "../router";
import { createCallerFactory } from "../trpc";

/**
 * Playing a game through the app's own procedures, on the local stack. The rules have their own tests
 * (src/__tests__/db) and so does the arithmetic (src/lib/playedGame.test.ts); here is that a game gets from
 * Start to its result, and what a person is told on the way.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const db = (u?: SharedUser) =>
  createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { ...options, ...(u && { accessToken: async () => u.access_token }) });
const as = (u?: SharedUser) =>
  createCallerFactory(appRouter)({
    supabase: db(u),
    user: u ? { id: u.id, email: u.email } : null,
    membershipCache: new Map(),
  });
const [ann, bob, cat, eve] = [as(users.owner), as(users.planner), as(users.member), as(users.outsider)];
const id = () => crypto.randomUUID();
const says = (code: string, message: string) => ({ code, message });
const FORBIDDEN = says("FORBIDDEN", NO_ACCESS_WORD);

let crewId: string;
let [bobP, catP] = ["", ""];
const loose: string[] = [];
beforeAll(async () => {
  crewId = (await ann.crews.create({ name: "Play test crew" })).id;
  const join = async (u: SharedUser, name: string) => {
    const { id: person } = await ann.people.add({ crewId, name, email: u.email });
    await as(u).crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: person })).token });
    return person;
  };
  bobP = await join(users.planner, "Bob");
  catP = await join(users.member, "Cat");
});
afterAll(async () => {
  await deleteTestCrew(admin, crewId);
  if (loose.length) await admin.from("games").delete().in("id", loose);
});

/** Bob starts a game with himself, Cat and a typed name in it. */
async function started(gameTypeId: "gtt_stroke_play" | "gtt_match_play" | "gtt_skins" | "gtt_generic_card", more: (s: { bob: string; cat: string; pat: string }) => object = () => ({})) {
  const [gameId, s] = [id(), { bob: id(), cat: id(), pat: id() }];
  const players = [{ id: s.bob, personId: bobP, seat: 0 }, { id: s.cat, personId: catP, seat: 1 }, { id: s.pat, name: "Pat", seat: 2 }];
  const { version } = await bob.play.start({ gameId, crewId, gameTypeId, setup: { players, ...more(s) } });
  return { gameId, s, version, players };
}
const FOUR = { units: { count: 4, labels: ["1", "2", "3", "4"], metadata: { par: [4, 4, 4, 4], handicap_index: [1, 2, 3, 4] } } };
const places = async (gameId: string) => {
  const g = await ann.play.get({ gameId });
  return g.results.map((r) => [g.players.find((p) => p.id === r.player_id)!.name, r.raw_score, r.position]).sort((a, b) => Number(a[2]) - Number(b[2]) || String(a[0]).localeCompare(String(b[0])));
};

describe("starting", () => {
  it("makes a game that is set up and open, whose names are all there, and says which player is me", async () => {
    const { gameId, s, version } = await started("gtt_stroke_play");
    const mine = await bob.play.get({ gameId });
    expect(mine).toMatchObject({ status: "active", scoringEnabled: true, version, access: "manage", meId: s.bob });
    expect(mine.players.map((p) => p.name)).toEqual(["Bob", "Cat", "Pat"]);
    expect(await cat.play.get({ gameId })).toMatchObject({ meId: s.cat, access: "see" });
    expect((await ann.play.get({ gameId })).meId, "watching").toBeNull();
    await expect(eve.play.get({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await expect(as().play.get({ gameId })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("again with the same id finds the same game", async () => {
    const { gameId, version, players } = await started("gtt_stroke_play");
    expect(await bob.play.start({ gameId, crewId, gameTypeId: "gtt_stroke_play", setup: { players } })).toEqual({ id: gameId, version });
    await expect(cat.play.start({ gameId, crewId, gameTypeId: "gtt_stroke_play", setup: { players } })).rejects.toMatchObject(FORBIDDEN);
  });
  it("leaves nothing behind when the setup is refused", async () => {
    const gameId = id();
    await expect(bob.play.start({ gameId, crewId, gameTypeId: "gtt_match_play", setup: { players: [{ id: id(), personId: bobP }] } })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.game_not_ready));
    expect((await admin.from("games").select("id").eq("id", gameId)).data).toEqual([]);
    await expect(eve.play.start({ gameId, crewId, gameTypeId: "gtt_stroke_play", setup: {} })).rejects.toMatchObject(FORBIDDEN);
  });
  it("works in no crew, for its owner alone", async () => {
    const [gameId, me, pat] = [id(), id(), id()];
    loose.push(gameId);
    await eve.play.start({ gameId, gameTypeId: "gtt_generic_card", setup: { players: [{ id: me, name: "Eve", isMe: true }, { id: pat, name: "Pat" }] } });
    expect(await eve.play.get({ gameId })).toMatchObject({ meId: me, crewId: null });
    await eve.play.setScore({ gameId, playerId: pat, label: "R1", value: -40 });
    await expect(ann.play.get({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await eve.play.finish({ gameId, placements: [{ playerId: pat, position: 1 }, { playerId: me, position: 2 }] });
    expect((await eve.play.get({ gameId })).status).toBe("complete");
  });
});

describe("scores", () => {
  it("are saved, changed and cleared, in any size a card game needs", async () => {
    const { gameId, s } = await started("gtt_generic_card");
    const values = async () => (await cat.play.get({ gameId })).scores.map((x) => x.value);
    for (const value of [0, -25, 1510]) {
      await cat.play.setScore({ gameId, playerId: s.cat, label: "1", value });
      expect(await values()).toEqual([value]);
    }
    await cat.play.clearScore({ gameId, playerId: s.cat, label: "1" });
    await cat.play.clearScore({ gameId, playerId: s.cat, label: "1" });
    expect(await values()).toEqual([]);
    await expect(cat.play.setScore({ gameId, playerId: s.cat, label: "1", value: 100_000 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("that can't be saved say why, and aren't sent again", async () => {
    const { gameId, s, version, players } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    const refusal = async (work: Promise<unknown>) => {
      const e = await work.then(() => null, (x) => x);
      expect(isTerminalRefusal({ data: { code: e?.code } }), String(e)).toBe(true);
      return e.message;
    };
    const catFor = (playerId: string) => cat.play.setScore({ gameId, playerId, label: "1", value: 4 });
    expect(await refusal(catFor(s.bob))).toBe(SCORE_REFUSAL_WORD.notYours);
    await bob.play.setScore({ gameId, playerId: s.bob, label: "1", value: 4 });
    expect(await refusal(cat.play.clearScore({ gameId, playerId: s.bob, label: "1" }))).toBe(SCORE_REFUSAL_WORD.notYours);
    expect(await refusal(eve.play.setScore({ gameId, playerId: s.cat, label: "1", value: 4 }))).toBe(NO_ACCESS_WORD);
    // Pat is taken out while the organizer's score for them is on its way.
    await bob.play.saveSetup({ gameId, version, setup: { players: players.slice(0, 2) } });
    expect(await refusal(bob.play.setScore({ gameId, playerId: s.pat, label: "1", value: 4 }))).toBe(SCORE_REFUSAL_WORD.gone);
    for (const label of ["1", "2", "3", "4"]) await catFor(s.cat).then(() => cat.play.setScore({ gameId, playerId: s.cat, label, value: 4 }));
    await bob.play.finish({ gameId });
    expect(await refusal(catFor(s.cat))).toBe(SCORE_REFUSAL_WORD.finished);
  });
});

describe("the setup", () => {
  it("is refused from an old copy, and once scores hold it", async () => {
    const { gameId, s, version, players } = await started("gtt_stroke_play");
    const next = await bob.play.saveSetup({ gameId, version, setup: { name: "Sunday", players: players.map((p) => ({ ...p, strokes: 3 })) } });
    expect(next.version).toBeGreaterThan(version);
    await expect(ann.play.saveSetup({ gameId, version, setup: { name: "Old" } })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.setup_changed));
    await expect(cat.play.saveSetup({ gameId, version: next.version, setup: { name: "Mine" } })).rejects.toMatchObject(FORBIDDEN);
    await cat.play.setScore({ gameId, playerId: s.cat, label: "1", value: 4 });
    await expect(bob.play.saveSetup({ gameId, version: next.version, setup: { players: [players[0]] } })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.game_has_scores));
    expect(await bob.play.get({ gameId })).toMatchObject({ name: "Sunday", version: next.version, players: [{ strokes: 3 }, { strokes: 3 }, { strokes: 3 }] });
  });
  it("can turn scoring off and on again, and the scores stay", async () => {
    const { gameId, s } = await started("gtt_stroke_play");
    await cat.play.setScore({ gameId, playerId: s.cat, label: "1", value: 4 });
    const at = async () => (await bob.play.get({ gameId })).version;
    await bob.play.saveSetup({ gameId, version: await at(), setup: { scoring: false } });
    await expect(cat.play.setScore({ gameId, playerId: s.cat, label: "1", value: 5 })).rejects.toMatchObject(says("FORBIDDEN", SCORE_REFUSAL_WORD.off));
    await bob.play.saveSetup({ gameId, version: await at(), setup: { scoring: true } });
    expect((await cat.play.get({ gameId })).scores).toEqual([{ unitId: s.cat, label: "1", value: 4 }]);
  });
  it("that names a player who isn't in it is refused whole", async () => {
    const { gameId, version, s } = await started("gtt_match_play", (p) => ({ matches: [{ id: id(), number: 1, aPlayerId: p.bob, bPlayerId: p.cat }] }));
    const work = bob.play.saveSetup({ gameId, version, setup: { name: "Changed", matches: [{ id: id(), number: 1, aPlayerId: s.bob, bPlayerId: id() }] } });
    await expect(work).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.setup_changed));
    expect(await bob.play.get({ gameId })).toMatchObject({ name: null, version });
    // Someone who has left the crew since the page was opened.
    const { id: gone } = await ann.people.add({ crewId, name: "Gil", email: `gil-${id()}@example.com` });
    await ann.people.remove({ personId: gone });
    const players = [{ id: s.bob, personId: bobP }, { id: s.cat, personId: catP }, { id: id(), personId: gone }];
    await expect(bob.play.saveSetup({ gameId, version, setup: { players } })).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("finishing", () => {
  it("stroke play: refused with no round, then finished, corrected, reset and deleted", async () => {
    const { gameId, s } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.noRound));
    const round = async (playerId: string, value: number) => {
      for (const label of ["1", "2", "3", "4"]) await bob.play.setScore({ gameId, playerId, label, value });
    };
    await round(s.bob, 5);
    await round(s.cat, 4);
    await bob.play.setScore({ gameId, playerId: s.pat, label: "1", value: 1 });
    await expect(cat.play.finish({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", 16, 1], ["Bob", 20, 2]]);
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.game_finished));

    await expect(cat.play.reopen({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.reopen({ gameId });
    await round(s.bob, 3);
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Bob", 12, 1], ["Cat", 16, 2]]);

    await expect(cat.play.reset({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.reset({ gameId });
    expect(await bob.play.get({ gameId })).toMatchObject({ status: "active", startedAt: null, scores: [], results: [], players: [{}, {}, {}] });
    await bob.play.delete({ gameId });
    await expect(bob.play.get({ gameId })).rejects.toMatchObject(FORBIDDEN);
  });
  it("match play, by who won each hole", async () => {
    const matchId = id();
    const { gameId } = await started("gtt_match_play", (s) => ({ entryMode: "outcome", scorecardSchema: FOUR, matches: [{ id: matchId, number: 1, aPlayerId: s.bob, bPlayerId: s.cat }] }));
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.noMatch));
    await cat.play.setHole({ gameId, matchId, hole: 1, result: "side_a" });
    await cat.play.clearHole({ gameId, matchId, hole: 1 });
    for (const hole of [1, 2, 3]) await cat.play.setHole({ gameId, matchId, hole, result: "side_b" });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", null, 1], ["Bob", null, 2]]);
    const { data } = await admin.from("game_matches").select("status, result, margin").eq("id", matchId).single();
    expect(data).toMatchObject({ status: "complete", result: "b_win" });
    // A correction may not leave a match undecided.
    await bob.play.reopen({ gameId });
    for (const hole of [2, 3]) await bob.play.clearHole({ gameId, matchId, hole });
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
  it("skins, whose winner has to be in the group", async () => {
    const [one, two] = [id(), id()];
    const { gameId, s } = await started("gtt_skins", (p) => ({
      groups: [{ id: one }, { id: two }],
      players: [{ id: p.bob, personId: bobP, groupId: one }, { id: p.cat, personId: catP, groupId: one }, { id: p.pat, name: "Pat", groupId: two }],
    }));
    await expect(bob.play.setSkin({ gameId, groupId: one, hole: 1, result: "won", winnerId: s.pat })).rejects.toMatchObject(says("BAD_REQUEST", SCORE_REFUSAL_WORD.notInGroup));
    await cat.play.setSkin({ gameId, groupId: one, hole: 1, result: "tied" });
    await cat.play.setSkin({ gameId, groupId: one, hole: 2, result: "won", winnerId: s.cat });
    await cat.play.setSkin({ gameId, groupId: one, hole: 3, result: "won", winnerId: s.bob });
    await cat.play.clearSkin({ gameId, groupId: one, hole: 3 });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", 2, 1], ["Bob", 0, 2]]);
  });
  it("doesn't finish a competition's game, whose teams it can't credit yet", async () => {
    const { data: comp } = await db(users.owner).rpc("create_competition", { p_crew_id: crewId, p_name: "Cup", p_kind: "cup", p_stage_kind: "head_to_head" });
    const { data: stage } = await admin.from("competition_stages").select("id").eq("competition_id", comp as string).single();
    const gameId = id();
    expect((await admin.from("games").insert({ id: gameId, crew_id: crewId, competition_id: comp, stage_id: stage!.id, game_type_id: "gtt_stroke_play", status: "active", scoring_enabled: true })).error).toBeNull();
    await expect(ann.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.cup));
  });
  it("counts every score of a big field, past the thousand rows one read can bring", async () => {
    const gameId = id();
    const players = Array.from({ length: 60 }, (_, i) => ({ id: id(), name: `P${String(i).padStart(2, "0")}`, seat: i }));
    const holes = Array.from({ length: 18 }, (_, i) => String(i + 1));
    await bob.play.start({ gameId, crewId, gameTypeId: "gtt_stroke_play", setup: { players } });
    const { error } = await admin.from("score_entries").insert(players.flatMap((p, i) => holes.map((unit_label) => ({ game_id: gameId, player_id: p.id, unit_label, value: i + 1 }))));
    expect(error).toBeNull();
    expect((await bob.play.get({ gameId })).scores).toHaveLength(1080);
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual(players.map((p, i) => [p.name, 18 * (i + 1), i + 1]));
  });
  it("saves nothing when the game can't be read", async () => {
    const { gameId, s } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    for (const label of ["1", "2", "3", "4"]) await bob.play.setScore({ gameId, playerId: s.bob, label, value: 4 });
    const real = db(users.planner);
    const down = new Proxy(real, {
      get: (on, key) =>
        key === "from"
          ? (table: string) => (table === "games" ? { select: () => ({ eq: () => ({ order: () => ({ maybeSingle: () => ({ overrideTypes: async () => ({ data: null, error: { message: "timed out" } }) }) }) }) }) } : on.from(table))
          : typeof on[key as "rpc"] === "function" ? on[key as "rpc"].bind(on) : on[key as "rpc"],
    });
    const caller = createCallerFactory(appRouter)({ supabase: down, user: { id: users.planner.id, email: users.planner.email }, membershipCache: new Map() });
    await expect(caller.play.finish({ gameId })).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(await bob.play.get({ gameId })).toMatchObject({ status: "active", results: [] });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Bob", 16, 1]]);
  });
});

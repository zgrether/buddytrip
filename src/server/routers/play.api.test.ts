import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { seatsOf } from "@/lib/playSetup";
import { START_LABEL } from "@/lib/sheets/result";
import { DEFAULT_RULES, SHEET_GAME_TYPE, SHEETS } from "@/lib/sheets/library";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { FINISH_REFUSAL_WORD, GAME_REFUSAL_WORD, NO_ACCESS_WORD, SCORE_REFUSAL_WORD } from "@/lib/vocabulary";
import { RELOCK_BLOCKED_MATCHES } from "@/lib/gameLifecycle";
import { readGame, resultOf } from "../lib/playedGames";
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
/** A tap's time. Two taps never share one. */
let lastTap = 0;
const tap = () => new Date((lastTap = Math.max(Date.now(), lastTap + 1))).toISOString();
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

describe("the free sheet", () => {
  const sheet = () => {
    const [gameId, me, mom] = [id(), id(), id()];
    loose.push(gameId);
    return { gameId, title: "Darts" as string | null, players: [{ id: me, name: "Ann" }, { id: mom, name: "Mom" }], scores: [{ playerId: mom, label: "1", value: 9, enteredAt: tap() }], me };
  };
  it("becomes a live game of mine, once, however often it's sent", async () => {
    const s = sheet();
    expect(await ann.play.saveFreeSheet(s)).toEqual({ id: s.gameId });
    const g = await ann.play.get({ gameId: s.gameId });
    expect(g).toMatchObject({ name: "Darts", status: "active", scoringEnabled: true, crewId: null, sheet: SHEETS[0].id, config: { rules: DEFAULT_RULES }, meId: s.me });
    expect(g.scores).toMatchObject([{ unitId: s.players[1].id, label: "1", value: 9 }]);
    await ann.play.saveSetup({ gameId: s.gameId, version: g.version, setup: { name: "Cricket" } });
    expect(await ann.play.saveFreeSheet(s), "a late retry").toEqual({ id: s.gameId });
    expect(await ann.play.get({ gameId: s.gameId })).toMatchObject({ name: "Cricket" });
    await expect(eve.play.saveFreeSheet(s)).rejects.toMatchObject(FORBIDDEN);
  });
  it("shows my account where I said which one is me, and leaves the other names as typed (#1824)", async () => {
    // A login of its own: the others are shared with test files that run beside this one.
    const [email, password] = [`play-${id().slice(0, 8)}@example.com`, id()];
    const user = (await admin.auth.admin.createUser({ email, password, email_confirm: true })).data.user!;
    try {
      const { data } = await createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options).auth.signInWithPassword({ email, password });
      const zed = as({ id: user.id, email, access_token: data.session!.access_token } as SharedUser);
      const account = (display_name: string) => admin.from("accounts").update({ display_name, avatar_mark: "rocket" }).eq("id", user.id).throwOnError();
      const { gameId, players, me, scores } = sheet();
      const names = async () => {
        const [game, home, list] = [await zed.play.get({ gameId }), await zed.home.get({ today: "2026-12-28" }), await zed.home.finished({})];
        return { sheet: game.players.map((p) => p.name), home: [...home.current, ...home.recent].flatMap((i) => i.game!.players.map((p) => p.name)), won: list.games.flatMap((g) => g.winners) };
      };
      await account("Zed");
      await zed.play.saveFreeSheet({ gameId, me, players: players.map((p, i) => ({ ...p, name: ["player b", "player c"][i] })), scores: [{ ...scores[0], playerId: me, value: 20 }, ...scores] });
      expect(await names()).toEqual({ sheet: ["Zed", "player c"], home: ["Zed", "player c"], won: [] });
      expect((await zed.play.get({ gameId })).players.map((p) => p.mark)).toEqual(["rocket", null]);
      await zed.play.finish({ gameId });
      await account("Zedekiah");
      expect(await names(), "a later name shows too").toEqual({ sheet: ["Zedekiah", "player c"], home: ["Zedekiah", "player c"], won: ["Zedekiah"] });
    } finally {
      await admin.auth.admin.deleteUser(user.id);
    }
  });
  it("needs an account, and is four names at most", async () => {
    const s = sheet();
    await expect(as().play.saveFreeSheet(s)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(ann.play.saveFreeSheet({ ...s, players: Array.from({ length: 5 }, () => ({ id: id(), name: "X" })), scores: [], me: null })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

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
    await eve.play.setScore({ gameId, enteredAt: tap(), playerId: pat, label: "R1", value: -40 });
    await expect(ann.play.get({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await eve.play.finish({ gameId, placements: [{ playerId: pat, position: 1 }, { playerId: me, position: 2 }] });
    expect((await eve.play.get({ gameId })).status).toBe("complete");
  });
});

describe("a score sheet", () => {
  const sheet = async (rules = {}) => {
    const [gameId, a, b, c] = [id(), id(), id(), id()];
    const setup = { players: [{ id: a, personId: bobP, seat: 0 }, { id: b, name: "Mom", seat: 1 }, { id: c, name: "Dad", seat: 2 }], ...(Object.keys(rules).length && { config: { rules: { ...DEFAULT_RULES, ...rules } } }) };
    await bob.play.start({ gameId, crewId, gameTypeId: SHEET_GAME_TYPE, sheet: SHEETS[0].id, setup });
    return { gameId, a, b, c, score: (playerId: string, label: string, value: number) => bob.play.setScore({ gameId, enteredAt: tap(), playerId, label, value }) };
  };
  it("keeps its own copy of the rules it started with", async () => {
    const { gameId } = await sheet();
    expect(await bob.play.get({ gameId })).toMatchObject({ sheet: SHEETS[0].id, config: { rules: DEFAULT_RULES } });
  });
  it("is finished by its own rules, whatever order the phone sends", async () => {
    const { gameId, a, b, c, score } = await sheet({ wins: "lowest" });
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.noScores));
    await score(a, "1", 9);
    await score(b, "1", -4);
    await bob.play.finish({ gameId, placements: [{ playerId: a, position: 1 }, { playerId: c, position: 2 }] });
    expect(await places(gameId)).toEqual([["Mom", -4, 1], ["Bob", 9, 2]]);
  });
  it("is scored by anyone playing it, for anyone in it, and by nobody else in the crew", async () => {
    const [gameId, b, c, pat] = [id(), id(), id(), id()];
    const setup = { players: [{ id: b, personId: bobP, seat: 0 }, { id: pat, name: "Pat", seat: 1 }] };
    const { version } = await bob.play.start({ gameId, crewId, gameTypeId: SHEET_GAME_TYPE, sheet: SHEETS[0].id, setup });
    const catScores = (playerId: string, value: number) => cat.play.setScore({ gameId, enteredAt: tap(), playerId, label: "1", value });
    await expect(catScores(b, 4), "in the crew, not in the game").rejects.toMatchObject({ code: "FORBIDDEN", message: SCORE_REFUSAL_WORD.notYours });
    await bob.play.saveSetup({ gameId, version, setup: { players: [...setup.players, { id: c, personId: catP, seat: 2 }] } });
    for (const [player, value] of [[b, 4], [pat, 7], [b, 6]] as const) await catScores(player, value);
    await cat.play.clearScore({ gameId, enteredAt: tap(), playerId: pat, label: "1" });
    expect((await cat.play.get({ gameId })).scores.map((x) => [x.unitId, x.value])).toEqual([[b, 6]]);
    await expect(cat.play.finish({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.finish({ gameId });
    await expect(catScores(b, 9)).rejects.toMatchObject({ message: SCORE_REFUSAL_WORD.finished });
  });
  it("refuses rules it couldn't score by, and a sheet the app doesn't have", async () => {
    await expect(sheet({ endsWhen: "total" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(bob.play.start({ gameId: id(), crewId, gameTypeId: SHEET_GAME_TYPE, sheet: "nope", setup: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(bob.play.start({ gameId: id(), crewId, gameTypeId: "gtt_stroke_play", sheet: SHEETS[0].id, setup: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("scores", () => {
  it("are saved, changed and cleared, in any size a card game needs", async () => {
    const { gameId, s } = await started("gtt_generic_card");
    const values = async () => (await cat.play.get({ gameId })).scores.map((x) => x.value);
    for (const value of [0, -25, 1510]) {
      await cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value });
      expect(await values()).toEqual([value]);
    }
    await cat.play.clearScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1" });
    await cat.play.clearScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1" });
    expect(await values()).toEqual([]);
    await expect(cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value: 100_000 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("of a round with no groups are entered by anyone playing it", async () => {
    const { gameId, s } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    await cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.bob, label: "1", value: 5 });
    expect((await ann.play.get({ gameId })).scores).toMatchObject([{ unitId: s.bob, label: "1", value: 5 }]);
    await cat.play.clearScore({ gameId, enteredAt: tap(), playerId: s.bob, label: "1" });
    expect((await ann.play.get({ gameId })).scores).toEqual([]);
  });
  it("that can't be saved say why, and aren't sent again", async () => {
    // Bob in one group, Cat and Pat in the other.
    const [one, two] = [id(), id()];
    const grouped = (p: { bob: string; cat: string; pat: string }) => [
      { id: p.bob, personId: bobP, seat: 0, groupId: one }, { id: p.cat, personId: catP, seat: 1, groupId: two }, { id: p.pat, name: "Pat", seat: 2, groupId: two }];
    const { gameId, s, version } = await started("gtt_stroke_play", (p) => ({ scorecardSchema: FOUR, groups: [{ id: one }, { id: two }], players: grouped(p) }));
    const refusal = async (work: Promise<unknown>) => {
      const e = await work.then(() => null, (x) => x);
      expect(isTerminalRefusal({ data: { code: e?.code } }), String(e)).toBe(true);
      return e.message;
    };
    const catFor = (playerId: string) => cat.play.setScore({ gameId, enteredAt: tap(), playerId, label: "1", value: 4 });
    expect(await refusal(catFor(s.bob))).toBe(SCORE_REFUSAL_WORD.notYours);
    await bob.play.setScore({ gameId, enteredAt: tap(), playerId: s.bob, label: "1", value: 4 });
    expect(await refusal(cat.play.clearScore({ gameId, enteredAt: tap(), playerId: s.bob, label: "1" }))).toBe(SCORE_REFUSAL_WORD.notYours);
    expect(await refusal(eve.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value: 4 }))).toBe(NO_ACCESS_WORD);
    // Pat is taken out while the organizer's score for them is on its way.
    await bob.play.saveSetup({ gameId, version, setup: { players: grouped(s).slice(0, 2) } });
    expect(await refusal(bob.play.setScore({ gameId, enteredAt: tap(), playerId: s.pat, label: "1", value: 4 }))).toBe(SCORE_REFUSAL_WORD.gone);
    for (const label of ["1", "2", "3", "4"]) await catFor(s.cat).then(() => cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label, value: 4 }));
    await bob.play.finish({ gameId });
    expect(await refusal(catFor(s.cat))).toBe(SCORE_REFUSAL_WORD.finished);
  });
});

/** The three things a person enters, each with two values to tell apart. */
const KINDS = {
  "a score": async () => {
    const { gameId, s } = await started("gtt_generic_card");
    const at = { gameId, playerId: s.cat, label: "1" };
    return { gameId, set: (enteredAt: string, first: boolean) => cat.play.setScore({ ...at, enteredAt, value: first ? 4 : 5 }), clear: (enteredAt: string) => cat.play.clearScore({ ...at, enteredAt }), first: 4 as unknown, second: 5 as unknown };
  },
  "a group's score": async () => {
    const groupId = id();
    const { gameId } = await started("gtt_generic_card", (p) => ({ groups: [{ id: groupId }], players: [{ id: p.cat, personId: catP, groupId }] }));
    const at = { gameId, groupId, label: "R 1" };
    return { gameId, set: (enteredAt: string, first: boolean) => bob.play.setScore({ ...at, enteredAt, value: first ? 4 : 5 }), clear: (enteredAt: string) => bob.play.clearScore({ ...at, enteredAt }), first: 4 as unknown, second: 5 as unknown };
  },
  "a hole's winner": async () => {
    const matchId = id();
    const { gameId } = await started("gtt_match_play", (s) => ({ entryMode: "outcome", scorecardSchema: FOUR, matches: [{ id: matchId, number: 1, aPlayerId: s.bob, bPlayerId: s.cat }] }));
    const at = { gameId, matchId, hole: 1 };
    return { gameId, set: (enteredAt: string, first: boolean) => cat.play.setHole({ ...at, enteredAt, result: first ? "side_a" : "side_b" }), clear: (enteredAt: string) => cat.play.clearHole({ ...at, enteredAt }), first: "side_a" as unknown, second: "side_b" as unknown };
  },
  "a skin": async () => {
    const groupId = id();
    const { gameId, s } = await started("gtt_skins", (p) => ({ groups: [{ id: groupId }], players: [{ id: p.bob, personId: bobP, groupId }, { id: p.cat, personId: catP, groupId }] }));
    const at = { gameId, groupId, hole: 1 };
    return { gameId, set: (enteredAt: string, first: boolean) => cat.play.setSkin({ ...at, enteredAt, ...(first ? { result: "won" as const, winnerId: s.cat } : { result: "tied" as const }) }), clear: (enteredAt: string) => cat.play.clearSkin({ ...at, enteredAt }), first: { result: "won", winnerId: s.cat } as unknown, second: { result: "tied", winnerId: null } as unknown };
  },
};
const same = (a: string, b: string) => expect(Date.parse(a)).toBe(Date.parse(b));

describe.each(Object.entries(KINDS))("%s, late", (_, kind) => {
  it("doesn't replace its correction, and is told what is there", async () => {
    const { set, first, second } = await kind();
    const [one, two] = [tap(), tap()];
    expect(await set(two, false)).toMatchObject({ saved: true, value: second });
    const late = await set(one, true);
    expect(late).toMatchObject({ saved: true, value: second });
    same((late as { at: string }).at, two);
    expect(await set(tap(), true), "a new tap still does").toMatchObject({ value: first });
  });
  it("is saved both times when it is sent twice", async () => {
    const { set, first } = await kind();
    const one = tap();
    expect(await set(one, true)).toMatchObject({ saved: true, value: first });
    const again = await set(one, true);
    expect(again).toMatchObject({ saved: true, value: first });
    same((again as { at: string }).at, one);
  });
  it("doesn't bring back what was cleared or reset, and an old clear removes nothing newer", async () => {
    const { gameId, set, clear, first } = await kind();
    const [one, two, three, four] = [tap(), tap(), tap(), tap()];
    expect(await set(one, true)).toMatchObject({ value: first });
    const cleared = await clear(two);
    expect(cleared).toMatchObject({ saved: true, value: null });
    expect(await set(one, true)).toEqual(cleared);
    expect(await clear(two), "sent twice").toEqual(cleared);
    expect(await set(four, true)).toMatchObject({ value: first });
    expect(await clear(three)).toMatchObject({ value: first });
    await bob.play.reset({ gameId, enteredAt: tap() });
    expect(await set(four, true)).toMatchObject({ saved: true, value: null });
    const shown = await cat.play.get({ gameId });
    expect([shown.scores, shown.holes, shown.skins, shown.startedAt]).toEqual([[], [], [], null]);
    expect(shown.clears).toMatchObject([{ kind: null }]);
  });
  it("with a time from the future isn't saved, and says what time it is", async () => {
    const { gameId, set, clear } = await kind();
    const ahead = new Date(Date.now() + 120_000).toISOString();
    for (const work of [set(ahead, true), clear(ahead), bob.play.reset({ gameId, enteredAt: ahead })]) {
      const answer = await work;
      expect(answer).toMatchObject({ saved: false, reason: "clockAhead" });
      expect(Math.abs(Date.now() - Date.parse((answer as { serverTime: string }).serverTime))).toBeLessThan(10_000);
    }
    expect(await cat.play.get({ gameId })).toMatchObject({ scores: [], holes: [], skins: [], clears: [] });
  });
});

it("a reset sent twice leaves what was entered in between", async () => {
  const { gameId, s } = await started("gtt_generic_card");
  const score = (label: string) => cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label, value: 4 });
  await score("1");
  const reset = tap();
  await bob.play.reset({ gameId, enteredAt: reset });
  await score("2");
  expect(await bob.play.reset({ gameId, enteredAt: reset })).toEqual({ saved: true });
  expect((await cat.play.get({ gameId })).scores).toMatchObject([{ label: "2", value: 4 }]);
});

describe("the setup", () => {
  it("is refused from an old copy, and once scores hold it", async () => {
    const { gameId, s, version, players } = await started("gtt_stroke_play");
    const next = await bob.play.saveSetup({ gameId, version, setup: { name: "Sunday", players: players.map((p) => ({ ...p, strokes: 3 })) } });
    expect(next.version).toBeGreaterThan(version);
    await expect(ann.play.saveSetup({ gameId, version, setup: { name: "Old" } })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.setup_changed));
    await expect(cat.play.saveSetup({ gameId, version: next.version, setup: { name: "Mine" } })).rejects.toMatchObject(FORBIDDEN);
    await cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value: 4 });
    await expect(bob.play.saveSetup({ gameId, version: next.version, setup: { players: [players[0]] } })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.game_has_scores));
    expect(await bob.play.get({ gameId })).toMatchObject({ name: "Sunday", version: next.version, players: [{ strokes: 3 }, { strokes: 3 }, { strokes: 3 }] });
  });
  it("can turn scoring off and on again, and the scores stay", async () => {
    const { gameId, s } = await started("gtt_stroke_play");
    await cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value: 4 });
    const at = async () => (await bob.play.get({ gameId })).version;
    await bob.play.saveSetup({ gameId, version: await at(), setup: { scoring: false } });
    await expect(cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value: 5 })).rejects.toMatchObject(says("FORBIDDEN", SCORE_REFUSAL_WORD.off));
    await bob.play.saveSetup({ gameId, version: await at(), setup: { scoring: true } });
    expect((await cat.play.get({ gameId })).scores).toEqual([{ unitId: s.cat, label: "1", value: 4, at: expect.any(String) }]);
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

describe("behind the gear", () => {
  it("removes a player with their scores, and not from a finished game", async () => {
    const { gameId, s: seat, version } = await started("gtt_generic_card");
    await bob.play.setScore({ gameId, playerId: seat.pat, label: "1", value: 40, enteredAt: tap() });
    await bob.play.setScore({ gameId, playerId: seat.bob, label: "1", value: 7, enteredAt: tap() });
    await expect(cat.play.removePlayer({ gameId, playerId: seat.pat })).rejects.toMatchObject(FORBIDDEN);
    const left = await bob.play.removePlayer({ gameId, playerId: seat.pat });
    expect(left.version).toBeGreaterThan(version);
    const now = await bob.play.get({ gameId });
    expect(now.version).toBe(left.version);
    expect(now.players.map((p) => p.name)).toEqual(["Bob", "Cat"]);
    expect(now.scores.map((x) => x.unitId)).toEqual([seat.bob]);
    await bob.play.finish({ gameId, placements: [{ playerId: seat.bob, position: 1 }] });
    await expect(bob.play.removePlayer({ gameId, playerId: seat.cat })).rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.game_finished));
  });
  it("adds someone late at a number of their own, moves the seats and keeps the rules everyone reads", async () => {
    const { gameId, s: seat, version } = await started("gtt_generic_card");
    await bob.play.setScore({ gameId, playerId: seat.bob, label: "1", value: 7, enteredAt: tap() });
    const lou = id();
    const before = await bob.play.get({ gameId });
    const players = seatsOf([{ ...before.players[0], id: lou, personId: null, name: "Lou" }, ...before.players]);
    await bob.play.saveSetup({ gameId, version, setup: { players, rulesForToday: "No coaching" } });
    await bob.play.setScore({ gameId, playerId: lou, label: START_LABEL, value: 50, enteredAt: tap() });
    const now = await cat.play.get({ gameId });
    expect(now.players.map((p) => p.name)).toEqual(["Lou", "Bob", "Cat", "Pat"]);
    expect(now.scores.find((x) => x.unitId === lou)).toMatchObject({ label: START_LABEL, value: 50 });
    expect(now.specialRules).toBe("No coaching");
  });
});

describe("finishing", () => {
  it("ranks a starting number with no rounds, and puts a game finished before that right when its scores are saved again (#1822)", async () => {
    const [gameId, s] = [id(), { bob: id(), cat: id(), pat: id() }];
    const players = [{ id: s.bob, personId: bobP, seat: 0 }, { id: s.cat, personId: catP, seat: 1 }, { id: s.pat, name: "Pat", seat: 2 }];
    await bob.play.start({ gameId, crewId, gameTypeId: SHEET_GAME_TYPE, sheet: SHEETS[0].id, setup: { players } });
    for (const [playerId, label, value] of [[s.bob, "1", 5], [s.bob, "2", 49], [s.cat, START_LABEL, 75]] as const) await bob.play.setScore({ gameId, playerId, label, value, enteredAt: tap() });
    await bob.play.finish({ gameId });
    const right = [["Cat", 75, 1], ["Bob", 54, 2]];
    expect(await places(gameId), "Pat has nothing saved").toEqual(right);

    // As it was stored before.
    await admin.from("game_results").delete().eq("game_id", gameId).eq("player_id", s.cat);
    await admin.from("game_results").update({ position: 1 }).eq("game_id", gameId).eq("player_id", s.bob);
    const { finishedAt } = await bob.play.get({ gameId });
    await bob.play.reopen({ gameId });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual(right);
    expect((await bob.play.get({ gameId })).finishedAt, "on the day it was played").toBe(finishedAt);
  });
  it("says so when a game was finished with another result than the one sent", async () => {
    const { gameId, s: seat } = await started("gtt_generic_card");
    await bob.play.finish({ gameId, placements: [{ playerId: seat.bob, position: 1 }, { playerId: seat.cat, position: 2 }] });
    await bob.play.finish({ gameId, placements: [{ playerId: seat.cat, position: 2 }, { playerId: seat.bob, position: 1 }] });
    await expect(bob.play.finish({ gameId, placements: [{ playerId: seat.cat, position: 1 }, { playerId: seat.bob, position: 2 }] }))
      .rejects.toMatchObject(says("CONFLICT", GAME_REFUSAL_WORD.game_finished));
  });
  it("stroke play: refused with no round, then finished, corrected, reset and deleted", async () => {
    const { gameId, s } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.noRound));
    const round = async (playerId: string, value: number) => {
      for (const label of ["1", "2", "3", "4"]) await bob.play.setScore({ gameId, enteredAt: tap(), playerId, label, value });
    };
    await round(s.bob, 5);
    await round(s.cat, 4);
    await bob.play.setScore({ gameId, enteredAt: tap(), playerId: s.pat, label: "1", value: 1 });
    await expect(cat.play.finish({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.finish({ gameId });
    expect(await places(gameId), "Pat has one hole of four").toEqual([["Cat", 16, 1], ["Bob", 20, 2]]);
    // Sent again because the answer got lost: it's done, and nothing changed (#1794).
    const { finishedAt } = await bob.play.get({ gameId });
    await bob.play.finish({ gameId });
    expect((await bob.play.get({ gameId })).finishedAt).toBe(finishedAt);
    await expect(cat.play.finish({ gameId })).rejects.toMatchObject(FORBIDDEN);

    await expect(cat.play.reopen({ gameId })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.reopen({ gameId });
    await round(s.bob, 3);
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Bob", 12, 1], ["Cat", 16, 2]]);

    await expect(cat.play.reset({ gameId, enteredAt: tap() })).rejects.toMatchObject(FORBIDDEN);
    await bob.play.reset({ gameId, enteredAt: tap() });
    expect(await bob.play.get({ gameId })).toMatchObject({ status: "active", startedAt: null, scores: [], results: [], players: [{}, {}, {}] });
    await bob.play.delete({ gameId });
    await expect(bob.play.get({ gameId })).rejects.toMatchObject(FORBIDDEN);
  });
  it("a canceled correction: closed at once with nothing different, and otherwise only when they're sure (P3-16)", async () => {
    const { gameId, s } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    for (const [playerId, value] of [[s.bob, 5], [s.cat, 4]] as const) for (const label of ["1", "2", "3", "4"]) await bob.play.setScore({ gameId, enteredAt: tap(), playerId, label, value });
    await bob.play.finish({ gameId });
    const before = await bob.play.get({ gameId });
    expect(before.correctionId).toBeNull();
    const open = async () => {
      await bob.play.reopen({ gameId });
      return (await bob.play.get({ gameId })).correctionId!;
    };

    let correctionId = await open();
    await expect(cat.play.cancelCorrection({ gameId, correctionId, sure: false })).rejects.toMatchObject(FORBIDDEN);
    expect(await bob.play.cancelCorrection({ gameId, correctionId, sure: false })).toEqual({ closed: true });
    expect(await bob.play.cancelCorrection({ gameId, correctionId, sure: true }), "sent again, its answer lost").toEqual({ closed: true });

    correctionId = await open();
    await cat.play.setScore({ gameId, enteredAt: tap(), playerId: s.cat, label: "1", value: 9 });
    expect(await bob.play.cancelCorrection({ gameId, correctionId, sure: false })).toEqual({ closed: false });
    expect(await bob.play.get({ gameId }), "nothing happened yet").toMatchObject({ correctionsOpen: true, correctionId });
    // A new name isn't a change to the scores, and stays.
    const { version } = await bob.play.saveSetup({ gameId, version: (await bob.play.get({ gameId })).version, setup: { name: "Sunday" } });
    await expect(cat.play.saveSetup({ gameId, version, setup: { name: "Mine" } })).rejects.toMatchObject(FORBIDDEN);
    expect(await bob.play.cancelCorrection({ gameId, correctionId, sure: true })).toEqual({ closed: true });
    const after = await bob.play.get({ gameId });
    const scores = (g: typeof after) => g.scores.map((x) => [x.unitId, x.label, x.value, x.at]).sort();
    expect(scores(after)).toEqual(scores(before));
    expect(after).toMatchObject({ name: "Sunday", correctionsOpen: false, correctionId: null, finishedAt: before.finishedAt, results: before.results });
  });
  it("stroke play that stopped early, on the holes everyone has played", async () => {
    const { gameId, s } = await started("gtt_stroke_play", () => ({ scorecardSchema: FOUR }));
    const score = (playerId: string, label: string, value: number) => bob.play.setScore({ gameId, enteredAt: tap(), playerId, label, value });
    await score(s.bob, "1", 5);
    await score(s.cat, "2", 4);
    await score(s.pat, "2", 3);
    await expect(bob.play.finish({ gameId }), "no hole they share").rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.noRound));
    for (const [who, one, two] of [[s.bob, 5, 5], [s.cat, 4, 4], [s.pat, 6, 3]] as const) {
      await score(who, "1", one);
      await score(who, "2", two);
    }
    await score(s.pat, "3", 1);
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", 8, 1], ["Pat", 9, 2], ["Bob", 10, 3]]);
  });
  it("match play won by side A is stored as a_win", async () => {
    const matchId = id();
    const { gameId } = await started("gtt_match_play", (s) => ({ entryMode: "outcome", scorecardSchema: FOUR, matches: [{ id: matchId, number: 1, aPlayerId: s.bob, bPlayerId: s.cat }] }));
    for (const hole of [1, 2, 3]) await cat.play.setHole({ gameId, enteredAt: tap(), matchId, hole, result: "side_a" });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Bob", null, 1], ["Cat", null, 2]]);
    const { data } = await admin.from("game_matches").select("status, result").eq("id", matchId).single();
    expect(data).toEqual({ status: "complete", result: "a_win" });
  });
  it("match play, by who won each hole", async () => {
    const matchId = id();
    const { gameId } = await started("gtt_match_play", (s) => ({ entryMode: "outcome", scorecardSchema: FOUR, matches: [{ id: matchId, number: 1, aPlayerId: s.bob, bPlayerId: s.cat }] }));
    await expect(bob.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.noMatch));
    await cat.play.setHole({ gameId, enteredAt: tap(), matchId, hole: 1, result: "side_a" });
    await cat.play.clearHole({ gameId, enteredAt: tap(), matchId, hole: 1 });
    for (const hole of [1, 2, 3]) await cat.play.setHole({ gameId, enteredAt: tap(), matchId, hole, result: "side_b" });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", null, 1], ["Bob", null, 2]]);
    const { data } = await admin.from("game_matches").select("status, result, margin").eq("id", matchId).single();
    expect(data).toMatchObject({ status: "complete", result: "b_win" });
    // On its own, a correction may leave it undecided (Zach, 28 Dec).
    await bob.play.reopen({ gameId });
    for (const hole of [2, 3]) await bob.play.clearHole({ gameId, enteredAt: tap(), matchId, hole });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", null, 1], ["Bob", null, 2]]);
    expect((await admin.from("game_matches").select("status, result, margin").eq("id", matchId).single()).data).toEqual({ status: "active", result: null, margin: null });
  });
  it("a match finished 1 up thru 14, then corrected", async () => {
    const matchId = id();
    const eighteen = { units: { count: 18, labels: Array.from({ length: 18 }, (_, i) => String(i + 1)) } };
    const { gameId } = await started("gtt_match_play", (s) => ({ entryMode: "outcome", scorecardSchema: eighteen, matches: [{ id: matchId, number: 1, aPlayerId: s.bob, bPlayerId: s.cat }] }));
    const hole = (n: number, result: "side_a" | "side_b" | "halved") => cat.play.setHole({ gameId, enteredAt: tap(), matchId, hole: n, result });
    await hole(1, "side_a");
    for (let n = 2; n <= 14; n++) await hole(n, "halved");
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Bob", null, 1], ["Cat", null, 2]]);
    await bob.play.reopen({ gameId });
    await bob.play.setHole({ gameId, enteredAt: tap(), matchId, hole: 1, result: "side_b" });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", null, 1], ["Bob", null, 2]]);
    expect(await bob.play.get({ gameId })).toMatchObject({ status: "complete", correctionsOpen: false });
  });
  it("skins, whose winner has to be in the group", async () => {
    const [one, two] = [id(), id()];
    const { gameId, s } = await started("gtt_skins", (p) => ({
      groups: [{ id: one }, { id: two }],
      players: [{ id: p.bob, personId: bobP, groupId: one }, { id: p.cat, personId: catP, groupId: one }, { id: p.pat, name: "Pat", groupId: two }],
    }));
    await expect(bob.play.setSkin({ gameId, enteredAt: tap(), groupId: one, hole: 1, result: "won", winnerId: s.pat })).rejects.toMatchObject(says("BAD_REQUEST", SCORE_REFUSAL_WORD.notInGroup));
    await cat.play.setSkin({ gameId, enteredAt: tap(), groupId: one, hole: 1, result: "tied" });
    await cat.play.setSkin({ gameId, enteredAt: tap(), groupId: one, hole: 2, result: "won", winnerId: s.cat });
    await cat.play.setSkin({ gameId, enteredAt: tap(), groupId: one, hole: 3, result: "won", winnerId: s.bob });
    await cat.play.clearSkin({ gameId, enteredAt: tap(), groupId: one, hole: 3 });
    await bob.play.finish({ gameId });
    expect(await places(gameId)).toEqual([["Cat", 2, 1], ["Bob", 0, 2]]);
  });
  it("doesn't finish a competition's game, whose teams it can't credit yet", async () => {
    const { data: comp } = await db(users.owner).rpc("create_competition", { p_crew_id: crewId, p_name: "Cup", p_kind: "cup", p_stage_kind: "head_to_head" });
    const { data: stage } = await admin.from("competition_stages").select("id").eq("competition_id", comp as string).single();
    const gameId = id();
    expect((await admin.from("games").insert({ id: gameId, crew_id: crewId, competition_id: comp, stage_id: stage!.id, game_type_id: "gtt_stroke_play", status: "active", scoring_enabled: true })).error).toBeNull();
    await expect(ann.play.finish({ gameId })).rejects.toMatchObject(says("PRECONDITION_FAILED", FINISH_REFUSAL_WORD.cup));

    // Its matches still have to be decided to save a correction, unlike one on its own.
    const row = await readGame(admin, gameId);
    const match = { id: id(), match_number: 1, display_order: 0, side_a_player_id: "a", side_b_player_id: "b", side_a_group_id: null, side_b_group_id: null };
    const hole = { match_id: match.id, hole_number: 1, result: "side_a", entered_at: tap(), submitted_at: tap() };
    const correcting = { ...row, status: "complete", corrections_open: true, game_type_id: "gtt_match_play", entry_mode: "outcome", matches: [match], holes: [hole] } as typeof row;
    expect(() => resultOf(correcting)).toThrow(RELOCK_BLOCKED_MATCHES);
    expect(resultOf({ ...correcting, competition_id: null }).matches).toEqual([{ id: match.id, status: "active", result: null, margin: null }]);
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
    for (const label of ["1", "2", "3", "4"]) await bob.play.setScore({ gameId, enteredAt: tap(), playerId: s.bob, label, value: 4 });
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

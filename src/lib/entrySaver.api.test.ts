import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthData, SharedUser } from "@/__tests__/helpers/global-setup";
import { deleteTestCrew } from "@/__tests__/helpers/sweepLeakedCrews";
import { appRouter } from "@/server/router";
import { createCallerFactory } from "@/server/trpc";
import { cellKey, createPhoneClock, type EntryValue } from "./entryOrder";
import { createEntrySaver, sendEntry, type EntryApi, type EntryCell } from "./entrySaver";
import type { PlayedGame } from "./playedGame";

/**
 * A phone entering scores over a bad connection, against the real procedures and the local database (P1-28). Each
 * phone has its own clock, store and connection, and the test decides which requests are lost, slow or answered.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const users: AuthData = JSON.parse(readFileSync(resolve(__dirname, "../../.test-auth.json"), "utf8"));
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
const as = (u: SharedUser) =>
  createCallerFactory(appRouter)({
    supabase: createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { ...options, accessToken: async () => u.access_token }),
    user: { id: u.id, email: u.email },
    membershipCache: new Map(),
  });
const [bob, cat] = [as(users.planner), as(users.member)];
const id = () => crypto.randomUUID();

let crewId: string;
let [bobP, catP] = ["", ""];
beforeAll(async () => {
  const ann = as(users.owner);
  crewId = (await ann.crews.create({ name: "Entry test crew" })).id;
  const join = async (u: SharedUser, name: string) => {
    const { id: person } = await ann.people.add({ crewId, name, email: u.email });
    await as(u).crewInvites.accept({ token: (await ann.crewInvites.forPerson({ personId: person })).token });
    return person;
  };
  bobP = await join(users.planner, "Bob");
  catP = await join(users.member, "Cat");
});
afterAll(() => deleteTestCrew(admin, crewId));

/** What becomes of one request: it never arrives, its answer is lost, or it arrives when `slow` says. */
type Fate = "lost" | "unanswered" | Promise<unknown>;
const lost = () => new Error("Failed to fetch");
function memory() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), kept };
}

function phone(who: typeof cat, gameId: string, { clockOff = 0, storage = memory(), fates = [] as Fate[], down = false, accountId = "cat" } = {}) {
  const net = { fates, down, times: [] as string[] };
  const over = async <T>(enteredAt: string, work: () => Promise<T>): Promise<T> => {
    net.times.push(enteredAt);
    const fate = net.down ? "lost" : net.fates.shift();
    if (fate === "lost") throw lost();
    if (fate instanceof Promise) await fate;
    // The browser's client puts the code under `data`.
    const answer = await work().catch((e) => { throw Object.assign(new Error(e.message), { data: { code: e.code } }); });
    if (fate === "unanswered") throw lost();
    return answer;
  };
  const wire = <I extends { enteredAt: string }, O>(call: (i: I) => Promise<O>) => ({ mutate: (i: I) => over(i.enteredAt, () => call(i)) });
  const { play } = who;
  const api: EntryApi = {
    setScore: wire(play.setScore), clearScore: wire(play.clearScore), setHole: wire(play.setHole),
    clearHole: wire(play.clearHole), setSkin: wire(play.setSkin), clearSkin: wire(play.clearSkin),
  };
  const saver = createEntrySaver({
    gameId, accountId, storage,
    clock: createPhoneClock(() => Date.now() + clockOff),
    send: (entry, enteredAt) => sendEntry(api, gameId, entry, enteredAt),
    sendReset: (enteredAt) => over(enteredAt, () => play.reset({ gameId, enteredAt })),
    wait: async () => {},
  });
  const look = async () => {
    const game = await play.get({ gameId });
    saver.see(game);
    return game;
  };
  const still = (state: "saving" | "error") => Object.values(saver.unsaved().status).includes(state);
  const quiet = async () => {
    await expect.poll(() => still("saving"), { timeout: 10_000 }).toBe(false);
  };
  return { saver, net, storage, look, quiet };
}
const slow = () => {
  let arrive = () => {};
  const fate = new Promise<void>((r) => (arrive = r));
  return { fate, arrive: () => arrive() };
};

interface Made { gameId: string; cell: EntryCell; one: EntryValue; two: EntryValue }
const KINDS: Record<string, () => Promise<Made>> = {
  "a score": async () => {
    const [gameId, me] = [id(), id()];
    await bob.play.start({ gameId, crewId, gameTypeId: "gtt_generic_card", setup: { players: [{ id: me, personId: catP }] } });
    return { gameId, cell: { kind: "score", unitId: me, label: "1", owner: "player" }, one: 4, two: 5 };
  },
  "a hole's winner": async () => {
    const [gameId, matchId, a, b] = [id(), id(), id(), id()];
    const scorecardSchema = { units: { count: 4, labels: ["1", "2", "3", "4"] } };
    await bob.play.start({ gameId, crewId, gameTypeId: "gtt_match_play", setup: { entryMode: "outcome", scorecardSchema, players: [{ id: a, personId: bobP }, { id: b, personId: catP }], matches: [{ id: matchId, number: 1, aPlayerId: a, bPlayerId: b }] } });
    return { gameId, cell: { kind: "hole", unitId: matchId, label: "1" }, one: "side_a", two: "side_b" };
  },
  "a skin": async () => {
    const [gameId, groupId, a, b] = [id(), id(), id(), id()];
    await bob.play.start({ gameId, crewId, gameTypeId: "gtt_skins", setup: { groups: [{ id: groupId }], players: [{ id: a, personId: bobP, groupId }, { id: b, personId: catP, groupId }] } });
    return { gameId, cell: { kind: "skin", unitId: groupId, label: "1" }, one: { result: "won", winnerId: b }, two: { result: "tied", winnerId: null } };
  },
};
/** The one cell of a game, or undefined when it's empty. */
function cellOf(game: PlayedGame): EntryValue | null | undefined {
  const s = game.skins[0];
  return game.scores[0]?.value ?? game.holes[0]?.result ?? (s && { result: s.result, winnerId: s.winnerId });
}
const stored = async (gameId: string) => cellOf(await bob.play.get({ gameId }));

describe.each(Object.entries(KINDS))("%s", (_, make) => {
  it("whose first try fails doesn't come back over its correction", async () => {
    const { gameId, cell, one, two } = await make();
    const { saver, net, look, quiet } = phone(cat, gameId, { fates: ["lost"] });
    const game = await look();
    saver.enter(cell, one);
    saver.enter(cell, two);
    await quiet();
    expect(await stored(gameId)).toEqual(two);
    expect(cellOf(saver.show(game))).toEqual(two);
    expect(new Set(net.times).size, "two taps, two times").toBe(2);
  });
  it("whose first try is slow doesn't land over its correction, and its answer doesn't settle the newer one", async () => {
    const { gameId, cell, one, two } = await make();
    const [first, second] = [slow(), slow()];
    const { saver, look, quiet, storage } = phone(cat, gameId, { fates: [first.fate, second.fate] });
    const game = await look();
    saver.enter(cell, one);
    saver.enter(cell, two);
    first.arrive();
    await expect.poll(() => stored(gameId)).toEqual(one);
    await new Promise((r) => setTimeout(r, 50));
    expect(storage.kept.size, "the newer one is still kept").toBe(1);
    expect(saver.unsaved().status).toEqual({ [cellKey(cell)]: "saving" });
    second.arrive();
    await quiet();
    expect([await stored(gameId), storage.kept.size]).toEqual([two, 0]);

    const late = slow();
    const again = phone(cat, gameId, { fates: [late.fate] });
    await again.look();
    again.saver.enter(cell, one);
    again.saver.enter(cell, two);
    await again.quiet();
    late.arrive();
    await new Promise((r) => setTimeout(r, 150));
    expect(await stored(gameId)).toEqual(two);
    expect(cellOf(again.saver.show(game))).toEqual(two);
  });
  it("is sent again with the time it had: by backoff, by Retry, and when the network is back", async () => {
    const { gameId, cell, one } = await make();
    const { saver, net, look, quiet, storage } = phone(cat, gameId, { down: true });
    await look();
    saver.enter(cell, one);
    await quiet();
    expect(saver.unsaved().status).toEqual({ [cellKey(cell)]: "error" });
    saver.retry(cellKey(cell));
    await quiet();
    net.down = false;
    net.fates = ["unanswered"];
    saver.retryAll();
    await quiet();
    expect([net.times.length, new Set(net.times).size]).toEqual([12, 1]);
    expect([saver.unsaved().status, await stored(gameId), storage.kept.size]).toEqual([{}, one, 0]);
  });
  it("left unsaved on a shared phone is never sent as someone else's", async () => {
    const { gameId, cell, one } = await make();
    const storage = memory();
    const mine = phone(cat, gameId, { down: true, storage });
    await mine.look();
    mine.saver.enter(cell, one);
    await mine.quiet();
    mine.saver.stop();
    const theirs = phone(bob, gameId, { storage, accountId: "bob" });
    await theirs.look();
    theirs.saver.start();
    expect([theirs.saver.unsaved().status, theirs.net.times]).toEqual([{}, []]);
    const back = phone(cat, gameId, { storage });
    await back.look();
    back.saver.start();
    await back.quiet();
    expect([await stored(gameId), storage.kept.size]).toEqual([one, 0]);
  });
  it("left unsaved comes back when the app is reopened, and doesn't replace what was entered since", async () => {
    const { gameId, cell, one, two } = await make();
    const closed = phone(cat, gameId, { down: true });
    await closed.look();
    closed.saver.enter(cell, one);
    await closed.quiet();
    closed.saver.stop();

    const alone = phone(cat, gameId, { storage: closed.storage, down: true });
    const game = await alone.look();
    alone.saver.start();
    expect(cellOf(alone.saver.show(game)), "it is on screen at once").toEqual(one);
    await alone.quiet();
    alone.saver.stop();
    expect(new Set([...closed.net.times, ...alone.net.times]).size).toBe(1);

    const other = phone(bob, gameId);
    await other.look();
    other.saver.enter(cell, two);
    await other.quiet();
    const reopened = phone(cat, gameId, { storage: closed.storage });
    reopened.saver.start();
    await reopened.quiet();
    expect(await stored(gameId)).toEqual(two);
    expect(cellOf(reopened.saver.show(game)), "and the phone shows the newer one").toEqual(two);
    expect(closed.storage.kept.size).toBe(0);
  });
  it("cleared but not saved is still cleared when the app is reopened, and a late score stays gone", async () => {
    const { gameId, cell, one } = await make();
    const closed = phone(cat, gameId);
    await closed.look();
    closed.saver.enter(cell, one);
    await closed.quiet();
    closed.net.down = true;
    closed.saver.enter(cell, null);
    await closed.quiet();
    closed.saver.stop();
    expect(await stored(gameId)).toEqual(one);

    const late = slow();
    const reopened = phone(cat, gameId, { storage: closed.storage });
    const game = await reopened.look();
    reopened.saver.start();
    expect(cellOf(reopened.saver.show(game))).toBeUndefined();
    await reopened.quiet();
    expect([await stored(gameId), closed.storage.kept.size]).toEqual([undefined, 0]);

    reopened.net.fates = [late.fate];
    reopened.saver.enter(cell, one);
    reopened.saver.enter(cell, null);
    await reopened.quiet();
    late.arrive();
    await new Promise((r) => setTimeout(r, 150));
    expect(await stored(gameId)).toBeUndefined();
  });
  it("from a phone whose clock is far ahead is saved, in order, once the phone knows the time", async () => {
    const { gameId, cell, one, two } = await make();
    const { saver, net, quiet, storage } = phone(cat, gameId, { clockOff: 300_000 });
    saver.enter(cell, one); // before the game has been read: the phone has only its own clock
    saver.enter(cell, two);
    await quiet();
    expect([await stored(gameId), saver.unsaved().status, storage.kept.size]).toEqual([two, {}, 0]);
    expect(Math.abs(Date.parse(net.times.at(-1)!) - Date.now())).toBeLessThan(10_000);
  });
  it("from a phone running slightly fast doesn't survive the organizer's reset", async () => {
    const { gameId, cell, one, two } = await make();
    const fast = phone(cat, gameId, { clockOff: 40_000 });
    fast.saver.enter(cell, one);
    await fast.quiet();
    expect(await stored(gameId)).toEqual(one);

    const organizer = phone(bob, gameId);
    const before = await organizer.look();
    await organizer.saver.reset();
    expect(await stored(gameId)).toBeUndefined();
    expect(cellOf(organizer.saver.show(before)), "gone before the next read").toBeUndefined();
    // What someone enters once they see it is reset still counts.
    await fast.look();
    fast.saver.enter(cell, two);
    await fast.quiet();
    expect(await stored(gameId)).toEqual(two);
  });
});

it("a reset nobody answered is the same reset when it's asked for again, until the game shows it", async () => {
  const { gameId, cell } = await KINDS["a score"]();
  const organizer = phone(bob, gameId, { fates: Array<Fate>(5).fill("unanswered") });
  await organizer.look();
  await expect(organizer.saver.reset()).rejects.toThrow("Failed to fetch");
  const player = phone(cat, gameId);
  await player.look();
  player.saver.enter(cell, 7);
  await player.quiet();
  await organizer.saver.reset();
  expect(new Set(organizer.net.times).size).toBe(1);
  expect(await stored(gameId)).toBe(7);
  await organizer.look();
  await organizer.saver.reset();
  expect(await stored(gameId)).toBeUndefined();
});

it("a refused entry says why, isn't kept, and isn't sent by itself again", async () => {
  const { gameId, cell } = await KINDS["a score"]();
  const { saver, net, look, quiet, storage } = phone(as(users.owner), gameId);
  await look();
  const theirs = { ...cell, unitId: id() };
  saver.enter(theirs, 4);
  await quiet();
  expect(saver.unsaved().refusals[cellKey(theirs)]).toBeTruthy();
  saver.retryAll();
  expect([net.times.length, storage.kept.size]).toEqual([1, 0]);
});

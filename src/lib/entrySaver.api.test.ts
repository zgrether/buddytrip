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
    whoEntered: ({ kind, unitId, label }) => play.whoEntered({ gameId, kind, [{ score: "playerId", hole: "matchId", skin: "groupId" }[kind]]: unitId, label }),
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

describe("a score that arrived late and lost to someone else's newer one", () => {
  const told = (p: ReturnType<typeof phone>) => p.saver.unsaved().replaced.map(({ was, now, by, label }) => ({ was, now, by, label }));
  /** Time for word of who entered it, where the test is that nothing comes. */
  const settle = () => new Promise((r) => setTimeout(r, 300));
  /** Cat has a 4 in round 1, saved; Bob runs the game and has it open. */
  async function saved() {
    const { gameId, cell } = await KINDS["a score"]();
    const [cats, bobs] = [phone(cat, gameId), phone(bob, gameId)];
    await cats.look();
    cats.saver.enter(cell, 4);
    await cats.quiet();
    await bobs.look();
    const by = async (value: number | null, at = cell) => {
      bobs.saver.enter(at, value);
      await bobs.quiet();
    };
    /** Cat enters it with no signal. */
    const offline = async (value: number, at = cell) => {
      cats.net.down = true;
      cats.saver.enter(at, value);
      await cats.quiet();
    };
    const signalBack = async () => {
      cats.net.down = false;
      cats.saver.retryAll();
      await cats.quiet();
    };
    return { gameId, cell, cats, bobs, by, offline, signalBack, key: cellKey(cell) };
  }
  /** Cat's 12 reaches the server after Bob's newer 15. */
  async function late() {
    const s = await saved();
    await s.offline(12);
    await s.by(15);
    await s.signalBack();
    await expect.poll(() => told(s.cats)).toEqual([{ was: 12, now: 15, by: "Bob", label: "1" }]);
    return s;
  }

  it("is told with who did it, and the old one can go back as a new entry", async () => {
    const { gameId, cats, bobs, key } = await late();
    await cats.look();
    expect(told(cats), "another read says nothing new").toHaveLength(1);
    cats.saver.useOlder(key);
    await cats.quiet();
    expect([await stored(gameId), told(cats)]).toEqual([12, []]);
    await bobs.look();
    await settle();
    expect(told(bobs), "Bob's 15 was saved, so it only changes").toEqual([]);
  });
  it("isn't told when it was saved and is changed or cleared later: the sheet just shows the new one", async () => {
    const { gameId, cell, cats, by } = await saved();
    for (const value of [15, null]) {
      await by(value);
      const game = cats.saver.show(await cats.look());
      await settle();
      expect([game.scores.find((s) => s.unitId === cell.unitId)?.value ?? null, told(cats)]).toEqual([value, []]);
    }
    expect(await stored(gameId)).toBeUndefined();
  });
  it.each(["a hole's winner", "a skin"])("is told of %s too, with who changed it, and can go back", async (kind) => {
    const { gameId, cell, one, two } = await KINDS[kind]();
    const [cats, bobs] = [phone(cat, gameId), phone(bob, gameId)];
    await cats.look();
    await bobs.look();
    cats.net.down = true;
    cats.saver.enter(cell, one);
    await cats.quiet();
    bobs.saver.enter(cell, two);
    await bobs.quiet();
    cats.net.down = false;
    cats.saver.retryAll();
    await cats.quiet();
    await expect.poll(() => told(cats)).toEqual([{ was: one, now: two, by: "Bob", label: cell.label }]);
    await cats.look();
    expect(told(cats), "another read says nothing new").toHaveLength(1);
    cats.saver.useOlder(cellKey(cell));
    await cats.quiet();
    expect([cats.saver.show(await cats.look())[cell.kind === "hole" ? "holes" : "skins"], told(cats)]).toEqual([[expect.objectContaining(typeof one === "object" ? one : { result: one })], []]);
  });
  it("is told once: keeping the newer closes it", async () => {
    const { gameId, cats, key } = await late();
    cats.saver.keepNewer(key);
    await cats.look();
    await settle();
    expect([await stored(gameId), told(cats)]).toEqual([15, []]);
  });
  it("is told when it was left on the phone and sent on opening", async () => {
    const { gameId, cats, by, offline } = await saved();
    await offline(13);
    cats.saver.stop();
    await by(16);
    const reopened = phone(cat, gameId, { storage: cats.storage });
    await reopened.look();
    reopened.saver.start();
    await reopened.quiet();
    await expect.poll(() => told(reopened)).toEqual([{ was: 13, now: 16, by: "Bob", label: "1" }]);
  });
  it("several are told oldest first, and counted", async () => {
    const { cell, cats, by, offline, signalBack, key } = await saved();
    const [two, three] = [{ ...cell, label: "2" }, { ...cell, label: "3" }];
    for (const [at, value] of [[three, 7], [two, 8], [cell, 9]] as const) await offline(value, at);
    for (const [at, value] of [[cell, 15], [two, 18], [three, 17]] as const) await by(value, at);
    await signalBack();
    await expect.poll(() => told(cats).map((r) => r.label)).toEqual(["1", "2", "3"]);
    cats.saver.keepNewer(key);
    expect([told(cats).map((r) => r.label), cats.saver.unsaved().answered]).toEqual([["2", "3"], 1]);
    cats.saver.leave();
    expect([told(cats), cats.saver.unsaved().answered]).toEqual([[], 0]);
    await cats.look();
    await settle();
    expect(told(cats), "not after the sheet was left").toEqual([]);
  });
  it("is told without a name when it was cleared, or nobody can say", async () => {
    const { cats, by, offline, signalBack } = await saved();
    await offline(12);
    await by(null);
    await signalBack();
    await expect.poll(() => told(cats)).toEqual([{ was: 12, now: null, by: null, label: "1" }]);

    const other = await saved();
    await other.offline(12);
    await other.by(15);
    await admin.from("score_entries").update({ submitted_by: null }).eq("game_id", other.gameId);
    await other.signalBack();
    await expect.poll(() => told(other.cats)).toEqual([{ was: 12, now: 15, by: null, label: "1" }]);
  });
  it("isn't told when both are the same, or it was their own other phone", async () => {
    const { gameId, cell, cats, by, offline, signalBack } = await saved();
    await offline(15);
    await by(15);
    await signalBack();
    await settle();
    expect(told(cats)).toEqual([]);

    await offline(5);
    const second = phone(cat, gameId);
    await second.look();
    second.saver.enter(cell, 6);
    await second.quiet();
    await signalBack();
    await settle();
    expect([await stored(gameId), told(cats)]).toEqual([6, []]);
  });
  it("closes when the cell gets a new score, from anyone", async () => {
    const { cats, by } = await late();
    await by(16);
    await cats.look();
    await settle();
    expect(told(cats)).toEqual([]);

    const again = await late();
    again.cats.saver.enter(again.cell, 9);
    expect(told(again.cats)).toEqual([]);
  });
  type Saved = Awaited<ReturnType<typeof saved>>;
  it.each([
    ["was reset", ({ bobs }: Saved) => bobs.saver.reset()],
    ["is finished", ({ gameId }: Saved) => admin.from("games").update({ status: "complete" }).eq("id", gameId).throwOnError()],
    ["no longer has that player", ({ gameId, cell }: Saved) => bob.play.removePlayer({ gameId, playerId: cell.unitId })],
  ])("isn't told of a game that %s, before it arrived or after it was told", async (_, end) => {
    const before = await saved();
    await before.offline(12);
    await before.by(15);
    await end(before);
    await before.signalBack();
    const after = await late();
    await end(after);
    for (const { cats } of [before, after]) {
      await cats.look();
      await settle();
      expect(told(cats)).toEqual([]);
    }
  });
});

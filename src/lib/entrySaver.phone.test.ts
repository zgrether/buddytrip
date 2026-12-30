import { describe, expect, it, vi } from "vitest";
import { createPhoneClock } from "./entryOrder";
import { createEntrySaver, gamesWaiting, onThisPhone, type Entry, type EntryAnswer } from "./entrySaver";
import { withPhone, type HomeItem } from "./home";
import type { PlayedGame } from "./playedGame";
import { SCORE_REFUSAL_WORD } from "./vocabulary";

/** What waits on the phone: sent without its game open (#1831), and shown on Home before it's saved (#1832). */
function memory() {
  const kept = new Map<string, string>();
  return {
    get length() { return kept.size; },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}
const offline = () => Promise.reject(new Error("Failed to fetch"));
const saved = (entry: Entry): Promise<EntryAnswer> => Promise.resolve({ saved: true, value: entry.value, at: new Date(entry.at).toISOString() });

function saver(storage: ReturnType<typeof memory>, gameId: string, send: (e: Entry) => Promise<EntryAnswer>, background = false) {
  return createEntrySaver({ gameId, accountId: "ann", storage, background, clock: createPhoneClock(), send, sendReset: async () => ({ saved: true }), whoEntered: async () => ({ name: "Bob" }), wait: async () => {} });
}
const cell = { kind: "score" as const, unitId: "p", label: "1", owner: "player" as const };
const settle = () => new Promise((r) => setTimeout(r, 0));
/** Typed with no signal, and the app closed. */
async function typed(storage: ReturnType<typeof memory>, gameId: string, value: number) {
  const s = saver(storage, gameId, offline);
  s.start();
  s.enter(cell, value);
  await settle();
  s.stop();
}

describe("sending what waits, with the game closed", () => {
  it("names this login's games with something waiting, and nobody else's", async () => {
    const storage = memory();
    expect(gamesWaiting("ann", storage)).toEqual([]);
    await typed(storage, "g1", 5);
    await typed(storage, "g2", 7);
    expect(gamesWaiting("ann", storage).sort()).toEqual(["g1", "g2"]);
    expect(gamesWaiting("bob", storage)).toEqual([]);
  });
  it("sends it with the time it was typed, and leaves nothing behind", async () => {
    const storage = memory();
    await typed(storage, "g3", 5);
    const at = onThisPhone("ann", "g3", storage)[0].at;
    const send = vi.fn(saved);
    saver(storage, "g3", send, true).start();
    await settle();
    expect(send.mock.calls[0][0]).toMatchObject({ value: 5, at });
    expect(gamesWaiting("ann", storage)).toEqual([]);
  });
  it.each([
    ["is refused", () => Promise.reject(Object.assign(new Error("No."), { data: { code: "FORBIDDEN" } }))],
    ["lost to a newer score", (e: Entry) => Promise.resolve<EntryAnswer>({ saved: true, value: 9, at: new Date(e.at + 1000).toISOString() })],
  ])("keeps one that %s, so its sheet can say so, and Home doesn't count it", async (_, answer) => {
    const storage = memory();
    const gameId = `g4 ${_}`;
    await typed(storage, gameId, 5);
    saver(storage, gameId, answer, true).start();
    await settle();
    expect(gamesWaiting("ann", storage)).toEqual([gameId]);
    expect(onThisPhone("ann", gameId, storage).filter((h) => h.value === 5 && h.at > Date.now())).toEqual([]);
    // The game is opened: sent again, and its own saver answers for it.
    const open = saver(storage, gameId, answer);
    open.start();
    await settle();
    await settle();
    expect(gamesWaiting("ann", storage)).toEqual([]);
  });
});

describe("a correction that was canceled (P3-16)", () => {
  const game = (clearedAt: number, correctionsOpen = false) => ({ status: "complete", correctionsOpen, scores: [{ unitId: "p", label: "1", value: 4, at: "2026-01-01T00:00:00Z" }], holes: [], skins: [], players: [{ id: "p" }], groups: [], matches: [], clears: [{ kind: null, at: new Date(clearedAt).toISOString() }] }) as unknown as PlayedGame;
  const shown = (s: ReturnType<typeof saver>, g: PlayedGame) => s.show(g).scores.map((x) => x.value);

  it("on another phone: what it hadn't sent goes, and nothing is said", async () => {
    const storage = memory();
    const s = saver(storage, "c1", offline);
    s.start();
    s.enter(cell, 9);
    await settle();
    expect(Object.values(s.unsaved().status)).toEqual(["error"]);
    const older = game(Date.now() - 60_000, true);
    s.see(older);
    expect(shown(s, older), "typed since the last Cancel").toEqual([9]);
    const canceled = game(Date.now() + 1000);
    s.see(canceled);
    expect(s.unsaved()).toMatchObject({ status: {}, refusals: {} });
    expect(shown(s, canceled)).toEqual([4]);
    expect(gamesWaiting("ann", storage)).toEqual([]);
  });
  it("on a phone that was closed: it isn't sent when the game is opened", async () => {
    const storage = memory();
    await typed(storage, "c2", 9);
    const send = vi.fn(saved);
    const s = saver(storage, "c2", send);
    s.see(game(Date.now() + 1000));
    s.start();
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(gamesWaiting("ann", storage)).toEqual([]);
  });
  it("on this phone: all of it goes, whatever this phone's clock says", async () => {
    const storage = memory();
    const s = saver(storage, "c3", offline);
    s.start();
    s.enter(cell, 9);
    s.forgetAll();
    await settle();
    const before = game(Date.now() - 60_000);
    s.see(before);
    expect(s.unsaved().status).toEqual({});
    expect(shown(s, before)).toEqual([4]);
    expect(gamesWaiting("ann", storage)).toEqual([]);
  });
});

describe("Home, before a score is saved", () => {
  const item = (state: string): HomeItem => ({
    id: "h1", kind: "game", title: null, state, locked: false, startsOn: null, endsOn: null, at: "", crew: null, gameTypeId: "gtt_generic_card", sheet: "blank",
    game: { entryMode: "score", config: {}, modifiers: {}, scorecardSchema: null, scores: [{ unitId: "p", label: "1", value: 45, at: "2026-01-01T00:00:00Z" }], holes: [], skins: [], clears: [], players: [], groups: [], matches: [], meId: null, manage: true, correctionsOpen: false, hasRules: false },
  });
  it("shows this phone's own entry over the server's older one, and drops nothing of anyone's", async () => {
    vi.stubGlobal("window", { localStorage: memory() });
    const storage = window.localStorage as ReturnType<typeof memory>;
    expect(withPhone(item("active"), "ann").game!.scores[0].value).toBe(45);
    await typed(storage, "h1", 54);
    expect(withPhone(item("active"), "ann").game!.scores.map((s) => s.value)).toEqual([54]);
    expect(withPhone(item("active"), "bob").game!.scores[0].value).toBe(45);
    expect(withPhone(item("pending"), "ann").state, "a first score makes it live").toBe("active");
    vi.unstubAllGlobals();
  });
  it("holds a just-saved one for a read that left before the save", async () => {
    const storage = memory();
    const s = saver(storage, "h2", saved);
    s.start();
    s.enter(cell, 54);
    await settle();
    expect(gamesWaiting("ann", storage)).toEqual([]);
    expect(onThisPhone("ann", "h2", storage)).toMatchObject([{ value: 54 }]);
    vi.useFakeTimers({ now: Date.now() + 11_000 });
    expect(onThisPhone("ann", "h2", storage)).toEqual([]);
    vi.useRealTimers();
  });
});

describe("the game closing with something still to send (P3-19)", () => {
  const finished = () => Promise.reject(Object.assign(new Error(SCORE_REFUSAL_WORD.finished), { data: { code: "FORBIDDEN" } }));
  const game = (status: "active" | "complete", correctionsOpen = false) =>
    ({ status, correctionsOpen, players: [{ id: "p" }], groups: [], matches: [], scores: [{ unitId: "p", label: "1", value: 9, at: "2026-12-30T10:00:00Z" }], holes: [], skins: [] }) as unknown as PlayedGame;

  it("waits for the answer, and says whether everything is saved", async () => {
    let answer!: () => void;
    const s = saver(memory(), "late1", (e) => new Promise((r) => (answer = () => r({ saved: true, value: e.value, at: new Date(e.at).toISOString() }))));
    s.start();
    expect(await s.allSaved(), "nothing to wait for").toBe(true);
    s.enter(cell, 14);
    const done = vi.fn();
    void s.allSaved().then(done);
    await settle();
    expect(done).not.toHaveBeenCalled();
    answer();
    await settle();
    expect(done).toHaveBeenCalledExactlyOnceWith(true);
  });
  it("sends what failed again, and says no while it still does", async () => {
    let up = false;
    const s = saver(memory(), "late2", (e) => (up ? saved(e) : offline()));
    s.start();
    s.enter(cell, 14);
    expect(await s.allSaved()).toBe(false);
    up = true;
    expect(await s.allSaved()).toBe(true);
  });
  it("tells one refused because the game is finished, doesn't show it, and forgets it once the game is opened again", async () => {
    const storage = memory();
    const s = saver(storage, "late3", finished);
    s.start();
    s.see(game("active"));
    s.enter(cell, 14);
    expect(s.show(game("active")).scores[0].value).toBe(14);
    expect(s.show(game("complete")).scores[0].value, "not in the result").toBe(9);
    expect(await s.allSaved()).toBe(false);
    s.see(game("complete"));
    expect(s.unsaved()).toMatchObject({ status: {}, refusals: {}, tooLate: [{ unitId: "p", label: "1", value: 14 }] });
    expect(s.show(game("complete")).scores[0].value).toBe(9);
    expect(gamesWaiting("ann", storage)).toEqual([]);
    s.see(game("complete", true));
    expect(s.unsaved().tooLate).toEqual([]);
  });
});

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __resetInvalidationCoalescer, COALESCE_WINDOW_MS } from "./invalidationCoalescer";
import { gameChange, gameListener, homeGameListener, signalListener, type GameCache } from "./liveUpdates";
import type { PlayedGame } from "./playedGame";

const game = {
  status: "active", scoringEnabled: true, correctionsOpen: false, startedAt: null,
  holes: [], skins: [],
  scores: [{ unitId: "ann", label: "1", value: 4 }, { unitId: "bob", label: "1", value: 5 }],
} as unknown as PlayedGame & { startedAt: string | null };
const AT = "2026-12-24T10:00:00.5+00:00";
const cell = (playerId: string | null, unit: string, value: number | null, playGroupId: string | null = null, at = AT) => ({ playerId, playGroupId, unit, value, at });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  __resetInvalidationCoalescer();
  vi.useRealTimers();
});

describe("a game's message", () => {
  it("sets, corrects and clears the cells it names, and no others", () => {
    const change = gameChange({ kind: "scores", cells: [cell("ann", "1", 3), cell("bob", "1", null), cell("ann", "2", 0), cell(null, "1", 6, "group")] })!;
    expect(change(game).scores).toEqual([
      { unitId: "ann", label: "1", value: 3, at: AT }, { unitId: "ann", label: "2", value: 0, at: AT }, { unitId: "group", label: "1", value: 6, at: AT },
    ]);
    expect(change(game).clears).toEqual([{ kind: "score", unitId: "bob", label: "1", at: AT }]);
    expect(game.scores).toHaveLength(2);
  });
  it("that is older than what is shown changes nothing, a clear included", () => {
    const [before, after] = ["2026-12-24T10:00:00+00:00", "2026-12-24T10:00:01+00:00"];
    const hear = (g: typeof game, ...c: Parameters<typeof cell>) => gameChange({ kind: "scores", cells: [cell(...c)] })!(g);
    const scored = hear(game, "ann", "1", 3);
    expect(hear(scored, "ann", "1", 9, null, before)).toEqual(scored);
    expect(hear(scored, "ann", "1", null, null, before)).toEqual(scored);
    const cleared = hear(scored, "ann", "1", null, null, after);
    expect(hear(cleared, "ann", "1", 3)).toEqual(cleared);
  });
  it("from before the game's reset doesn't draw a score again, and one from after it does", () => {
    const reset = { ...game, scores: [], clears: [{ kind: null, at: "2026-12-24T10:00:01.25+00:00" }] };
    const hear = (at: string) => gameChange({ kind: "scores", cells: [cell("ann", "1", 3, null, at)] })!(reset).scores;
    expect(hear(AT)).toEqual([]);
    expect(hear("2026-12-24T10:00:01.25+00:00")).toEqual([]);
    expect(hear("2026-12-24T10:00:02+00:00")).toHaveLength(1);
  });
  it("sets and clears who won a hole, of a match and of skins", () => {
    const outcome = (over: object) => ({ matchId: null, groupId: null, hole: 3, result: null, winnerId: null, at: AT, ...over });
    const hear = (g: typeof game, ...cells: object[]) => gameChange({ kind: "outcomes", cells })!(g);
    const won = hear(game, outcome({ matchId: "m", result: "side_a" }), outcome({ groupId: "g", result: "won", winnerId: "ann" }));
    expect(won).toMatchObject({ holes: [{ matchId: "m", hole: 3, result: "side_a", at: AT }], skins: [{ groupId: "g", hole: 3, result: "won", winnerId: "ann", at: AT }] });
    expect(won.scores).toHaveLength(2);
    const later = "2026-12-24T10:00:01+00:00";
    expect(hear(won, outcome({ matchId: "m", at: later }), outcome({ groupId: "g", at: later }))).toMatchObject({ holes: [], skins: [], clears: [{ kind: "hole" }, { kind: "skin" }] });
    expect(hear(won, outcome({ matchId: "m", result: "side_b", at: "2026-12-24T09:00:00+00:00" })).holes, "an older one").toEqual(won.holes);
  });
  it("says where the game is now", () => {
    const change = gameChange({ kind: "game", status: "complete", scoringEnabled: true, correctionsOpen: true, startedAt: "2026-12-24" })!;
    expect(change(game)).toMatchObject({ status: "complete", correctionsOpen: true, startedAt: "2026-12-24", scores: game.scores });
  });
  it("waits for the read when a correction opens or closes, whose scores may have gone back (P3-16)", () => {
    const says = (correctionsOpen: boolean) => gameChange({ kind: "game", status: "complete", scoringEnabled: true, correctionsOpen })!;
    const [finished, correcting] = [false, true].map((correctionsOpen) => ({ ...game, status: "complete" as const, correctionsOpen }));
    expect(says(false)(correcting)).toBe(correcting);
    expect(says(true)(finished)).toBe(finished);
    expect(says(false)(game), "finishing shows at once").toMatchObject({ status: "complete", correctionsOpen: false });
  });
  it.each([["refetch", null], ["outcomes", undefined], ["outcomes", null], ["results", undefined], ["config", undefined], ["something new", undefined], ["scores", null]])("%s only says to look again", (kind, cells) => {
    expect(gameChange({ kind, cells })).toBeNull();
  });
});

describe("a game on screen", () => {
  const cache = (fetching = false) => ({ update: vi.fn(), fetching: () => fetching, refetch: vi.fn() }) satisfies GameCache;
  const SCORES = { kind: "scores", cells: [cell("ann", "1", 3)] };
  const settle = () => vi.advanceTimersByTime(COALESCE_WINDOW_MS);

  it("takes scores from the message and reads nothing", () => {
    const c = cache();
    gameListener("g", c).onMessage(SCORES);
    settle();
    expect([c.update.mock.calls.length, c.refetch.mock.calls.length]).toEqual([1, 0]);
  });
  it("reads again when a score arrives during a read, which may have missed it", () => {
    const c = cache(true);
    gameListener("g", c).onMessage(SCORES);
    settle();
    expect(c.refetch, "not until that read is in").not.toHaveBeenCalled();
    c.fetching = () => false;
    settle();
    expect([c.update.mock.calls.length, c.refetch.mock.calls.length]).toEqual([1, 1]);
  });
  it("reads once for everything a finish sends", () => {
    const c = cache();
    const l = gameListener("g", c);
    for (const kind of ["results", "matches", "config"]) l.onMessage({ kind });
    l.onMessage({ kind: "game", status: "complete" });
    settle();
    expect(c.refetch).toHaveBeenCalledOnce();
  });
  it("reads at once on waking, and just after joining", () => {
    const c = cache();
    const l = gameListener("g", c);
    l.onCatchUp("woke");
    expect(c.refetch).toHaveBeenCalledTimes(1);
    l.onCatchUp("joined");
    expect(c.refetch, "the first read isn't interrupted").toHaveBeenCalledTimes(1);
    settle();
    expect(c.refetch).toHaveBeenCalledTimes(2);
  });
});

it("a change during the first, slow read is on screen in the end", async () => {
  const queries = new QueryClient();
  const queryKey = ["game"];
  let stored = 4;
  const read = vi.fn(async () => {
    const answer = stored; // answered before the change, and slow to arrive
    await new Promise((r) => setTimeout(r, 3 * COALESCE_WINDOW_MS));
    return answer;
  });
  const stop = new QueryObserver(queries, { queryKey, queryFn: read, staleTime: Infinity }).subscribe(() => {});
  const l = gameListener("g", {
    update: () => {},
    fetching: () => queries.isFetching({ queryKey }) > 0,
    refetch: () => void queries.invalidateQueries({ queryKey }),
  });
  stored = 5;
  l.onCatchUp("joined");
  await vi.advanceTimersByTimeAsync(10 * COALESCE_WINDOW_MS);
  expect(queries.getQueryData(queryKey)).toBe(5);
  expect(read).toHaveBeenCalledTimes(2);
  stop();
  queries.clear();
});

it("a signal is looked at once by name, and joining looks at everything", () => {
  const refetch = vi.fn();
  const l = signalListener("crew:1", refetch);
  for (let i = 0; i < 5; i++) l.onMessage({ kind: "people" });
  l.onMessage({ kind: "game_added" });
  l.onCatchUp("joined");
  vi.advanceTimersByTime(COALESCE_WINDOW_MS);
  expect(refetch.mock.calls).toEqual([["people"], ["game_added"], [null]]);
});

describe("a finished game on Home", () => {
  const status = (status: string, correctionsOpen: boolean) => ({ kind: "game", status, correctionsOpen });
  const listening = (over: { has?: boolean; fetching?: boolean } = {}) => {
    const [update, lookSoon, correcting] = [vi.fn(), vi.fn(), vi.fn()];
    const l = homeGameListener(update, lookSoon, { has: () => over.has ?? true, fetching: () => over.fetching ?? false, correcting });
    return { l, update, lookSoon, correcting };
  };
  it("opens and closes from the message, and nothing it's told reads Home", () => {
    const { l, update, lookSoon, correcting } = listening();
    l.onMessage(status("complete", true));
    l.onMessage({ kind: "scores", cells: [cell("ann", "1", 3)] });
    // A Cancel in golf, which puts back too many holes to list.
    l.onMessage({ kind: "outcomes" });
    l.onMessage(status("complete", false));
    l.onCatchUp("joined");
    expect(correcting.mock.calls).toEqual([[true], [false]]);
    expect(update).not.toHaveBeenCalled();
    expect(lookSoon).not.toHaveBeenCalled();
  });
  it("is followed by another read when one is on its way, which may have the old row", () => {
    const { l, lookSoon } = listening({ fetching: true });
    l.onMessage(status("complete", true));
    expect(lookSoon).toHaveBeenCalledTimes(1);
  });
  it("still reads Home when a game that was on finishes", () => {
    const { l, lookSoon, correcting } = listening({ has: false });
    l.onMessage(status("complete", false));
    expect(lookSoon).toHaveBeenCalledTimes(1);
    expect(correcting).not.toHaveBeenCalled();
  });
});

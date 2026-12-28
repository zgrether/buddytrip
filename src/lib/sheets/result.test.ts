import { describe, expect, it } from "vitest";
import type { GameScore } from "@/lib/playedGame";
import { rulesFor, rulesOf, sheetById, SHEETS, type SheetDefinition } from "./library";
import { sheetState, START_LABEL } from "./result";

/** Each row is a round, a score for each player in seat order; null is a blank. */
const play = (rows: (number | null)[][], start: Record<string, number> = {}): GameScore[] => [
  ...Object.entries(start).map(([unitId, value]) => ({ unitId, label: START_LABEL, value })),
  ...rows.flatMap((row, r) => row.flatMap((value, i) => (value === null ? [] : [{ unitId: "abcd"[i], label: String(r + 1), value }]))),
];
const units = (n: number) => [..."abcd"].slice(0, n);

/**
 * Ten games that need properties and nothing else, to prove the framework holds them (D51). Not in the app, and
 * their rules aren't checked against rulebooks. `before` isn't over yet; `after` is.
 */
interface Example {
  rules: SheetDefinition["rules"];
  before: (number | null)[][];
  after: (number | null)[][];
  wins: string[];
}
const EXAMPLES: Record<string, Example> = {
  "Rummy 500": {
    rules: { endsWhen: "total", endsAt: 500, step: 5, roundWord: "Hand" },
    before: [[300, 250], [210, null]],
    after: [[300, 250], [210, 265]],
    wins: ["b"],
  },
  Cribbage: {
    rules: { endsWhen: "total", endsAt: 121, endsHow: "at_once", negatives: false, roundWord: "Hand", players: { least: 2, most: 4 } },
    before: [[60, 70], [60, 45]],
    after: [[60, 70], [60, 45], [1, null]],
    wins: ["a"],
  },
  "Golf (cards)": {
    rules: { endsWhen: "rounds", endsAt: 9, wins: "lowest" },
    before: [...Array(8).fill([5, 6]), [9, null]],
    after: [...Array(8).fill([5, 6]), [9, 0]],
    wins: ["b"],
  },
  Rook: {
    rules: { sides: "partners", endsWhen: "total", endsAt: 300, step: 5, roundWord: "Hand", ties: "play_on" },
    before: [[150, 150], [150, 150]],
    after: [[150, 150], [150, 150], [-40, 100]],
    wins: ["b"],
  },
  Farkle: {
    rules: { endsWhen: "total", endsAt: 10_000, endsHow: "one_more_turn", step: 50, negatives: false, roundWord: "Turn" },
    before: [[5000, 6000, 4000], [4000, 4500, 6100]],
    after: [[5000, 6000, 4000], [4000, 4500, 6100], [1600, null, null]],
    wins: ["a"],
  },
  Cornhole: {
    rules: { sides: "either", endsWhen: "total", endsAt: 21, roundWord: "End", negatives: false },
    before: [[12, 0], [0, 9], [9, null]],
    after: [[12, 0], [0, 9], [9, 0]],
    wins: ["a"],
  },
  "Ping pong": {
    rules: { endsWhen: "total", endsAt: 11, endsHow: "at_once", winBy: 2, negatives: false },
    before: [[10, 10], [1, null]],
    after: [[10, 10], [1, null], [1, null]],
    wins: ["a"],
  },
  "Darts 501": {
    rules: { startsAt: 501, counts: "down", endsWhen: "total", endsAt: 0, endsHow: "at_once", landing: "exact", wins: "lowest", roundWord: "Turn", negatives: false },
    before: [[180, 180], [180, 180], [121, 142]],
    after: [[180, 180], [180, 180], [121, 142], [20, null]],
    wins: ["a"],
  },
  Scrabble: {
    rules: { roundWord: "Turn", players: { least: 2, most: 4 } },
    before: [[22, 14, 30], [18, 41, 8]],
    after: [],
    wins: ["b"],
  },
  "A blank sheet": {
    rules: {},
    before: [[10, -5, 7], [3, 25, null]],
    after: [],
    wins: ["b"],
  },
};

describe.each(Object.entries(EXAMPLES))("%s", (_, { rules, before, after, wins }) => {
  const at = (rows: (number | null)[][]) => sheetState(rulesFor({ rules }), units(rows[0].length), play(rows));
  it("ends when its rules say so, and the right one wins", () => {
    expect(at(before).over).toBe(false);
    // Someone says when: it never ends by itself.
    const end = after.length ? at(after) : at(before);
    expect(end.over).toBe(after.length > 0);
    expect(end.places.filter((p) => p.place === 1).map((p) => p.unitId)).toEqual(wins);
  });
});

describe("a sheet's state", () => {
  const plain = rulesFor({ rules: {} });
  const state = (rows: (number | null)[][], n = 3, start = {}, rules = {}) => sheetState(rulesFor({ rules }), units(n), play(rows, start));

  it("shares a place between equal totals and skips the next", () => {
    expect(state([[5, 9, 9]]).places.map((p) => [p.unitId, p.place])).toEqual([["b", 1], ["c", 1], ["a", 3]]);
    expect(state([[5, 9, 9]], 3, {}, { wins: "lowest" }).places.map((p) => [p.unitId, p.place])).toEqual([["a", 1], ["b", 2], ["c", 2]]);
  });
  it("counts a blank as 0, and gives no place to someone with no score", () => {
    const s = state([[5, null, null], [null, -3, null]]);
    expect(s.totals).toEqual({ a: 5, b: -3, c: 0 });
    expect(s.places.map((p) => p.unitId)).toEqual(["a", "b"]);
    expect(state([[0, null, null]]).places, "0 is a score").toHaveLength(1);
  });
  it("ranks someone by their starting number, which is a score and not a round (#1822)", () => {
    const s = state([[5, 6], [7, 8]], 3, { c: 50 });
    expect(s).toMatchObject({ rounds: 2, totals: { c: 50 } });
    expect(s.places.map((p) => p.unitId)).toEqual(["c", "b", "a"]);
    expect(state([[5, 6], [7, 8, 1]], 3, { c: 50 }).places[0]).toEqual({ unitId: "c", total: 51, place: 1 });
    expect(state([], 2, { a: 0 }), "0 is a score here too, once it's saved").toMatchObject({ rounds: 0, places: [{ unitId: "a", total: 0, place: 1 }] });
  });
  it("doesn't rank a late joiner at 0, who has nothing saved", () => {
    expect(state([[5, 6]], 3).places.map((p) => p.unitId)).toEqual(["b", "a"]);
  });
  it("has the game that was wrong: 75 to start and no rounds, against 5 and 49 (#1822)", () => {
    const places = (wins: string) => state([[null, 5], [null, 49]], 2, { a: 75 }, { wins }).places;
    expect(places("highest")).toEqual([{ unitId: "a", total: 75, place: 1 }, { unitId: "b", total: 54, place: 2 }]);
    expect(places("lowest")).toEqual([{ unitId: "b", total: 54, place: 1 }, { unitId: "a", total: 75, place: 2 }]);
  });
  it("counts a starting number when a game has to be won by two, or can't end tied", () => {
    const ends = (start: number, over: object) => state([[10], [1]], 2, { b: start }, { endsWhen: "total", endsAt: 11, endsHow: "at_once", ...over }).over;
    expect([ends(9, { winBy: 2 }), ends(10, { winBy: 2 })]).toEqual([true, false]);
    expect([ends(10, { ties: "play_on" }), ends(11, { ties: "play_on" })]).toEqual([true, false]);
  });
  it("reads rounds by number, so the tenth comes after the ninth, and an emptied one still counts", () => {
    const rows = Array.from({ length: 10 }, () => [1]);
    expect(state(rows, 1)).toMatchObject({ rounds: 10, totals: { a: 10 } });
    expect(state([[1], [null], [1]], 1).rounds).toBe(3);
  });
  it("leaves out someone who isn't in the game, and a label it doesn't know", () => {
    expect(sheetState(plain, ["a"], [{ unitId: "z", label: "1", value: 9 }, { unitId: "a", label: "R 1", value: 9 }])).toEqual({ rounds: 0, totals: { a: 0 }, places: [], over: false });
  });
  it("ends on the lowest total when the lowest wins, whoever reached the end", () => {
    const s = state([[60, 10, 30], [45, 20, 5]], 3, {}, { endsWhen: "total", endsAt: 100, wins: "lowest" });
    expect(s.over).toBe(true);
    expect(s.places[0].unitId).toBe("b");
  });
  it("doesn't count a turn that goes past an exact end", () => {
    const s = state([[41, 10], [60, 10]], 2, {}, { startsAt: 100, counts: "down", endsWhen: "total", endsAt: 0, landing: "exact", wins: "lowest", endsHow: "at_once" });
    expect(s).toMatchObject({ over: false, totals: { a: 59, b: 80 } });
  });
  it("gives everyone after the first to reach the end the rest of that round, and everyone before one more", () => {
    const rules = { endsWhen: "total", endsAt: 100, endsHow: "one_more_turn" };
    expect(state([[10, 100, null]], 3, {}, rules).over).toBe(false);
    expect(state([[10, 100, 5]], 3, {}, rules).over, "the first player still has a turn").toBe(false);
    expect(state([[10, 100, 5], [95, null, null]], 3, {}, rules)).toMatchObject({ over: true, places: [{ unitId: "a" }, { unitId: "b" }, { unitId: "c" }] });
  });
});

describe("the library", () => {
  it("has a name for each stored id, once", () => {
    expect(SHEETS.map((s) => s.id)).toEqual(["blank_sheet"]);
    expect(new Set(SHEETS.map((s) => s.id)).size).toBe(SHEETS.length);
    expect(sheetById("from_a_newer_version")).toBeUndefined();
  });
  it("leaves a game the rules it started with", () => {
    expect(rulesOf({ rules: { wins: "lowest" } })).toMatchObject({ wins: "lowest", roundWord: "Round" });
    expect(rulesOf({})).toEqual(rulesFor({ rules: {} }));
  });
});

import { describe, expect, it } from "vitest";
import { cellAfter, correctionAfter, whereNext } from "./cells";
import { entryOf, press, sumText, valueOf, type KeypadKey, type Typed } from "./typing";

type Typing = Exclude<KeypadKey, "=" | "next">;
const keys = (all: string, held: number | null = null) => (all.split(" ") as Typing[]).reduce<Typed>((t, k) => press(t, k, held), null);

describe("the keypad", () => {
  it.each([
    ["4 5", 45], ["0 5", 5], ["- 2 0", -20], ["1 0 + 1 0 + 5", 25], ["5 0 - 1 5", 35], ["1 0 +", 10], ["1 0 + - 3", 7], ["-", null], ["- 0 4", -4],
  ])("%s is %s", (all, value) => expect(valueOf(keys(all))).toBe(value));

  it("counts along by ones, from what the cell holds, and adds one to a sum", () => {
    expect(valueOf(keys("+1 +1 +1"))).toBe(3);
    expect(valueOf(keys("-1"))).toBe(-1);
    expect(valueOf(keys("+1", 12))).toBe(13);
    expect(valueOf(keys("- 5 +1")), "a negative number isn't a sum").toBe(-4);
    expect(keys("1 0 + 5 +1")).toBe("10+5+1");
    expect(keys("1 0 + +1")).toBe("10+1");
  });
  it("replaces what the cell holds with a number, and adds to it with +", () => {
    expect(valueOf(keys("7", 45))).toBe(7);
    expect(valueOf(keys("+ 5", 45))).toBe(50);
    expect(valueOf(keys("- 5", 45))).toBe(-5);
  });
  it("shows a sum from its first sign", () => {
    expect(["4 5", "- 5", "1 0 +", "1 0 + 5 - 3"].map((k) => sumText(keys(k)))).toEqual([null, null, "10 +", "10 + 5 \u2212 3"]);
  });
  it("deletes the last character shown, however it got there", () => {
    const from = (all: string, held?: number) => [1, 2, 3].map((n) => keys([all, ...Array(n).fill("back")].join(" ").trim(), held));
    expect(from("1 0 + 1 5")).toEqual(["10+1", "10+", "10"]);
    expect(from("1 2 +1")).toEqual(["1", "", ""]);
    expect(keys("1 0 + 5 +1 back")).toBe("10+5+");
    expect(keys("back", 125)).toBe("12");
    expect(keys("back 9", 125), "typing carries on").toBe("129");
    expect(keys("back back", -5)).toBe("");
    expect(keys("back")).toBeNull();
  });
  it("empties the cell only when every character is gone", () => {
    expect(entryOf(keys("back back back", 125))).toBeNull();
    expect(entryOf(keys("back back", 125))).toBe(1);
    expect(entryOf(null)).toBeUndefined();
    expect(entryOf(keys("-", 125)), "a lone sign is ignored").toBeUndefined();
    expect(entryOf(keys("- +", 125))).toBeUndefined();
  });
  it("won't type past what a score can be", () => {
    expect(valueOf(keys("9 9 9 9 9 9"))).toBe(99_999);
    expect(valueOf(keys("9 9 9 9 9 +1"))).toBe(99_999);
  });
});

describe("the next cell", () => {
  const units = ["a", "b", "c"];
  const scored = (...cells: string[]) => cells.map((c) => ({ unitId: c[0], label: c.slice(1), value: 5 }));
  it("opens where play is", () => {
    expect(whereNext(units, [], 0)).toEqual({ unitId: "a", round: 1 });
    expect(whereNext(units, scored("a1", "b1"), 1)).toEqual({ unitId: "c", round: 1 });
    expect(whereNext(units, scored("a1", "b1", "c1"), 1)).toEqual({ unitId: "a", round: 2 });
    expect(whereNext(units, scored("b1"), 1), "someone sat out").toEqual({ unitId: "c", round: 1 });
    expect(whereNext([], [], 0)).toBeNull();
  });
  it("walks the row, then starts the next", () => {
    expect(cellAfter({ unitId: "a", round: 1 }, units, scored("a1"), 1)).toEqual({ unitId: "b", round: 1 });
    expect(cellAfter({ unitId: "c", round: 1 }, units, scored("a1", "b1", "c1"), 1)).toEqual({ unitId: "a", round: 2 });
  });
  it("skips an empty cell, and never past the empty round", () => {
    expect(cellAfter({ unitId: "b", round: 1 }, units, scored("a1"), 1)).toEqual({ unitId: "c", round: 1 });
    expect(cellAfter({ unitId: "c", round: 1 }, units, scored("a1"), 1)).toEqual({ unitId: "a", round: 2 });
    expect(cellAfter({ unitId: "c", round: 2 }, units, scored("a1"), 1)).toEqual({ unitId: "a", round: 2 });
  });
  it("goes back to where play is after any score is edited", () => {
    const scores = scored("a1", "b1", "c1", "a2", "b2");
    for (const unitId of units) expect(cellAfter({ unitId, round: 1 }, units, scores, 2)).toEqual({ unitId: "c", round: 2 });
    expect(cellAfter({ unitId: "a", round: 2 }, units, scores, 2)).toEqual({ unitId: "c", round: 2 });
    expect(cellAfter({ unitId: "a", round: 1 }, units, scored("a1", "c1"), 1), "past someone who sat out").toEqual({ unitId: "a", round: 2 });
  });
  it("goes back to where play is from a starting number, even before the first round", () => {
    expect(cellAfter({ unitId: "b", round: 0 }, units, scored("a1"), 1)).toEqual({ unitId: "b", round: 1 });
    expect(cellAfter({ unitId: "b", round: 0 }, units, [], 0)).toEqual({ unitId: "a", round: 1 });
  });
  it("goes score by score through a finished game, and stops at the last", () => {
    const walk = [{ unitId: "a", round: 1 }];
    for (let i = 0; i < 7; i++) walk.push(correctionAfter(walk.at(-1)!, units, 2));
    expect(walk.map((c) => c.unitId + c.round)).toEqual(["a1", "b1", "c1", "a2", "b2", "c2", "c2", "c2"]);
  });
});

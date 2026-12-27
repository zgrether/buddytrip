import { describe, expect, it } from "vitest";
import { holeInPlay, nextEmpty, pressGolf, type GolfKey } from "./golfEntry";

const typed = (...keys: Exclude<GolfKey, "next">[]) => keys.reduce<number | null>(pressGolf, null);

describe("golf's keypad", () => {
  it("takes a score in one tap, and the next digit replaces it", () => {
    expect(typed("4")).toBe(4);
    expect(typed("4", "5")).toBe(5);
  });
  it("10+ is ten, then one more each time", () => {
    expect(typed("10+")).toBe(10);
    expect(typed("4", "10+")).toBe(10);
    expect(typed("10+", "10+", "10+")).toBe(12);
  });
  it("+1 and \u22121 move the score, and never below 1", () => {
    expect(typed("5", "+1")).toBe(6);
    expect(typed("1", "-1")).toBe(1);
    expect(typed("+1")).toBe(1);
    expect(typed("-1")).toBeNull();
  });
  it("\u232b empties the box, a two-digit score too", () => {
    expect(typed("10+", "10+", "back")).toBeNull();
  });
  it("stops at 99", () => {
    expect(pressGolf(99, "10+")).toBe(99);
    expect(pressGolf(99, "+1")).toBe(99);
  });
});

describe("what comes next", () => {
  const units = ["1", "2", "3"].map((label) => ({ label }));
  it("is the next player with nothing on the hole, round to the first", () => {
    const values = { a: {}, b: { "1": 4 }, c: {} };
    expect(nextEmpty(["a", "b", "c"], values, "1", "a")).toBe("c");
    expect(nextEmpty(["a", "b", "c"], values, "1", "c")).toBe("a");
    expect(nextEmpty(["b"], values, "1", "b")).toBeNull();
  });
  it("opens on the hole being played", () => {
    expect(holeInPlay(units, ["a", "b"], { a: {}, b: {} })).toBe(0);
    expect(holeInPlay(units, ["a", "b"], { a: { "1": 4 }, b: {} })).toBe(0);
    expect(holeInPlay(units, ["a", "b"], { a: { "1": 4 }, b: { "1": 5 } })).toBe(1);
    expect(holeInPlay(units, ["a"], { a: { "2": 4 } }), "started on the second").toBe(2);
    expect(holeInPlay(units, ["a"], { a: { "3": 4 } }), "stays on the last").toBe(2);
  });
});

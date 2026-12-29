import { describe, expect, it } from "vitest";
import { goesRound, holeAfter, holeInPlay, nextEmpty, nextFixed, pressGolf, type GolfKey } from "./golfEntry";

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
  it("is the next player with nothing on the hole, round to the first", () => {
    const values = { a: {}, b: { "1": 4 }, c: {} };
    expect(nextEmpty(["a", "b", "c"], values, "1", "a")).toBe("c");
    expect(nextEmpty(["a", "b", "c"], values, "1", "c")).toBe("a");
    expect(nextEmpty(["b"], values, "1", "b")).toBeNull();
  });

  /** Scores in the order they were entered, a minute apart: "a10" is a's on hole 10. */
  const played = (count: number, ...entries: string[]) => {
    const holes = Array.from({ length: count }, (_, i) => ({ label: String(i + 1) }));
    const values: Record<string, Record<string, number>> = { a: {}, b: {} };
    const scores = entries.map((e, i) => {
      values[e[0]][e.slice(1)] = 4;
      return { label: e.slice(1), value: 4, at: new Date(Date.UTC(2026, 11, 28, 9, i)).toISOString() };
    });
    return [holes, ["a", "b"], values, scores] as const;
  };
  const both = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => [`a${from + i}`, `b${from + i}`]).flat();
  const hole = (...entries: string[]) => holeInPlay(...played(18, ...entries)) + 1;

  it("opens on the hole being played", () => {
    expect(hole()).toBe(1);
    expect(hole("a1")).toBe(1);
    expect(hole(...both(1, 1))).toBe(2);
    expect(hole(...both(1, 18)), "stays on the last").toBe(18);
    expect(hole(...both(1, 4), "a5", ...both(6, 18)), "someone missing on 5").toBe(18);
    expect(hole(...both(1, 4), ...both(6, 18)), "5 skipped").toBe(18);
  });
  it("after a hole is the next one, or the hole in play when an old score was fixed", () => {
    const after = (at: number, fixing: boolean, ...entries: string[]) => {
      const to = holeAfter(...played(18, ...entries), at - 1, fixing);
      return to === null ? null : to + 1;
    };
    expect(after(7, false, ...both(1, 7))).toBe(8);
    expect(after(3, true, ...both(1, 7))).toBe(8);
    expect(after(3, true, ...both(1, 7), "a8")).toBe(8);
    expect(after(3, true, ...both(1, 3), "a4", ...both(5, 7)), "past a gap on 4").toBe(8);
    expect(after(3, false, ...both(1, 7)), "a gap filled, and 4 is full").toBe(8);
    expect(after(18, false, ...both(10, 18)), "started on 10").toBe(1);
    expect(after(9, false, ...both(10, 18), "a5", ...both(1, 4), ...both(6, 9)), "every hole reached, and b missing on 5").toBe(5);
    expect(after(18, false, ...both(1, 18)), "the last hole of all").toBeNull();
  });
  it("putting an old score right goes on through the hole, and in a correction through the holes (P2-24)", () => {
    const after = (from: string, at: number, correcting: boolean, ...entries: string[]) => {
      const [units, players, values] = played(18, ...entries);
      const to = nextFixed(units, players, values, at - 1, from, correcting);
      return to && `${to.id}${to.at + 1}`;
    };
    const all = both(1, 18);
    expect(after("a", 14, true, ...all)).toBe("b14");
    expect(after("b", 14, true, ...all)).toBe("a15");
    expect(after("b", 14, true, ...both(1, 14)), "a hole nobody played").toBe("a15");
    expect(after("b", 14, true, ...both(1, 13), "a14"), "an empty box stays").toBe("b14");
    expect(after("b", 18, true, ...all), "the last of all").toBeNull();
    expect(after("a", 14, false, ...all)).toBe("b14");
    expect(after("b", 14, false, ...all)).toBeNull();
    expect(after("b", 14, false, ...both(1, 13), "b14"), "played on after a match was won").toBe("a14");
  });
  it("a round that starts on 10 goes on from 1 after 18", () => {
    expect(hole(...both(10, 12))).toBe(13);
    expect(hole(...both(10, 17), "a18")).toBe(18);
    expect(hole(...both(10, 18))).toBe(1);
    expect(hole(...both(10, 18), "a1")).toBe(1);
    expect(hole(...both(10, 18), ...both(1, 1))).toBe(2);
    expect(hole(...both(10, 18), ...both(1, 8), "a9"), "the last hole they play").toBe(9);
    expect(hole(...both(10, 18), ...both(1, 9)), "all in").toBe(18);
  });
  it("knows one from the other with scores not sent yet, which have no time", () => {
    const [holes, players, values, scores] = played(18, ...both(10, 18), ...both(1, 1));
    expect(holeInPlay(holes, players, values, scores.map((s) => (s.label === "1" ? { ...s, at: undefined } : s)))).toBe(1);
  });
  it("shows a way on after 18 only while a round that began later has holes nobody has played", () => {
    expect(goesRound(...played(18, ...both(10, 18)))).toBe(true);
    expect(goesRound(...played(18, ...both(10, 18), ...both(1, 9)))).toBe(false);
    expect(goesRound(...played(18, ...both(1, 18)))).toBe(false);
    expect(goesRound(...played(18, ...both(1, 4), ...both(6, 18))), "began on 1").toBe(false);
  });
});

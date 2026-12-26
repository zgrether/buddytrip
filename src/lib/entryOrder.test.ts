import { describe, expect, it } from "vitest";
import { createPhoneClock, withEntries, type Held } from "./entryOrder";
import type { PlayedGame } from "./playedGame";

const at = (s: number) => new Date(Date.UTC(2026, 11, 24, 10, 0, s)).toISOString();
const ms = (s: number) => Date.parse(at(s));

describe("a phone's clock", () => {
  it("follows the server's, whatever the phone's own says", () => {
    let phone = ms(0) + 600_000;
    const clock = createPhoneClock(() => phone);
    clock.sync(at(0));
    phone += 5000;
    expect(clock.stamp()).toBe(ms(5));
    clock.sync(at(-60)); // an old answer, read from the cache
    phone += 1000;
    expect(clock.stamp()).toBe(ms(6));
  });
  it("never gives two taps one time, and a tap on something seen is later than it", () => {
    const clock = createPhoneClock(() => ms(0));
    expect([clock.stamp(), clock.stamp(), clock.stamp(ms(9)), clock.stamp()]).toEqual([ms(0), ms(0) + 1, ms(9) + 1, ms(9) + 2]);
  });
  it("goes back when the server says it was ahead", () => {
    const clock = createPhoneClock(() => ms(300));
    clock.stamp();
    clock.correct(at(0));
    expect([clock.stamp(), clock.stamp()]).toEqual([ms(0), ms(0) + 1]);
  });
});

describe("this phone's entries over the server's", () => {
  const game = {
    scores: [{ unitId: "ann", label: "1", value: 4, at: at(10) }, { unitId: "old", label: "1", value: 9 }],
    holes: [{ matchId: "m", hole: 1, result: "side_a", at: at(10) }],
    skins: [{ groupId: "g", hole: 1, result: "tied", winnerId: null, at: at(10) }],
    clears: [{ kind: "score", unitId: "bob", label: "1", at: at(10) }],
  } as unknown as PlayedGame;
  const mine = (s: number): Held[] => [
    { kind: "score", unitId: "ann", label: "1", value: 5, at: ms(s) },
    { kind: "score", unitId: "bob", label: "1", value: 6, at: ms(s) },
    { kind: "hole", unitId: "m", label: "1", value: null, at: ms(s) },
    { kind: "skin", unitId: "g", label: "1", value: { result: "won", winnerId: "ann" }, at: ms(s) },
  ];
  it("show where they are newer, and not where they are older", () => {
    const over = withEntries(game, mine(11));
    expect(over).toMatchObject({ holes: [], skins: [{ result: "won", winnerId: "ann" }], clears: [{ kind: "hole", unitId: "m" }] });
    expect(over.scores.map((s) => [s.unitId, s.value])).toEqual([["bob", 6], ["ann", 5], ["old", 9]]);
    const under = withEntries(game, mine(9));
    expect(under.scores.map((s) => s.value)).toEqual([4, 9]);
    expect(under).toMatchObject({ holes: game.holes, skins: game.skins, clears: game.clears });
  });
  it("don't come back after a reset, the server's or this phone's own", () => {
    expect(withEntries({ ...game, scores: [], clears: [{ kind: null, at: at(12) }] }, mine(11)).scores).toEqual([]);
    expect(withEntries(game, mine(11), ms(12))).toMatchObject({ scores: [], holes: [], skins: [], clears: [{ kind: null, at: at(12) }] });
    expect(withEntries(game, mine(13), ms(12)).scores).toHaveLength(2);
  });
});

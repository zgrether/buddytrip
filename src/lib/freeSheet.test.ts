import { describe, expect, it } from "vitest";
import { freeGame, freeSheet, goOnWith, withFreeScore, type FreeSheet } from "./freeSheet";
import { sheetState, sheetUnits } from "./sheets/result";
import { rulesOf } from "./sheets/library";
import { addName, newDraft, togglePick } from "./startDraft";

const ids = (word: string) => {
  let n = 0;
  return () => `${word}${++n}`;
};
const AT = "2026-12-28T20:00:00.000Z";
const started = () => {
  let d = newDraft("g", null);
  for (const n of ["Ann", "Bob", "Cat"]) d = addName(d, n, n);
  return freeSheet({ ...togglePick(d, "Bob"), title: " Darts " }, ids("seat"));
};

describe("the free sheet", () => {
  it("seats who was picked, under ids of their own", () => {
    expect(started()).toEqual({ gameId: "g", title: "Darts", players: [{ id: "seat1", name: "Ann" }, { id: "seat2", name: "Cat" }], scores: [] });
  });
  it("holds one score a cell, the newest, and none once it's cleared", () => {
    let s = withFreeScore(started(), { unitId: "seat1", round: 1 }, 5, AT);
    s = withFreeScore(s, { unitId: "seat2", round: 1 }, 9, AT);
    s = withFreeScore(s, { unitId: "seat1", round: 1 }, 7, "2026-12-28T20:01:00.000Z");
    expect(s.scores).toEqual([{ playerId: "seat2", label: "1", value: 9, enteredAt: AT }, { playerId: "seat1", label: "1", value: 7, enteredAt: "2026-12-28T20:01:00.000Z" }]);
    const game = freeGame(s);
    const rules = rulesOf(game.config);
    expect(sheetState(rules, sheetUnits(rules, game), game.scores).totals).toEqual({ seat1: 7, seat2: 9 });
    expect(withFreeScore(s, { unitId: "seat1", round: 1 }, null, AT).scores).toHaveLength(1);
  });
  it("goes on as a game of its own once it was sent, and is left alone before that", () => {
    const s = withFreeScore(started(), { unitId: "seat2", round: 1 }, 9, AT);
    expect(goOnWith(s, ids("new"))).toBe(s);
    const sent: FreeSheet = { ...s, answer: { me: "seat1" } };
    expect(goOnWith(sent, ids("new"))).toEqual({
      gameId: "new3", title: "Darts", players: [{ id: "new1", name: "Ann" }, { id: "new2", name: "Cat" }], scores: [{ playerId: "new2", label: "1", value: 9, enteredAt: AT }],
    });
  });
});

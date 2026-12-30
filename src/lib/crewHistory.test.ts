import { describe, expect, it } from "vitest";
import { inColumns, rowLine, spokenLine, type CrewGame } from "./crewHistory";

const player = (name: string, over: Partial<CrewGame["players"][number]> = {}) => ({ id: `seat-${name}`, personId: name, name, score: null, placed: true, first: false, ...over });
const game = (over: Partial<CrewGame>): CrewGame => ({ id: "g", title: null, at: "2026-10-05T12:00:00Z", gameTypeId: "gtt_generic_card", sheet: "blank_sheet", course: null, holes: null, winners: [], tied: false, margin: null, correctionsOpen: false, players: [], ...over });
const people = [{ id: "Zach" }, { id: "Mom" }, { id: "Dad" }];
const now = new Date("2026-12-29T12:00:00Z");
const shown = (g: CrewGame) => {
  const { cells, line } = inColumns(g, people, now);
  return [line, ...cells.map((c) => c && (c.won ? `[${c.text}]` : c.text))];
};

describe("a crew's History", () => {
  it("has a sheet's scores, gold for whoever won, and nothing for who didn't play", () => {
    const g = game({ winners: ["Mom"], players: [player("Zach", { score: "61" }), player("Mom", { score: "23", first: true })] });
    expect(shown(g)).toEqual(["Oct 5", "61", "[23]", null]);
    expect(rowLine(g)).toBe("Mom won");
  });
  it("names no winner of a round of stroke play, first or not, in a column or not", () => {
    const g = game({ gameTypeId: "gtt_stroke_play", sheet: null, holes: 18, winners: ["Zach", "Steve"], tied: true, players: [player("Zach", { score: "72", first: true }), player("Steve", { personId: null, score: "72", first: true }), player("Dad", { placed: false })] });
    expect(shown(g)).toEqual(["Oct 5", "72", null, "\u2013"]);
    expect(rowLine(g)).toBe("18 holes \u00b7 Zach, Steve, Dad");
  });
  it("says what a match was won by, and when it was tied", () => {
    const players = [player("Zach", { first: true }), player("Mom", { first: true }), player("Dad")];
    const g = game({ gameTypeId: "gtt_match_play", sheet: null, margin: "3&2", winners: ["Zach", "Mom"], players });
    expect(shown(g)).toEqual(["Oct 5", "[3&2]", "[3&2]", "\u2013"]);
    expect(rowLine(g)).toBe("Zach and Mom won 3&2");
    expect(shown({ ...g, margin: null, tied: true, players: [players[0], player("Dad", { first: true })] })).toEqual(["Oct 5", "[Tied]", null, "[Tied]"]);
  });
  it("says who won when they have no column: a guest as one, and someone who left by name", () => {
    const g = game({ winners: ["Steve"], players: [player("Zach", { score: "104" }), player("Steve", { personId: null, score: "121", first: true })] });
    expect(shown(g)).toEqual(["Guest Steve won\u00a0\u00b7 Oct 5", "104", null, null]);
    expect(shown({ ...g, winners: ["Mom", "Steve"], tied: true, players: [player("Mom", { score: "121", first: true }), g.players[1]] })[0]).toBe("Mom and Guest Steve tied\u00a0\u00b7 Oct 5");
    expect(shown({ ...g, players: [g.players[0], { ...g.players[1], personId: "gone" }] })[0]).toBe("Steve won\u00a0\u00b7 Oct 5");
  });
  it("names nobody while it's open for corrections, and a round keeps its holes and players", () => {
    const g = game({ winners: ["Steve"], players: [player("Zach", { score: "104" }), player("Steve", { personId: null, score: "121", first: true })] });
    expect([rowLine(g), spokenLine(g)]).toEqual(["Steve won", "Steve won"]);
    const open = { ...g, correctionsOpen: true };
    expect([rowLine(open), spokenLine(open), inColumns(open, people, now).line]).toEqual(["", "In review", "Oct 5"]);
    const round = game({ gameTypeId: "gtt_stroke_play", sheet: null, holes: 18, winners: ["Zach"], correctionsOpen: true, players: [player("Zach", { first: true }), player("Dad")] });
    expect([rowLine(round), spokenLine(round)]).toEqual(["18 holes \u00b7 Zach, Dad", "In review"]);
  });
});

import { describe, expect, it } from "vitest";
import { gameResult, matchStates, scoresFor, type GamePlayer, type PlayedGame } from "./playedGame";
import { STABLEFORD_PRESETS } from "./stableford";

const player = (id: string, more: Partial<GamePlayer> = {}): GamePlayer => ({
  id, name: id, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null, ...more,
});
const game = (more: Partial<PlayedGame>): PlayedGame => ({
  id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active",
  scoringEnabled: true, correctionsOpen: false, entryMode: "score", config: {}, modifiers: {}, scorecardSchema: null,
  players: [player("ann"), player("bob"), player("cat")], groups: [], matches: [], scores: [], holes: [], skins: [], ...more,
});
/** Four holes, hardest first. */
const course = { units: { count: 4, labels: ["1", "2", "3", "4"], metadata: { par: [4, 4, 4, 4], handicap_index: [1, 2, 3, 4] } } };
const round = (unitId: string, ...values: number[]) => values.map((value, i) => ({ unitId, label: String(i + 1), value }));
const places = (g: PlayedGame) => gameResult(g).results.map((r) => [r.playerId ?? r.groupId, r.rawScore, r.position]);

describe("whose scores a player may enter", () => {
  const players = [player("ann", { groupId: "g1" }), player("bob", { groupId: "g1" }), player("cat", { groupId: "g2" })];
  const may = (more: Partial<PlayedGame>, meId: string | null, manage = false) => ["ann", "bob", "cat", "g1", "g2"].filter(scoresFor(game({ players, ...more }), { manage, meId })).join(" ");
  it.each([
    ["whoever runs it: everyone's", {}, null, true, "ann bob cat g1 g2"],
    ["playing a score sheet game on its own: everyone's", { sheet: "blank_sheet" }, "bob", false, "ann bob cat g1 g2"],
    ["not playing: nobody's", { sheet: "blank_sheet" }, null, false, ""],
    ["on a trip: their own", { sheet: "blank_sheet", tripId: "t" }, "bob", false, "bob g1"],
    ["in a competition: their own", { sheet: "blank_sheet", competitionId: "c" }, "bob", false, "bob g1"],
    ["stroke play: their own group's", {}, "bob", false, "ann bob g1"],
    ["stroke play, in a group of one's own: their own", {}, "cat", false, "cat g2"],
    ["stroke play, in no group when others are: their own", { players: [...players, player("dan")] }, "dan", false, ""],
    ["stroke play with no groups: everyone's", { players: ["ann", "bob", "cat"].map((id) => player(id)) }, "bob", false, "ann bob cat"],
    ["stroke play, not playing: nobody's", {}, null, false, ""],
    ["stroke play on a trip: their own", { tripId: "t" }, "bob", false, "bob g1"],
    ["a match: both sides", { gameTypeId: "gtt_match_play", matches: [{ id: "m", number: 1, aId: "g1", bId: "g2" }] }, "bob", false, "bob g1 g2"],
    ["a match of others: not theirs", { gameTypeId: "gtt_match_play", players: ["ann", "bob", "cat"].map((id) => player(id)), matches: [{ id: "m", number: 1, aId: "ann", bId: "bob" }] }, "cat", false, "cat"],
    ["skins: their own group's", { gameTypeId: "gtt_skins" }, "bob", false, "bob g1"],
  ] as [string, Partial<PlayedGame>, string | null, boolean, string][])("%s", (_, more, meId, manage, whose) => expect(may(more, meId, manage)).toBe(whose));
  it("a match's holes are its players' to say", () => {
    const g = game({ gameTypeId: "gtt_match_play", matches: [{ id: "m", number: 1, aId: "ann", bId: "bob" }] });
    expect(["ann", "cat"].map((meId) => scoresFor(g, { manage: false, meId })("m"))).toEqual([true, false]);
  });
});

describe("stroke play", () => {
  it("ranks net scores, ties sharing a place, and leaves out anyone who didn't finish", () => {
    const scores = [...round("ann", 5, 4, 4, 4), ...round("bob", 4, 4, 4, 4), ...round("cat", 3, 3, 3)];
    const g = game({ scorecardSchema: course, players: [player("ann", { strokes: 1 }), player("bob"), player("cat")], scores });
    expect(places(g)).toEqual([["ann", 16, 1], ["bob", 16, 1]]);
  });
  it("has a result with one player, over nine holes", () => {
    const g = game({ players: [player("ann")], scorecardSchema: { units: { count: 9, labels: ["1", "2", "3", "4", "5", "6", "7", "8", "9"], metadata: { par: Array(9).fill(4) } } }, scores: round("ann", 4, 4, 4, 4, 4, 4, 4, 4, 4) });
    expect(places(g)).toEqual([["ann", 36, 1]]);
  });
  it("has a result over nine holes without a course", () => {
    const g = game({ players: [player("ann"), player("bob")], scorecardSchema: { units: { count: 9 } }, scores: [...round("ann", ...Array(9).fill(5)), ...round("bob", ...Array(8).fill(4))] });
    expect(places(g)).toEqual([["ann", 45, 1]]);
  });
  it("counts Stableford points, most first", () => {
    const g = game({
      scorecardSchema: course, config: { scoringType: "stableford", stableford: { ...STABLEFORD_PRESETS.standard.rubric } },
      players: [player("ann"), player("bob")], scores: [...round("ann", 4, 4, 4, 4), ...round("bob", 3, 4, 4, 4)],
    });
    expect(places(g)).toEqual([["bob", 9, 1], ["ann", 8, 2]]);
  });
});

describe("match play", () => {
  const singles = { gameTypeId: "gtt_match_play", scorecardSchema: course, matches: [{ id: "m", number: 1, aId: "ann", bId: "bob" }] };
  it("is decided by net scores, a stroke on the hardest hole", () => {
    const g = game({ ...singles, players: [player("ann"), player("bob", { strokes: 1 })], scores: [...round("ann", 4, 4, 4, 4), ...round("bob", 4, 4, 4, 4)] });
    expect(gameResult(g)).toEqual({
      results: [{ playerId: "ann", valueKind: "rank", rawScore: null, position: 2 }, { playerId: "bob", valueKind: "rank", rawScore: null, position: 1 }],
      matches: [{ id: "m", status: "complete", result: "b_win", margin: expect.any(String) }],
    });
  });
  it("is decided by who won each hole, for two groups, the last holes counting double when they do", () => {
    const g = game({
      ...singles, scorecardSchema: null, entryMode: "outcome", groups: ["x", "y"].map((id) => ({ id, name: null, teeTime: null, strokes: null })),
      matches: [{ id: "m", number: 1, aId: "x", bId: "y" }],
      holes: [{ matchId: "m", hole: 1, result: "side_a" }, ...Array.from({ length: 16 }, (_, i) => ({ matchId: "m", hole: i + 2, result: "halved" as const })), { matchId: "m", hole: 18, result: "side_b" }],
    });
    expect(gameResult(g).matches[0].result).toBe("halve");
    expect(gameResult(g).results.map((r) => [r.groupId, r.position])).toEqual([["x", 1], ["y", 1]]);
    expect(gameResult({ ...g, modifiers: { glorious_holes: { holes: 3 } } }).matches[0].result).toBe("b_win");
  });
  it("has nothing to store for a match nobody played, or one with a side missing", () => {
    const g = game({ ...singles, matches: [...singles.matches, { id: "n", number: 2, aId: "cat", bId: null }] });
    expect(gameResult(g)).toEqual({ results: [], matches: [] });
    expect([...matchStates(g).keys()]).toEqual(["m"]);
    expect(gameResult({ ...g, correctionsOpen: true }).matches[0], "its winner was cleared").toEqual({ id: "m", status: "active", result: null, margin: null });
  });
});

describe("skins", () => {
  it("ranks skins won, carries included, and leaves out a group that never started", () => {
    const g = game({
      gameTypeId: "gtt_skins",
      players: [player("ann", { groupId: "1" }), player("bob", { groupId: "1" }), player("cat", { groupId: "2" })],
      skins: [{ groupId: "1", hole: 1, result: "tied", winnerId: null }, { groupId: "1", hole: 2, result: "won", winnerId: "bob" }],
    });
    expect(places(g)).toEqual([["bob", 2, 1], ["ann", 0, 2]]);
  });
});

it("a generic game stores the order it is given", () => {
  const g = game({ gameTypeId: "gtt_generic_card" });
  expect(gameResult(g).results).toEqual([]);
  expect(gameResult(g, [{ playerId: "cat", position: 1 }]).results).toEqual([{ playerId: "cat", valueKind: "rank", rawScore: null, position: 1 }]);
});

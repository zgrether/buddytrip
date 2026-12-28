import { describe, expect, it } from "vitest";
import { golfLine, roundIsIn, strokeTotals } from "./golf";
import { strokeCard, type GamePlayer, type PlayedGame } from "./playedGame";
import { STABLEFORD_PRESETS } from "./stableford";
import { golfLineWords } from "./vocabulary";

const player = (id: string, more: Partial<GamePlayer> = {}): GamePlayer => ({
  id, name: id, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null, ...more,
});
const game = (more: Partial<PlayedGame>): PlayedGame => ({
  id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active",
  scoringEnabled: true, correctionsOpen: false, entryMode: "score", config: {}, modifiers: {}, scorecardSchema: null,
  players: [player("Zach"), player("Brandon")], groups: [], matches: [], scores: [], holes: [], skins: [], ...more,
});
const holes = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1));
const course = (count = 9) => ({ units: { count, labels: holes(count), metadata: { par: holes(count).map(() => 4), handicap_index: holes(count).map(Number) } } });
const round = (unitId: string, ...values: (number | null)[]) => values.map((value, i) => ({ unitId, label: String(i + 1), value }));
const line = (more: Partial<PlayedGame>, fit = Infinity) => {
  const l = golfLine(game(more));
  return l && golfLineWords(l.standings.slice(0, fit), l.of, l.last);
};

describe("a stroke play line on Home", () => {
  it("has everyone to par by their own holes, best first, and how many holes everyone has finished", () => {
    const scores = [...round("Zach", 5, 5, 5, 4), ...round("Brandon", 4, 4, 5)];
    expect(line({ scorecardSchema: course(), scores })).toBe("Brandon +1 · Zach +3 · thru 3");
  });
  it("counts the holes in a round that starts on 10", () => {
    const back = (unitId: string, value: number) => holes(18).slice(9).map((label) => ({ unitId, label, value }));
    expect(line({ scorecardSchema: course(18), scores: [...back("Zach", 5), ...back("Brandon", 4)] })).toBe("Brandon E · Zach +9 · thru 9");
    expect(line({ scorecardSchema: { units: { count: 18 } }, scores: [...back("Zach", 5), ...back("Brandon", 4), ...round("Zach", 4)] })).toBe("Brandon 36 · Zach 45 · thru 9");
  });
  it("takes strokes off", () => {
    expect(line({ scorecardSchema: course(), players: [player("Zach", { strokes: 1 }), player("Brandon")], scores: [...round("Zach", 4), ...round("Brandon", 4)] })).toBe("Zach −1 · Brandon E · thru 1");
  });
  it("without a course, counts only the holes everyone has finished", () => {
    expect(line({ scorecardSchema: { units: { count: 9 } }, scores: [...round("Zach", 5, 6, 9), ...round("Brandon", 5, 5)] })).toBe("Brandon 10 · Zach 11 · thru 2");
    expect(line({ scores: round("Zach", 5) }), "nothing to compare yet").toBeNull();
  });
  it("has Stableford points, most first", () => {
    const config = { scoringType: "stableford", stableford: { ...STABLEFORD_PRESETS.standard.rubric } };
    expect(line({ scorecardSchema: course(), config, scores: [...round("Zach", 5, 4), ...round("Brandon", 3, 4)] })).toBe("Brandon 5 · Zach 3 · thru 2");
  });
  it("counts who has no score, and drops people before the hole", () => {
    const players = ["Zach", "Brandon", "Mike", "Dad"].map((id) => player(id));
    expect(line({ scorecardSchema: course(), players, scores: [...round("Zach", 4), ...round("Mike", 4)] }), "ties keep seat order").toBe("Zach E · Mike E · 2 more");
    expect(line({ scorecardSchema: course(), players, scores: players.flatMap((p) => round(p.id, 4)) }, 1)).toBe("Zach E · 3 more · thru 1");
  });
  it("is nothing before the first score, or once it's cleared", () => {
    expect(line({ scorecardSchema: course() })).toBeNull();
    expect(line({ scorecardSchema: course(), scores: round("Zach", null) })).toBeNull();
  });
});

describe("a match's line on Home", () => {
  const pairs = { gameTypeId: "gtt_match_play", entryMode: "outcome" as const, players: [player("Zach", { groupId: "x" }), player("Brandon", { groupId: "x" }), player("Mike", { groupId: "y" }), player("Dad", { groupId: "y" })], groups: ["x", "y"].map((id) => ({ id, name: null, teeTime: null, strokes: null })), matches: [{ id: "m", number: 1, aId: "x", bId: "y" }] };
  const won = (...results: PlayedGame["holes"][number]["result"][]) => ({ ...pairs, holes: results.map((result, i) => ({ matchId: "m", hole: i + 1, result })) });
  it.each([
    ["names the side that's up", won("side_a", "side_a", "halved"), "Zach & Brandon 2 up thru 3"],
    ["names nobody when it's level", won("side_a", "side_b"), "All square thru 2"],
    ["is nothing before the first hole", won(), null],
    ["says who won", won(...Array(10).fill("side_b")), "Mike & Dad won 10&8"],
    ["says it was won on the last hole", won(...Array(17).fill("halved"), "side_a"), "Zach & Brandon won 1 up"],
    ["says it was halved", won(...Array(18).fill("halved")), "Halved"],
  ] as const)("%s", (_, more, words) => expect(line(more)).toBe(words));
});

describe("a skins line on Home", () => {
  const trio = { gameTypeId: "gtt_skins", players: ["Zach", "Mike", "Dad"].map((id) => player(id, { groupId: "g" })) };
  const skins = (...winners: (string | null)[]) => winners.map((winnerId, i) => ({ groupId: "g", hole: i + 1, result: winnerId ? "won" as const : "tied" as const, winnerId }));
  it("has skins won, and the next hole's worth only when a tie has carried over", () => {
    expect(line({ ...trio, skins: skins("Zach", "Mike", "Zach") })).toBe("Zach 2 skins · Mike 1 · Dad 0");
    expect(line({ ...trio, skins: skins("Zach", null, null) })).toBe("Zach 1 skin · Mike 0 · Dad 0 · hole 4 worth 3");
  });
  it("drops the pot when the last skin is tied", () => {
    expect(line({ ...trio, scorecardSchema: { units: { count: 3 } }, skins: skins("Mike", "Mike", null) })).toBe("Mike 2 skins · Zach 0 · Dad 0");
  });
  it("has no pot when several groups play", () => {
    const players = [...trio.players, player("Kate", { groupId: "h" })];
    expect(line({ ...trio, players, skins: skins("Zach", null) })).toBe("Zach 1 skin · Mike 0 · Dad 0 · 1 more");
  });
  it("is nothing before the first hole", () => expect(line({ ...trio })).toBeNull());
});

describe("a round that is in", () => {
  const nine = Array(9).fill(4);
  const both = [...round("Zach", ...nine), ...round("Brandon", ...nine)];
  const singles = { gameTypeId: "gtt_match_play", entryMode: "outcome" as const, matches: [{ id: "m", number: 1, aId: "Zach", bId: "Brandon" }] };
  const wonHoles = (count: number) => Array.from({ length: count }, (_, i) => ({ matchId: "m", hole: i + 1, result: "side_a" as const }));
  const group = { gameTypeId: "gtt_skins", scorecardSchema: { units: { count: 2 } }, players: [player("Zach", { groupId: "g" }), player("Brandon", { groupId: "g" })] };
  const tied = (hole: number, groupId = "g") => ({ groupId, hole, result: "tied" as const, winnerId: null });
  it.each([
    ["stroke play with every hole", { scorecardSchema: course(), scores: both }, true],
    ["nine holes without a course", { scorecardSchema: { units: { count: 9 } }, scores: both }, true],
    ["nine of eighteen", { scores: both }, false],
    ["one hole missing", { scorecardSchema: course(), scores: both.slice(1) }, false],
    ["one hole cleared", { scorecardSchema: course(), scores: [...both.slice(1), { unitId: "Zach", label: "1", value: null }] }, false],
    ["someone who never started", { scorecardSchema: course(), scores: round("Zach", ...nine) }, false],
    ["nobody playing", { players: [] }, false],
    ["a match won early", { ...singles, holes: wonHoles(10) }, true],
    ["a match still open", { ...singles, holes: wonHoles(9) }, false],
    ["one match of two", { ...singles, matches: [...singles.matches, { id: "n", number: 2, aId: "a", bId: "b" }], holes: wonHoles(10) }, false],
    ["no match", { gameTypeId: "gtt_match_play" }, false],
    ["skins with every hole, the last one tied", { ...group, skins: [tied(1), tied(2)] }, true],
    ["skins with a hole to play", { ...group, skins: [tied(2)] }, false],
    ["skins with a group still out", { ...group, players: [...group.players, player("Mike", { groupId: "h" })], skins: [tied(1), tied(2), tied(1, "h")] }, false],
    ["a score sheet", { sheet: "blank_sheet", scorecardSchema: course(), scores: both }, false],
    ["a game that isn't golf", { gameTypeId: "gtt_generic_card" }, false],
  ] as [string, Partial<PlayedGame>, boolean][])("%s", (_, more, isIn) => expect(roundIsIn(game(more))).toBe(isIn));
});

describe("each player's own number, beside their box", () => {
  const totals = (more: Partial<PlayedGame>) => Object.fromEntries(strokeTotals(game(more), strokeCard(game(more))));
  const scores = [...round("Zach", 5, 5, 4), ...round("Brandon", 3)];
  it("is to par through their own holes", () => {
    expect(totals({ scorecardSchema: course(), scores })).toEqual({ Zach: { total: "+2", thru: 3 }, Brandon: { total: "−1", thru: 1 } });
  });
  it("is points in Stableford, and strokes with no course", () => {
    const config = { scoringType: "stableford", stableford: { ...STABLEFORD_PRESETS.standard.rubric } };
    expect(totals({ scorecardSchema: course(), config, scores })).toEqual({ Zach: { total: "4", thru: 3 }, Brandon: { total: "3", thru: 1 } });
    expect(totals({ scorecardSchema: { units: { count: 9, labels: holes(9) } }, scores })).toEqual({ Zach: { total: "14", thru: 3 }, Brandon: { total: "3", thru: 1 } });
  });
  it("is nothing before a first score", () => {
    expect(totals({ scorecardSchema: course() })).toEqual({ Zach: { total: null, thru: 0 }, Brandon: { total: null, thru: 0 } });
  });
});

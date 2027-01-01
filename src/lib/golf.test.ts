import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deadPot, golfFinish, golfLine, golfPlaces, golfWinner, roundIsIn, skinsHole, strokeTotals } from "./golf";
import { matchLeads, matchStates, strokeCard, type GamePlayer, type PlayedGame } from "./playedGame";
import { STABLEFORD_PRESETS } from "./stableford";
import { standingsWords } from "./vocabulary";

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
  return l && standingsWords(l.standings.slice(0, fit), l.of, l.last);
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

const pair = (more: Partial<PlayedGame> = {}) => game({
  gameTypeId: "gtt_match_play", entryMode: "outcome", players: [player("Zach", { groupId: "x" }), player("Mom", { groupId: "x" }), player("Dad", { groupId: "y" }), player("Kate", { groupId: "y" })],
  groups: ["x", "y"].map((id) => ({ id, name: null, teeTime: null, strokes: null })), matches: [{ id: "m", number: 1, aId: "x", bId: "y" }], ...more,
});
type Won = PlayedGame["holes"][number]["result"];
/** Each hole a minute after the one before it. */
const at = (n: number) => new Date(Date.UTC(2026, 11, 28, 9, n)).toISOString();
const matchHoles = (order: number[], result: (hole: number) => Won) => order.map((hole, i) => ({ matchId: "m", hole, result: result(hole), at: at(i) }));
const FROM_TEN = [...Array.from({ length: 9 }, (_, i) => i + 10), ...Array.from({ length: 9 }, (_, i) => i + 1)];

describe("a round that starts on 10", () => {
  it("wins a match on the hole it was won, and playing on changes nothing", () => {
    // Up 9 after the back nine, so 10&8 on hole 1. In hole order it would have been level until 10.
    const holes = matchHoles(FROM_TEN, (h) => (h >= 10 || h === 1 ? "side_a" : "side_b"));
    const state = matchStates(pair({ holes })).get("m")!;
    expect(state).toMatchObject({ over: true, leader: "A", margin: "10&8", thru: 10 });
    const leads = matchLeads(pair({ holes }), "m");
    expect([leads.get(10), leads.get(18), leads.get(1), leads.get(2)]).toEqual([1, 9, 10, undefined]);
  });
  const trio = ["Zach", "Mom"].map((id) => player(id, { groupId: "g1" }));
  const skins = (list: [number, string | null][]) => game({
    gameTypeId: "gtt_skins", entryMode: "outcome", players: trio, groups: [{ id: "g1", name: null, teeTime: null, strokes: null }],
    skins: list.map(([hole, winnerId], i) => ({ groupId: "g1", hole, result: winnerId ? "won" as const : "tied" as const, winnerId, at: at(i) })),
  });
  it("carries a tie on 18 over to 1, and ends on 9", () => {
    const through18 = FROM_TEN.slice(0, 9).map((h): [number, string | null] => [h, h === 18 ? null : "Zach"]);
    expect(skinsHole(skins(through18), "g1", 1)).toEqual({ title: "Hole 1 is worth 2 skins", sub: "Hole 18 was tied, so its skin carried over." });
    expect(deadPot(skins(through18))).toBeNull();
    const all = FROM_TEN.map((h): [number, string | null] => [h, h === 9 ? null : "Zach"]);
    expect(deadPot(skins(all))).toEqual({ hole: 9, pot: 1 });
    expect(skinsHole(skins(all), "g1", 9)).toEqual({ title: "Hole 9 was tied", sub: "Nobody wins its 1 skin." });
  });
  it("from 1, a tie on 18 is the end of it", () => {
    const all = FROM_TEN.toSorted((a, b) => a - b).map((h): [number, string | null] => [h, h >= 17 ? null : "Zach"]);
    expect(deadPot(skins(all))).toEqual({ hole: 18, pot: 2 });
    expect(skinsHole(skins(all.slice(0, 6)), "g1", 7)).toEqual({ title: "Hole 7 is worth 1 skin", sub: undefined });
    expect(skinsHole(skins([[4, "Mom"], [5, null], [6, null]]), "g1", 7).sub).toBe("Holes 5 and 6 were tied, so their skins carried over.");
  });
});

describe("a finished round", () => {
  it("names who won, with everyone who shares it", () => {
    const scores = [...round("Zach", ...Array(9).fill(5)), ...round("Brandon", ...Array(9).fill(5))];
    expect(golfWinner(game({ scorecardSchema: course(), scores }))).toEqual({ title: "Zach and Brandon tied", what: "9 holes" });
  });
  it("names a match's side, and both when it's level", () => {
    const all = Array.from({ length: 18 }, (_, i) => i + 1);
    expect(golfWinner(pair({ holes: matchHoles(all, () => "side_b") })).title).toBe("Dad and Kate won");
    expect(golfWinner(pair({ holes: matchHoles(all, () => "halved") })).title).toBe("Zach and Mom tied Dad and Kate");
  });
  it("lists strokes with to par, and no par without a course", () => {
    const scores = [...round("Zach", ...Array(9).fill(5)), ...round("Brandon", 4, 4)];
    expect(golfPlaces(game({ scorecardSchema: course(), scores }))).toEqual([
      { id: "Zach", place: 1, note: "+9", score: "45" }, { id: "Brandon", place: null, note: "thru 2", score: null },
    ]);
    expect(golfPlaces(game({ scorecardSchema: { units: { count: 9 } }, scores }))[0]).toEqual({ id: "Zach", place: 1, note: null, score: "45" });
  });
});

describe("the Finish row", () => {
  // A date from another year says its year (#1874).
  beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-16T18:00:00Z"), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());
  const scores = [...round("Zach", ...Array(9).fill(5)), ...round("Brandon", ...Array(9).fill(4))];
  it("has the leader, and the day it finishes by itself once the round is in", () => {
    expect(golfFinish(game({ scorecardSchema: course(), scores }), "2026-12-16T18:00:00Z")).toEqual({ ready: true, words: "Brandon E · finishes on its own Dec 23" });
    expect(golfFinish(game({ scorecardSchema: course(), scores: scores.slice(0, -1) }), "2026-12-16T18:00:00Z")).toEqual({ ready: true, words: "Zach +9" });
  });
  it("says why a round can't be finished", () => {
    expect(golfFinish(game({ scorecardSchema: course(), scores: scores.slice(0, 3) }), null)).toEqual({ ready: false, words: "There's no hole everyone has played yet." });
    expect(golfFinish(pair({ holes: matchHoles([1, 2], () => "side_a") }), null)).toEqual({ ready: true, words: "Zach & Mom 2 up thru 2" });
  });
});

describe("a round that stopped early", () => {
  const short = (...values: number[]) => round("Zach", ...values);
  /** Dad played 14, and Zach 16. */
  const scores = [...short(...Array(14).fill(5), 1, 1), ...round("Dad", ...Array(14).fill(4))];
  const players = [player("Zach"), player("Dad")];
  const stopped = (more: Partial<PlayedGame> = {}) => game({ scorecardSchema: course(18), players, scores, ...more });

  it("ranks everyone on the holes everyone has played, and says how many", () => {
    expect(golfWinner(stopped())).toEqual({ title: "Dad won", what: "14 holes" });
    expect(golfPlaces(stopped())).toEqual([{ id: "Dad", place: 1, note: "E", score: "56" }, { id: "Zach", place: 2, note: "+14", score: "70" }]);
    expect(golfFinish(stopped(), "2026-12-16T18:00:00Z"), "and never by itself").toEqual({ ready: true, words: "Dad E \u00b7 14 holes" });
    expect(roundIsIn(stopped())).toBe(false);
  });
  it("takes strokes off, but only on those holes", () => {
    // 18 strokes is one a hole. The four on 15 to 18 don't count.
    expect(golfPlaces(stopped({ players: [player("Zach", { strokes: 18 }), player("Dad")] })).map((p) => [p.id, p.place, p.score])).toEqual([["Zach", 1, "56"], ["Dad", 1, "56"]]);
  });
  it("counts Stableford points, and strokes with no course", () => {
    const config = { scoringType: "stableford", stableford: { ...STABLEFORD_PRESETS.standard.rubric } };
    expect(golfPlaces(stopped({ config })).map((p) => [p.id, p.note, p.score])).toEqual([["Dad", null, "28"], ["Zach", null, "14"]]);
    expect(golfPlaces(stopped({ scorecardSchema: { units: { count: 18 } } })).map((p) => [p.id, p.note, p.score])).toEqual([["Dad", null, "56"], ["Zach", null, "70"]]);
  });
  it("counts any holes they share, in any order, and one is enough", () => {
    const some = (id: string, ...labels: number[]) => labels.map((n) => ({ unitId: id, label: String(n), value: 4 }));
    expect(golfWinner(stopped({ scores: [...some("Zach", 10, 11, 1), ...some("Dad", 11, 12)] }))).toEqual({ title: "Zach and Dad tied", what: "1 hole" });
  });
  it("stays all eighteen once one player has them", () => {
    const g = stopped({ scores: [...short(...Array(18).fill(5)), ...round("Dad", ...Array(14).fill(4))] });
    expect(golfWinner(g)).toEqual({ title: "Zach won", what: "18 holes" });
    expect(golfPlaces(g)).toEqual([{ id: "Zach", place: 1, note: "+18", score: "90" }, { id: "Dad", place: null, note: "thru 14", score: null }]);
    expect(golfFinish(g, null).words).toBe("Zach +18");
  });
  it("can't be finished with no hole everyone has played, or in a competition", () => {
    const refused = { ready: false, words: "There's no hole everyone has played yet." };
    expect(golfFinish(stopped({ scores: [{ unitId: "Zach", label: "1", value: 4 }, { unitId: "Dad", label: "2", value: 4 }] }), null)).toEqual(refused);
    expect(golfFinish(stopped({ players: [...players, player("Mom")] }), null), "Mom has no score").toEqual(refused);
    expect(golfFinish(stopped({ competitionId: "c" }), null).ready).toBe(false);
  });

  const upAfter14 = (more: Partial<PlayedGame> = {}) => pair({ holes: matchHoles(Array.from({ length: 14 }, (_, i) => i + 1), (h) => (h === 1 ? "side_a" : "halved")), ...more });
  it("a match on its own can be put right and stay undecided, and a competition's can't", () => {
    expect(golfWinner(upAfter14()).title).toBe("Zach and Mom won");
    const correcting = { status: "complete" as const, correctionsOpen: true };
    expect(golfFinish(upAfter14(correcting), null)).toEqual({ ready: true, words: "Zach & Mom 1 up thru 14" });
    expect(golfFinish(upAfter14({ ...correcting, competitionId: "c" }), null)).toEqual({ ready: false, words: "Decide every match to save." });
    expect(golfFinish(upAfter14({ competitionId: "c" }), null).ready, "the first time it can").toBe(true);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askedCard, askState } from "./askToFinish";
import type { PlayedGame } from "./playedGame";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const holes = Array.from({ length: 9 }, (_, i) => String(i + 1));
const player = (id: string) => ({ id, name: id, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null });
const on = (unitId: string, ...labels: string[]) => labels.map((label) => ({ unitId, label, value: 4, at: "2026-12-04T10:00:00Z" }));
/** Nine holes of stroke play on its own, one of them played. */
const game = (over: Partial<PlayedGame> = {}, finishing: object = {}) => ({
  id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active" as const,
  scoringEnabled: true, correctionsOpen: false, entryMode: "score" as const, config: {}, modifiers: {}, scorecardSchema: { units: { count: 9, labels: holes } },
  players: [player("a")], groups: [], matches: [], scores: on("a", "1"), holes: [], skins: [],
  finishing: { askedAt: null, lastScoredAt: "2026-12-04T10:00:01Z", ...finishing }, ...over,
});

describe("asking for a finish", () => {
  it("can be done once nobody has scored for three days", () => {
    expect(askState(game(), NOW)).toEqual({ kind: "quiet", since: new Date("2026-12-04T10:00:01Z"), refusal: null });
    expect(askState(game({}, { lastScoredAt: "2026-12-07T12:00:01Z" }), NOW)).toBeNull();
    expect(askState(game({}, { lastScoredAt: "2026-12-07T12:00:00Z" }), NOW)).not.toBeNull();
  });
  it("can't once a score or a clear has come since the game was read", () => {
    expect(askState(game({ scores: [{ unitId: "a", label: "2", value: 1, at: "2026-12-10T11:00:00Z" }] }), NOW)).toBeNull();
    expect(askState(game({ clears: [{ kind: "score", unitId: "a", label: "1", at: "2026-12-10T11:00:00Z" }] }), NOW)).toBeNull();
  });
  it("says when it finishes, three days after the ask", () => {
    expect(askState(game({}, { askedAt: "2026-12-09T08:00:00Z" }), NOW)).toEqual({ kind: "asked", finishesAt: new Date("2026-12-12T08:00:00Z"), refusal: null });
  });
  it("says the seventh day after the last score when that comes first, and only for a round that is in", () => {
    const asked = { askedAt: "2026-12-09T08:00:00Z" };
    expect(askState(game({ scores: on("a", ...holes) }, asked), NOW)).toMatchObject({ finishesAt: new Date("2026-12-11T10:00:01Z") });
    expect(askState(game({ scores: on("a", ...holes) }, { askedAt: "2026-12-07T11:00:00Z" }), NOW)).toMatchObject({ finishesAt: new Date("2026-12-10T11:00:00Z") });
    expect(askState(game({ scores: on("a", ...holes.slice(1)) }, asked), NOW)).toMatchObject({ finishesAt: new Date("2026-12-12T08:00:00Z") });
  });
  it.each<[string, Partial<PlayedGame>, string]>([
    ["stroke play with no hole everyone has played", {}, "There's no hole everyone has played yet."],
    ["a match with no hole both have played", { gameTypeId: "gtt_match_play", matches: [{ id: "m", number: 1, aId: "a", bId: "b" }] }, "No match has been played yet."],
  ])("gives the reason %s can't be finished (#1818)", (_, over, refusal) => {
    const apart = game({ players: [player("a"), player("b")], scores: [...on("a", "1"), ...on("b", "2")], ...over });
    expect(askState(apart, NOW)).toMatchObject({ kind: "quiet", refusal });
    expect(askState({ ...apart, finishing: { ...apart.finishing, askedAt: "2026-12-09T08:00:00Z" } }, NOW)).toMatchObject({ kind: "asked", refusal });
  });
  it.each([["finished", { status: "complete" as const }], ["not open for scoring", { scoringEnabled: false }], ["in a competition", { competitionId: "c" }]])("isn't there for a game that is %s", (_, over) => {
    expect(askState(game(over, { askedAt: "2026-12-09T08:00:00Z" }), NOW)).toBeNull();
  });
  it("counts who won a hole, and skins, as scores", () => {
    const hole = (at: string) => ({ scores: [], holes: [{ matchId: "m", hole: 1, result: "side_a" as const, at }] });
    expect(askState(game(hole("2026-12-04T10:00:00Z")), NOW)?.kind).toBe("quiet");
    expect(askState(game(hole("2026-12-10T11:00:00Z")), NOW)).toBeNull();
    expect(askState(game({ scores: [], skins: [{ groupId: "g", hole: 1, result: "tied", winnerId: null, at: "2026-12-04T10:00:00Z" }] }), NOW)?.kind).toBe("quiet");
  });
  it("isn't there with no score at all, or with every score cleared", () => {
    expect(askState(game({ scores: [] }, { lastScoredAt: null }), NOW)).toBeNull();
    expect(askState(game({ scores: [] }), NOW)).toBeNull();
  });
});

describe("what the card says once someone has asked", () => {
  // A date from another year says its year (#1874).
  beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z"), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());
  const [zach, mom] = [{ name: "Zach" }, { name: "Mom" }];
  const told = { organizer: zach, iOrganize: false, askedBy: mom, iAsked: false };
  const day = new Date(2026, 11, 30, 12);
  const [nobody, unlessYou] = ["If nobody does, it finishes by itself on Dec 30.", "If you don\u2019t, it finishes by itself on Dec 30."];
  it.each([
    ["to the one who asked", { iAsked: true }, zach, "You asked Zach to finish the game", nobody],
    ["to the organizer", { iOrganize: true }, mom, "Mom wants you to finish the game", unlessYou],
    ["to anyone else", {}, zach, "Mom asked Zach to finish the game", nobody],
    ["to the organizer, when who asked isn't known", { iOrganize: true, askedBy: null }, zach, "Someone wants you to finish the game", unlessYou],
    ["to anyone else, when who asked isn't known", { askedBy: null }, zach, "Someone asked Zach to finish the game", nobody],
  ])("%s", (_, over, face, title, sub) => {
    expect(askedCard({ ...told, ...over }, { finishesAt: day, refusal: null })).toEqual({ face, title, sub });
    expect(askedCard({ ...told, ...over }, { finishesAt: day, refusal: "Not yet." })).toEqual({ face, title, sub: "Not yet." });
  });
});

import { describe, expect, it } from "vitest";
import type { CourseSnapshotInput } from "./courseSnapshot";
import { strokeCard, type PlayedGame } from "./playedGame";
import { addGolfer, canDouble, courseAbout, draftOf, draftSides, golfChange, golfersFit, golfSetup, golfSoFar, hasOptions, newGolfDraft, toggleGolfer, withCourse, withoutCourse, type GolfDraft } from "./golfDraft";

let n = 0;
const newId = () => `seat${++n}`;
const crew = ["me", "a", "b", "c", "d"];
const draft = (more: Partial<GolfDraft> = {}): GolfDraft => ({ ...newGolfDraft("g", { personId: "me" }), ...more });
const row = (index = Array.from({ length: 9 }, (_, i) => i + 1)): CourseSnapshotInput => ({ hole_count: 9, par: Array(9).fill(4), handicap_index: index, tee_sets: [] });
const onCourse = (more: Partial<GolfDraft> = {}) => ({ ...withCourse(draft(), { id: "c1", name: "Pine Ridge" }, row())!, ...more });

describe("starting a round of golf", () => {
  it("begins with no course and 18 holes, and goes back to that", () => {
    expect(draft()).toMatchObject({ course: null, holes: 18, stableford: false });
    expect(withoutCourse({ ...onCourse(), holes: 9 })).toMatchObject({ course: null, holes: 18 });
  });

  it("takes four, and leaves a fifth out", () => {
    const four = ["a", "b", "c"].reduce(toggleGolfer, draft({ picked: ["me"] }));
    expect(four.picked).toEqual(["me", "a", "b", "c"]);
    expect(toggleGolfer(four, "d").picked).toEqual(four.picked);
    const typed = addGolfer(four, "x", "Mike");
    expect(typed.names.map((t) => t.name)).toContain("Mike");
    expect(typed.picked).toEqual(four.picked);
    expect(toggleGolfer(four, "a").picked).toEqual(["me", "b", "c"]);
  });

  it("says what's chosen so far", () => {
    expect(golfSoFar(draft({ holes: 9 }))).toBe("Stroke play · 9 holes");
    expect(golfSoFar(onCourse())).toBe("Stroke play · Pine Ridge");
    expect(courseAbout(onCourse().course!)).toContain("9 holes · par 36");
  });

  it("refuses a course whose hole handicaps can't be used", () => {
    expect(withCourse(draft(), { id: "c1", name: "Pine Ridge" }, row(Array(9).fill(1)))).toBeNull();
  });

  it("sends the course, the scoring and the strokes", () => {
    const setup = golfSetup(onCourse({ picked: ["me", "a"], stableford: true, strokes: { a: 5, me: 0 }, title: " Sunday " }), crew, "me", newId);
    expect(setup).toMatchObject({ name: "Sunday", courseId: "c1", config: { scoringType: "stableford" } });
    expect(setup.players.map((p) => p.strokes)).toEqual([undefined, 5]);
    expect(setup.scorecardSchema.units?.labels).toHaveLength(9);
  });

  it("sends nothing that needs a par when there is no course", () => {
    const setup = golfSetup(draft({ picked: ["a"], holes: 9, stableford: true, strokes: { a: 5 } }), crew, "me", newId);
    expect(setup).toMatchObject({ name: null, courseId: null, scorecardSchema: { units: { count: 9 } } });
    expect(setup.config).not.toHaveProperty("stableford");
    expect(setup.players[0].strokes).toBeUndefined();
  });
});

const four = { picked: ["a", "me", "b", "c"] };
describe("match play", () => {
  const match = (more: Partial<GolfDraft> = {}) => ({ ...onCourse(four), format: "gtt_match_play" as const, ...more });
  it("takes two or four, and skins two to four", () => {
    expect([1, 2, 3, 4, 5].filter((n) => golfersFit("gtt_match_play", n))).toEqual([2, 4]);
    expect([1, 2, 3, 4, 5].filter((n) => golfersFit("gtt_skins", n))).toEqual([2, 3, 4]);
    expect([0, 1, 4].filter((n) => golfersFit("gtt_stroke_play", n))).toEqual([1, 4]);
  });
  it("puts whoever starts it first, with the partner they pick", () => {
    expect(draftSides(match(), "me")).toEqual([["me", "a"], ["b", "c"]]);
    expect(draftSides(match({ partner: "c" }), "me")).toEqual([["me", "c"], ["a", "b"]]);
    expect(draftSides(match({ partner: "me" }), "me"), "someone who has gone").toEqual([["me", "a"], ["b", "c"]]);
    expect(draftSides(match(), "d"), "not playing").toEqual([["a", "me"], ["b", "c"]]);
    expect(draftSides({ picked: ["a", "me"] }, "me")).toEqual([["me"], ["a"]]);
  });
  it("sends two pairs, and the strokes on the pair", () => {
    const setup = golfSetup(match({ partner: "b", given: { side: "b", strokes: 4 } }), crew, "me", newId);
    const [m] = setup.matches;
    const inGroup = (id?: string) => setup.players.filter((p) => p.groupId === id).map((p) => p.personId);
    expect([inGroup(m.aGroupId), inGroup(m.bGroupId)]).toEqual([["me", "b"], ["a", "c"]]);
    expect(setup.groups.map((g) => [g.id === m.bGroupId, g.strokes])).toEqual([[false, undefined], [true, 4]]);
    expect(setup).toMatchObject({ entryMode: "outcome", modifiers: {} });
    expect(setup.players.map((p) => p.seat)).toEqual([0, 1, 2, 3]);
  });
  it("sends two players, and the strokes on the player", () => {
    const setup = golfSetup(match({ picked: ["a", "me"], byScore: true, given: { side: "b", strokes: 2 } }), crew, "me", newId);
    const [a, me] = setup.players;
    expect(setup.matches[0]).toMatchObject({ aPlayerId: me.id, bPlayerId: a.id });
    expect([a.strokes, me.strokes, setup.groups, setup.entryMode]).toEqual([2, undefined, [], "score"]);
  });
  it("leaves strokes out with no course", () => {
    expect(golfSetup({ ...match({ given: { side: "a", strokes: 3 } }), course: null }, crew, "me", newId).groups.map((g) => g.strokes)).toEqual([undefined, undefined]);
  });
});

describe("skins and the last holes", () => {
  it("puts everyone in one group", () => {
    const setup = golfSetup({ ...draft(four), format: "gtt_skins", double: 3 }, crew, "me", newId);
    expect(new Set(setup.players.map((p) => p.groupId))).toEqual(new Set([setup.groups[0].id]));
    expect(setup).toMatchObject({ entryMode: "outcome", matches: [], modifiers: { glorious_holes: { holes: 3 } } });
  });
  it("counts double only over 18 holes, and not with scores in a match", () => {
    const d = draft({ double: 3 });
    expect(canDouble({ ...d, format: "gtt_skins" })).toBe(true);
    expect(canDouble({ ...d, format: "gtt_skins", holes: 9 })).toBe(false);
    expect(canDouble({ ...d, format: "gtt_match_play" })).toBe(true);
    expect(canDouble({ ...d, format: "gtt_match_play", byScore: true })).toBe(false);
    expect(canDouble(d)).toBe(false);
    expect(golfSetup({ ...d, format: "gtt_match_play", byScore: true, picked: ["me", "a"] }, crew, "me", newId).modifiers).toEqual({});
  });
  it("skips Round options when there is nothing to choose", () => {
    expect([draft(), draft({ format: "gtt_skins", holes: 9 })].map(hasOptions)).toEqual([false, false]);
    expect([onCourse(), draft({ format: "gtt_skins" }), draft({ format: "gtt_match_play" })].map(hasOptions)).toEqual([true, true, true]);
  });
});

describe("changing a round behind the gear", () => {
  const player = (id: string) => ({ id, name: id, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null });
  const game: PlayedGame = {
    id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active", scoringEnabled: true, correctionsOpen: false,
    entryMode: "score", config: {}, modifiers: {}, scorecardSchema: { units: { count: 18 } }, players: ["a", "me", "b", "c"].map(player), groups: [], matches: [], scores: [], holes: [], skins: [],
  };
  it("turns stroke play into a match on the same seats, and reads it back", () => {
    const { shown, setup } = golfChange(game, { ...draftOf(game, null), format: "gtt_match_play", partner: "c", double: 2 }, "me", newId);
    expect(setup.gameTypeId).toBe("gtt_match_play");
    const now = { ...game, ...shown } as PlayedGame;
    expect(now.players.map((p) => p.id)).toEqual(["a", "me", "b", "c"]);
    const back = draftOf(now, null);
    expect(back).toMatchObject({ format: "gtt_match_play", partner: "c", double: 2, byScore: false });
    expect(draftSides(back, "me")).toEqual([["me", "c"], ["a", "b"]]);
  });
  it("and back, with nothing of the match left", () => {
    const { shown } = golfChange(game, { ...draftOf(game, null), format: "gtt_match_play" }, "me", newId);
    const again = golfChange({ ...game, ...shown } as PlayedGame, { ...draftOf({ ...game, ...shown } as PlayedGame, null), format: "gtt_stroke_play" }, "me", newId).shown;
    expect([again.groups, again.matches, again.modifiers, new Set(again.players.map((p) => p.groupId))]).toEqual([[], [], {}, new Set([null])]);
    expect(strokeCard({ ...game, ...again }).units).toHaveLength(18);
  });
});

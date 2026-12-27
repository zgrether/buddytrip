import { describe, expect, it } from "vitest";
import type { CourseSnapshotInput } from "./courseSnapshot";
import { addGolfer, courseAbout, golfSetup, golfSoFar, newGolfDraft, toggleGolfer, withCourse, withoutCourse, type GolfDraft } from "./golfDraft";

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
    const setup = golfSetup(onCourse({ picked: ["me", "a"], stableford: true, strokes: { a: 5, me: 0 }, title: " Sunday " }), crew, newId);
    expect(setup).toMatchObject({ name: "Sunday", courseId: "c1", config: { scoringType: "stableford" } });
    expect(setup.players.map((p) => p.strokes)).toEqual([undefined, 5]);
    expect(setup.scorecardSchema.units?.labels).toHaveLength(9);
  });

  it("sends nothing that needs a par when there is no course", () => {
    const setup = golfSetup(draft({ picked: ["a"], holes: 9, stableford: true, strokes: { a: 5 } }), crew, newId);
    expect(setup).toMatchObject({ name: null, courseId: null, scorecardSchema: { units: { count: 9 } } });
    expect(setup.config).not.toHaveProperty("stableford");
    expect(setup.players[0].strokes).toBeUndefined();
  });
});

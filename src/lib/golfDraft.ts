import { buildCourseSnapshot, type CourseSnapshotInput } from "./courseSnapshot";
import { addName, newDraft, playersOf, togglePick, type StartDraft } from "./startDraft";
import { configFor, DEFAULT_PRESET, STABLEFORD_PRESETS } from "./stableford";
import { holesOf, teeFromSchema } from "./strokePlayConfig";
import type { PlayedGame } from "./playedGame";
import { COURSE_WORD, GOLF_WORD } from "./vocabulary";

/** A round of golf someone is about to start (Phase 2, Part D). Pure, like `startDraft`, which it adds to. */
export interface GolfDraft extends StartDraft {
  course: { id: string; name: string; schema: NonNullable<PlayedGame["scorecardSchema"]> } | null;
  /** How many to play when there is no course. */
  holes: 9 | 18;
  stableford: boolean;
}

export const GOLF_TYPE = "gtt_stroke_play";
/** On one screen, in one group (Zach, 27 Dec). */
export const MOST_GOLFERS = 4;

export const newGolfDraft = (...from: Parameters<typeof newDraft>): GolfDraft => ({ ...newDraft(...from), course: null, holes: 18, stableford: false });

/** In or out, up to four. A fifth stays out. */
export const toggleGolfer = (d: GolfDraft, id: string): GolfDraft =>
  !d.picked.includes(id) && d.picked.length >= MOST_GOLFERS ? d : { ...d, ...togglePick(d, id) };
/** Typed in, and playing if there's room. */
export const addGolfer = (d: GolfDraft, id: string, name: string): GolfDraft => {
  const next = { ...d, ...addName(d, id, name) };
  return next.picked.length > MOST_GOLFERS ? { ...next, picked: d.picked } : next;
};

/** Going without a course is back to where it began: 18 holes. Points and handicaps wait for a course. */
export const withoutCourse = (d: GolfDraft): GolfDraft => ({ ...d, course: null, holes: 18 });
/** With a course from the library, or null when its hole handicaps can't be used. */
export function withCourse(d: GolfDraft, picked: { id: string; name: string; teeName?: string }, row: CourseSnapshotInput): GolfDraft | null {
  const snapshot = buildCourseSnapshot(row, GOLF_TYPE, picked.teeName);
  return snapshot.ok ? { ...d, course: { id: picked.id, name: picked.name, schema: snapshot.schema } } : null;
}

/** "Blue tees · 18 holes · par 72" */
export function courseAbout(course: NonNullable<GolfDraft["course"]>): string {
  const holes = holesOf(course.schema);
  return COURSE_WORD.about(teeFromSchema(course.schema)?.name || null, holes.length, holes.reduce((a, h) => a + (h.par ?? 0), 0));
}
/** What's chosen so far, under the game's name: "Stroke play · Pine Ridge". */
export const golfSoFar = (d: GolfDraft): string => [GOLF_WORD.strokePlay, d.course?.name ?? COURSE_WORD.holes(d.holes)].join(" \u00b7 ");

/** What `play.start` takes. Without a course there's no par, so nothing that needs one goes along. */
export function golfSetup(d: GolfDraft, crew: readonly string[], newId: () => string) {
  const { course } = d;
  const points = course && d.stableford;
  return {
    name: d.title.trim() || null,
    config: configFor(points ? "stableford" : "traditional", points ? { preset: DEFAULT_PRESET, ...STABLEFORD_PRESETS[DEFAULT_PRESET as "standard"].rubric } : null),
    courseId: course?.id ?? null,
    scorecardSchema: course?.schema ?? { units: { count: d.holes, labels: Array.from({ length: d.holes }, (_, i) => String(i + 1)) } },
    players: playersOf(course ? d : { ...d, strokes: undefined }, crew, newId),
  };
}

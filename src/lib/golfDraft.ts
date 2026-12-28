import { buildCourseSnapshot, type CourseSnapshotInput } from "./courseSnapshot";
import { addName, newDraft, playersOf, togglePick, type StartDraft } from "./startDraft";
import { GOLF_FORMATS, sidesOf, type GolfFormat, MOST_GOLFERS } from "./golf";
import { gloriousHolesCount, isModifierEnabled, setGloriousHoles, type ModifiersMap } from "./modifiers";
import { configFor, DEFAULT_PRESET, scoringOf, STABLEFORD_PRESETS } from "./stableford";
import { holesOf, teeFromSchema } from "./strokePlayConfig";
import type { PlayedGame } from "./playedGame";
import { COURSE_WORD } from "./vocabulary";

/** A round of golf someone is about to start (Phase 2, Part D). Pure, like `startDraft`, which it adds to. */
export interface GolfDraft extends StartDraft {
  course: { id: string; name: string; schema: NonNullable<PlayedGame["scorecardSchema"]> } | null;
  /** How many to play when there is no course. */
  holes: 9 | 18;
  stableford: boolean;
  format: GolfFormat;
  /** Match play: who plays with the first player, when there are four. */
  partner?: string;
  /** Match play: enter scores, and not who won each hole. */
  byScore: boolean;
  /** Match play: the side that gets strokes, and how many. Null: even. */
  given: { side: "a" | "b"; strokes: number } | null;
  /** How many holes at the end count double. 0: none. */
  double: number;
}

/** What a course's snapshot is taken for: every way to score reads the same one. */
const SNAPSHOT_TYPE = "gtt_stroke_play";
/** On one screen, in one group (Zach, 27 Dec). */

export const newGolfDraft = (...from: Parameters<typeof newDraft>): GolfDraft => ({
  ...newDraft(...from), course: null, holes: 18, stableford: false, format: "gtt_stroke_play", byScore: false, given: null, double: 0,
});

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
  const snapshot = buildCourseSnapshot(row, SNAPSHOT_TYPE, picked.teeName);
  return snapshot.ok ? { ...d, course: { id: picked.id, name: picked.name, schema: snapshot.schema } } : null;
}

/** "Blue tees · 18 holes · par 72" */
export function courseAbout(course: NonNullable<GolfDraft["course"]>): string {
  const holes = holesOf(course.schema);
  return COURSE_WORD.about(teeFromSchema(course.schema)?.name || null, holes.length, holes.reduce((a, h) => a + (h.par ?? 0), 0));
}
/** What's chosen so far, under the game's name: "Stroke play \u00b7 Pine Ridge". */
export const golfSoFar = (d: GolfDraft): string => [GOLF_FORMATS[d.format].name, d.course?.name ?? COURSE_WORD.holes(d.holes)].join(" \u00b7 ");

/** Whether this many can play it (Zach, 28 Dec). */
export const golfersFit = (format: GolfFormat, count: number): boolean =>
  count <= MOST_GOLFERS && (format === "gtt_match_play" ? count === 2 || count === 4 : count >= (format === "gtt_skins" ? 2 : 1));

/** Holes that count double are the last of 18, and need a winner for each hole. */
export const canDouble = (d: Pick<GolfDraft, "format" | "course" | "holes" | "byScore">): boolean =>
  (d.course ? holesOf(d.course.schema).length : d.holes) === 18 && (d.format === "gtt_skins" || (d.format === "gtt_match_play" && !d.byScore));
/** Stroke play's points and handicaps need a par, a match always has sides to pick, and skins has only the double holes. */
export const hasOptions = (d: GolfDraft): boolean => (d.format === "gtt_stroke_play" ? !!d.course : d.format === "gtt_match_play" || canDouble(d));

/** A match's two sides, `lead` first when they're playing. With four, the first of the others is the partner until one is picked. */
export function draftSides(d: Pick<GolfDraft, "picked" | "partner">, lead: string | null): [string[], string[]] {
  const first = lead && d.picked.includes(lead) ? lead : d.picked[0];
  const others = d.picked.filter((id) => id !== first);
  if (others.length < 3) return [[first], others];
  const partner = d.partner && others.includes(d.partner) ? d.partner : others[0];
  return [[first, partner], others.filter((id) => id !== partner)];
}

/** The part of a round's setup that comes from how it's scored. `seats` is the id each person picked has in the game. */
function formatSetup(d: GolfDraft, lead: string | null, seats: ReadonlyMap<string, string>, newId: () => string) {
  const { course, format } = d;
  const points = course && format === "gtt_stroke_play" && d.stableford;
  const picked = d.picked.filter((id) => seats.has(id));
  const base = {
    entryMode: format === "gtt_stroke_play" || (format === "gtt_match_play" && d.byScore) ? ("score" as const) : ("outcome" as const),
    config: configFor(points ? "stableford" : "traditional", points ? { preset: DEFAULT_PRESET, ...STABLEFORD_PRESETS[DEFAULT_PRESET as "standard"].rubric } : null),
    modifiers: d.double && canDouble(d) ? setGloriousHoles({}, d.double) : ({} as ModifiersMap),
    courseId: course?.id || null,
    scorecardSchema: course?.schema ?? { units: { count: d.holes, labels: Array.from({ length: d.holes }, (_, i) => String(i + 1)) } },
  };
  type Match = { id: string; number: number; aPlayerId?: string; bPlayerId?: string; aGroupId?: string; bGroupId?: string };
  const none = { groups: [] as { id: string; strokes?: number }[], matches: [] as Match[], groupOf: new Map<string, string>(), strokesOf: new Map<string, number>() };
  if (format === "gtt_stroke_play") return { ...base, ...none, strokesOf: new Map(course ? picked.flatMap((id) => (d.strokes?.[id] ? [[id, d.strokes[id]] as const] : [])) : []) };
  if (format === "gtt_skins") {
    const id = newId();
    return { ...base, ...none, groups: [{ id }], groupOf: new Map(picked.map((p) => [p, id])) };
  }
  const sides = draftSides({ ...d, picked }, lead);
  const given = (side: "a" | "b") => (course && d.given?.side === side ? d.given.strokes : undefined);
  const match = { id: newId(), number: 1 };
  if (picked.length < 4) {
    const [[a], [b]] = sides;
    return {
      ...base, ...none, matches: [{ ...match, aPlayerId: seats.get(a), bPlayerId: seats.get(b) }],
      strokesOf: new Map([[a, given("a")], [b, given("b")]].flatMap(([id, n]) => (n ? [[id as string, n as number] as const] : []))),
    };
  }
  const [aGroupId, bGroupId] = [newId(), newId()];
  return {
    ...base, ...none,
    groups: [{ id: aGroupId, strokes: given("a") }, { id: bGroupId, strokes: given("b") }],
    matches: [{ ...match, aGroupId, bGroupId }],
    groupOf: new Map(sides.flatMap((side, i) => side.map((id) => [id, i ? bGroupId : aGroupId] as const))),
  };
}

/** What `play.start` takes. Without a course there's no par, so nothing that needs one goes along. `lead` is who starts it. */
export function golfSetup(d: GolfDraft, crew: readonly string[], lead: string | null, newId: () => string) {
  const picked = d.picked.filter((id) => crew.includes(id) || d.names.some((n) => n.id === id));
  const players = playersOf({ ...d, picked, strokes: undefined }, crew, newId);
  const { groupOf, strokesOf, ...setup } = formatSetup({ ...d, picked }, lead, new Map(picked.map((id, i) => [id, players[i].id])), newId);
  return { name: d.title.trim() || null, ...setup, players: players.map((p, i) => ({ ...p, groupId: groupOf.get(picked[i]), strokes: strokesOf.get(picked[i]) })) };
}

/**
 * A round that is on, as the draft it could have come from, to change how it is scored behind the gear. Its players are
 * picked by their seats, and a course that has since been deleted has no id.
 */
export function draftOf(game: PlayedGame, course: { id: string; name: string } | null): GolfDraft {
  const holes = holesOf(game.scorecardSchema).length;
  const sides = sidesOf(game, game.matches[0]);
  const given = sides?.findIndex((s) => s.strokes) ?? -1;
  return {
    gameId: game.id, title: game.name ?? "", names: [], picked: game.players.map((p) => p.id),
    strokes: Object.fromEntries(game.players.map((p) => [p.id, p.strokes ?? 0])),
    course: course && game.scorecardSchema ? { ...course, schema: game.scorecardSchema } : null,
    holes: holes === 9 ? 9 : 18,
    stableford: scoringOf(game.config).type === "stableford",
    format: game.gameTypeId as GolfFormat,
    partner: sides?.[0].players[1]?.id,
    byScore: game.gameTypeId === "gtt_match_play" && game.entryMode === "score",
    given: given < 0 ? null : { side: given ? "b" : "a", strokes: sides![given].strokes! },
    double: isModifierEnabled(game.modifiers, "glorious_holes") ? gloriousHolesCount(game.modifiers) : 0,
  };
}
/** Who the first side of a round that's on starts with. */
export const leadOf = (game: PlayedGame, meId: string | null) => sidesOf(game, game.matches[0])?.[0].players[0]?.id ?? meId;

/** Play again: the same people, sides and course, in a new game. Null when too few of them are still in the crew. */
export function golfRematch(game: PlayedGame & { specialRules: string | null; courseId: string | null; courseName: string | null }, meId: string | null, crew: readonly string[] | undefined, newId: () => string) {
  const d = draftOf(game, courseOf(game));
  const back = game.players.filter((p) => !p.personId || crew?.includes(p.personId));
  if (!golfersFit(d.format, back.length) || (d.format === "gtt_match_play" && back.length < game.players.length)) return null;
  const seats = new Map(back.map((p) => [p.id, newId()]));
  const { groupOf, strokesOf, ...setup } = formatSetup(d, leadOf(game, meId), seats, newId);
  return {
    crewId: game.crewId,
    gameTypeId: d.format,
    setup: {
      name: game.name, rulesForToday: game.specialRules, ...setup,
      players: back.map((p, seat) => ({ id: seats.get(p.id)!, ...(p.personId ? { personId: p.personId } : { name: p.name, ...(p.id === meId && { isMe: true }) }), groupId: groupOf.get(p.id), strokes: strokesOf.get(p.id), seat })),
    },
  };
}
/** A round's course, for `draftOf`. One deleted since still has its holes on the game. */
export const courseOf = (game: PlayedGame & { courseId: string | null; courseName: string | null }) =>
  game.scorecardSchema?.units?.metadata?.par ? { id: game.courseId ?? "", name: game.courseName ?? "" } : null;

/** New strokes for the players or the sides of a round that's on, which may be given at any time. */
export function strokesChange(game: PlayedGame, d: GolfDraft) {
  const [match] = game.gameTypeId === "gtt_match_play" ? game.matches : [];
  const given = (id: string) => (match ? ((id === match.aId && d.given?.side === "a") || (id === match.bId && d.given?.side === "b") ? d.given!.strokes : null) : (d.strokes?.[id] || null));
  return {
    players: game.players.map((p) => ({ ...p, strokes: given(p.id) })),
    groups: game.groups.map((g) => ({ ...g, strokes: given(g.id) })),
  };
}

/** The change to a round that's on, for `play.saveSetup`, and the game as it looks with it. */
export function golfChange(game: PlayedGame, d: GolfDraft, lead: string | null, newId: () => string) {
  const { groupOf, strokesOf, courseId, ...setup } = formatSetup(d, lead, new Map(d.picked.map((id) => [id, id])), newId);
  const players = game.players.map((p) => ({ ...p, groupId: groupOf.get(p.id) ?? null, strokes: strokesOf.get(p.id) ?? null }));
  return {
    setup: { gameTypeId: d.format, courseId, ...setup },
    shown: {
      gameTypeId: d.format, courseId, courseName: d.course?.name ?? null, entryMode: setup.entryMode, config: setup.config, modifiers: setup.modifiers, players,
      scorecardSchema: setup.scorecardSchema as PlayedGame["scorecardSchema"],
      groups: setup.groups.map((g) => ({ id: g.id, name: null, teeTime: null, strokes: g.strokes ?? null })),
      matches: setup.matches.map((m) => ({ id: m.id, number: m.number, aId: m.aPlayerId ?? m.aGroupId ?? null, bId: m.bPlayerId ?? m.bGroupId ?? null })),
    },
  };
}

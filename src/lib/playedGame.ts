import { effectiveStrokes } from "./handicap";
import { gloriousConfig } from "./gloriousHoles";
import {
  buildDecided,
  buildDecidedFromOutcomes,
  matchState,
  strokeHoles,
  type HoleOutcomeResult,
  type MatchState,
} from "./matchPlay";
import type { ModifiersMap } from "./modifiers";
import { computeSkinsStandings, skinsGloriousConfig, tallySkins, type SkinsOutcomeRow } from "./skins";
import { scoringOf } from "./stableford";
import { rulesOf } from "./sheets/library";
import { sheetState, sheetUnits } from "./sheets/result";
import type { GameStatus, PersonMark } from "./storedNames";
import {
  computeStrokePlayStandings,
  netStrokeEntries,
  netStrokeEntriesByHole,
  stablefordEntries,
  type RawStrokeEntry,
} from "./strokePlay";
import { strokeIndexOf, unitsFromSchema } from "./strokePlayConfig";

/**
 * One game as the server sends it, and what its scores come to (P1-24).
 *
 * Client-safe on purpose: a live board and the stored result ask the same functions, so they can't disagree.
 * The rules themselves are the carried modules (`strokePlay`, `matchPlay`, `skins`, `stableford`,
 * `gloriousHoles`); this file only hands them a game in the new shape, where every score belongs to a player's
 * seat or a group.
 */

/** The games Phase 2 plays. The rest come with the cup (Phase 5). */
export const PLAYABLE_GAME_TYPES = [
  "gtt_stroke_play",
  "gtt_match_play",
  "gtt_skins",
  "gtt_generic_card",
  "gtt_generic_yard",
  "gtt_generic_bar",
  "gtt_manual",
] as const;
export type PlayableGameType = (typeof PLAYABLE_GAME_TYPES)[number];

export interface GamePlayer {
  id: string;
  /** Always there: a crew member's own name, or the one typed for this game (#952). */
  name: string;
  /** Null for a name typed for this game. */
  personId: string | null;
  mark: PersonMark | null;
  avatarUrl: string | null;
  groupId: string | null;
  strokes: number | null;
  seat: number | null;
}
export interface GameGroup {
  id: string;
  name: string | null;
  teeTime: string | null;
  strokes: number | null;
}
export interface GameMatch {
  id: string;
  number: number | null;
  /** A player's id in a 1v1, a group's in a 2v2. Null: nobody yet. */
  aId: string | null;
  bId: string | null;
}
export interface GameScore {
  /** A player's id or a group's. */
  unitId: string;
  label: string;
  value: number | null;
  /** When it was entered. The next entry for the cell has to be later (P1-28). */
  at?: string;
}
/** An empty cell someone emptied, and when; or, with no kind, the whole game's reset. It is never a score. */
export type ClearedCell =
  /** `unitId` is a player's id or a group's, a match's, or a skins group's. */
  | { kind: "score" | "hole" | "skin"; unitId: string; label: string; at: string }
  | { kind: null; at: string };
export interface PlayedGame {
  id: string;
  crewId: string | null;
  tripId: string | null;
  competitionId: string | null;
  gameTypeId: string | null;
  /** Which score sheet it is played on (`sheets/library.ts`). Null for golf. */
  sheet: string | null;
  name: string | null;
  status: GameStatus;
  scoringEnabled: boolean;
  correctionsOpen: boolean;
  entryMode: "score" | "outcome";
  config: Record<string, unknown>;
  modifiers: ModifiersMap;
  scorecardSchema: { units?: { count?: number; labels?: string[]; metadata?: { par?: number[]; handicap_index?: number[] } } } | null;
  players: GamePlayer[];
  groups: GameGroup[];
  matches: GameMatch[];
  scores: GameScore[];
  holes: { matchId: string; hole: number; result: HoleOutcomeResult; at?: string }[];
  skins: { groupId: string; hole: number; result: "won" | "tied"; winnerId: string | null; at?: string }[];
  clears?: ClearedCell[];
}

/**
 * Whose scores a player may enter while the game takes them: the same rule as `private.score_access`, for the screen.
 * Whoever runs it: everyone's. Playing a score sheet game outside a trip and a competition: everyone's too (Zach, 27
 * Dec). Otherwise their own, or their group's. Not playing: nobody's.
 */
export function scoresFor(game: Pick<PlayedGame, "sheet" | "tripId" | "competitionId" | "players">, who: { manage: boolean; meId: string | null }): (unitId: string) => boolean {
  const me = game.players.find((p) => p.id === who.meId);
  if (who.manage || (me && game.sheet && !game.tripId && !game.competitionId)) return () => true;
  return (unitId) => !!me && (unitId === me.id || unitId === me.groupId);
}

/** A finishing order entered by hand, best first. Tied players share a place. */
export type Placement = { playerId: string; position: number };

/** A row for `finish_game`. */
export interface ResultRow {
  playerId?: string;
  groupId?: string;
  valueKind: "rank";
  rawScore: number | null;
  position: number;
}
export interface MatchResultRow {
  id: string;
  status: "active" | "complete";
  result: "a_win" | "b_win" | "halve" | null;
  margin: string | null;
}
export interface GameResult {
  results: ResultRow[];
  matches: MatchResultRow[];
}

/** Where each match stands, by match id. A match with a side missing isn't in it. */
export function matchStates(game: PlayedGame): Map<string, MatchState & { holesPlayed: number }> {
  const units = game.scorecardSchema?.units;
  const holeCount = units?.count;
  const glorious = gloriousConfig(game.gameTypeId, game.modifiers, game.entryMode);
  const strokes = new Map([...game.players, ...game.groups].map((s) => [s.id, effectiveStrokes({ handicap_strokes: s.strokes })]));
  const gross = new Map<string, Record<string, number | null>>();
  for (const s of game.scores) gross.set(s.unitId, { ...gross.get(s.unitId), [s.label]: s.value });

  const states = new Map<string, MatchState & { holesPlayed: number }>();
  for (const m of game.matches) {
    if (!m.aId || !m.bId) continue;
    const decided =
      game.entryMode === "outcome"
        ? buildDecidedFromOutcomes(game.holes.filter((h) => h.matchId === m.id))
        : buildDecided(
            gross.get(m.aId) ?? {},
            gross.get(m.bId) ?? {},
            strokes.get(m.aId) ?? 0,
            strokes.get(m.bId) ?? 0,
            units?.metadata?.handicap_index,
            holeCount,
          );
    states.set(m.id, { ...matchState(decided, holeCount, glorious), holesPlayed: decided.length });
  }
  return states;
}

/** What a finished game stores. */
export function gameResult(game: PlayedGame, placements: Placement[] = []): GameResult {
  if (game.sheet) return { results: sheetResults(game), matches: [] };
  switch (game.gameTypeId) {
    case "gtt_stroke_play":
      return { results: strokeResults(game), matches: [] };
    case "gtt_match_play":
      return matchResults(game);
    case "gtt_skins":
      return { results: skinsResults(game), matches: [] };
    default:
      return { results: placements.map((p) => ({ playerId: p.playerId, valueKind: "rank", rawScore: null, position: p.position })), matches: [] };
  }
}

/** Everyone with a score, by the sheet's own rules. */
function sheetResults(game: PlayedGame): ResultRow[] {
  const rules = rulesOf(game.config);
  const groups = new Set(game.groups.map((g) => g.id));
  return sheetState(rules, sheetUnits(rules, game), game.scores).places.map(({ unitId, total, place }) => ({
    ...(groups.has(unitId) ? { groupId: unitId } : { playerId: unitId }), valueKind: "rank", rawScore: total, position: place,
  }));
}

/** Net, or Stableford points. Only someone who finished the round has a place: no scores is not a perfect round. */
function strokeResults(game: PlayedGame): ResultRow[] {
  const units = unitsFromSchema(game.scorecardSchema);
  const strokeIndex = strokeIndexOf(units);
  const { type: scoring, rubric } = scoringOf(game.config);
  const stroked = Object.fromEntries(
    game.players.map((p) => [
      p.id,
      new Set([...strokeHoles(effectiveStrokes({ handicap_strokes: p.strokes }), strokeIndex)].map(String)),
    ]),
  );
  const entries: RawStrokeEntry[] = game.scores.map((s) => ({ participant_id: s.unitId, unit_label: s.label, value: s.value }));
  const scored =
    scoring === "stableford" && rubric
      ? stablefordEntries(
          netStrokeEntriesByHole(entries, stroked),
          Object.fromEntries(units.map((u) => [u.label, u.par ?? 0])),
          rubric,
        )
      : netStrokeEntries(entries, stroked);
  return computeStrokePlayStandings(
    game.players.map((p) => p.id),
    scored,
    { requiredUnits: units.length, scoring },
  ).map((s) => ({ playerId: s.entityId, valueKind: "rank", rawScore: s.rawScore, position: s.position }));
}

/** A row for each side: 1 for the leader, 2 for the other, both 1 when level. */
function matchResults(game: PlayedGame): GameResult {
  const out: GameResult = { results: [], matches: [] };
  const groups = new Set(game.groups.map((g) => g.id));
  const states = matchStates(game);
  for (const m of game.matches) {
    const st = states.get(m.id);
    // Nobody has played it: no place, rather than a tie for first.
    if (!st?.holesPlayed || !m.aId || !m.bId) continue;
    const row = (id: string, position: number): ResultRow => ({
      ...(groups.has(id) ? { groupId: id } : { playerId: id }),
      valueKind: "rank",
      rawScore: null,
      position,
    });
    out.results.push(row(m.aId, st.up > 0 && st.leader === "B" ? 2 : 1), row(m.bId, st.up > 0 && st.leader === "A" ? 2 : 1));
    out.matches.push({
      id: m.id,
      status: st.over ? "complete" : "active",
      result: !st.over ? null : st.up === 0 ? "halve" : st.leader === "A" ? "a_win" : "b_win",
      margin: st.over ? st.margin : null,
    });
  }
  return out;
}

/** Skins won, over the whole field. A group that never recorded a hole has no place: 0 is a real score. */
function skinsResults(game: PlayedGame): ResultRow[] {
  const field = game.players.flatMap((p) => (p.groupId ? [{ userId: p.id, groupingId: p.groupId }] : []));
  const rows: Record<string, SkinsOutcomeRow[]> = {};
  for (const s of game.skins) (rows[s.groupId] ??= []).push({ hole: s.hole, result: s.result, winnerId: s.winnerId });
  const tallies = tallySkins(
    [...new Set(field.map((p) => p.groupingId))],
    rows,
    unitsFromSchema(game.scorecardSchema).length || 18,
    skinsGloriousConfig(game.gameTypeId, game.modifiers),
  );
  return computeSkinsStandings(field, tallies)
    .filter((s) => s.started)
    .map((s) => ({ playerId: s.entityId, valueKind: "rank", rawScore: s.skins, position: s.position }));
}

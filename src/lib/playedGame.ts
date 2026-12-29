import { effectiveStrokes } from "./handicap";
import { RELOCK_BLOCKED_MATCHES } from "./gameLifecycle";
import { gloriousConfig, holeWeight } from "./gloriousHoles";
import {
  buildDecided,
  buildDecidedFromOutcomes,
  matchState,
  strokeHoles,
  type DecidedHole,
  type HoleOutcomeResult,
  type MatchState,
} from "./matchPlay";
import type { ModifiersMap } from "./modifiers";
import type { ScoreUnit } from "@/components/games/types";
import { computeSkinsStandings, skinsGloriousConfig, tallyGrouping, type SkinsGroupingTally } from "./skins";
import { scoringOf, type StablefordRubric } from "./stableford";
import { rulesOf } from "./sheets/library";
import { sheetState, sheetUnits } from "./sheets/result";
import type { GameStatus, PersonMark } from "./storedNames";
import {
  computeStrokePlayStandings,
  netStrokeEntriesByHole,
  stablefordEntries,
} from "./strokePlay";
import { holesOf, strokeIndexOf } from "./strokePlayConfig";
import { FINISH_REFUSAL_WORD } from "./vocabulary";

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
  /** When their seat was made, by the server's clock. A score sheet goes by it for someone who sat down late. */
  joinedAt?: string;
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
  scorecardSchema: { units?: { count?: number; labels?: string[]; metadata?: { par?: number[]; handicap_index?: number[]; tee?: { name: string; yards?: (number | null)[] } } } } | null;
  players: GamePlayer[];
  groups: GameGroup[];
  matches: GameMatch[];
  scores: GameScore[];
  holes: { matchId: string; hole: number; result: HoleOutcomeResult; at?: string }[];
  skins: { groupId: string; hole: number; result: "won" | "tied"; winnerId: string | null; at?: string }[];
  clears?: ClearedCell[];
}
/** What golf's rules need of a game. */
export type GolfGame = Pick<PlayedGame, "gameTypeId" | "entryMode" | "config" | "modifiers" | "scorecardSchema" | "players" | "groups" | "matches" | "scores" | "holes" | "skins">;

/**
 * Whose scores a player may enter while the game takes them: the same rule as `private.can_score`, for the screen.
 * `unitId` is a player's, a group's, or a match's for who won a hole.
 *
 * Whoever runs it: everyone's. Not playing: nobody's. In a match: both sides'. Outside a trip and a competition
 * (Zach, 27 Dec), a score sheet game: everyone's, and stroke play: their own group's, or everyone's when nobody is in
 * a group. Otherwise their own, or their group's.
 */
export function scoresFor(game: Pick<PlayedGame, "gameTypeId" | "sheet" | "tripId" | "competitionId" | "players" | "matches">, who: { manage: boolean; meId: string | null }): (unitId: string) => boolean {
  const me = game.players.find((p) => p.id === who.meId);
  if (who.manage) return () => true;
  if (!me) return () => false;
  const alone = !game.tripId && !game.competitionId;
  if (game.sheet && alone) return () => true;
  const mine = [me.id, me.groupId];
  const together = game.gameTypeId === "gtt_stroke_play" && alone;
  const grouped = game.players.some((p) => p.groupId);
  return (unitId) => {
    const matches = game.matches.filter((m) => [m.id, m.aId, m.bId].includes(unitId));
    if (matches.length) return matches.some((m) => mine.includes(m.aId) || mine.includes(m.bId));
    if (mine.includes(unitId)) return true;
    const player = together && game.players.find((p) => p.id === unitId);
    return !!player && (grouped ? !!me.groupId && player.groupId === me.groupId : true);
  };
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

/**
 * The holes in the order they're played: from 10 round to 9 when the first thing entered was on the back nine, and
 * otherwise from 1. Nothing about it is stored (Zach, 28 Dec). An entry still on this phone has no time yet, so it's
 * the latest.
 */
export function playOrder(holeCount: number, entered: readonly { hole: number; at?: string }[]): number[] {
  const holes = Array.from({ length: holeCount }, (_, i) => i + 1);
  if (holeCount !== 18) return holes;
  const when = (e: { at?: string }) => (e.at ? Date.parse(e.at) : Infinity);
  const first = [...entered].sort((a, b) => (when(a) === when(b) ? a.hole - b.hole : when(a) - when(b)))[0];
  return first && first.hole > 9 ? [...holes.slice(9), ...holes.slice(0, 9)] : holes;
}

interface PlayedMatch {
  id: string;
  /** Its holes with a result, in the order they were played. */
  decided: DecidedHole[];
  state: MatchState & { holesPlayed: number };
}
/** Each match with both its sides. */
function playedMatches(game: GolfGame): PlayedMatch[] {
  const units = game.scorecardSchema?.units;
  const holeCount = holesOf(game.scorecardSchema).length;
  const glorious = gloriousConfig(game.gameTypeId, game.modifiers, game.entryMode);
  const strokes = new Map([...game.players, ...game.groups].map((s) => [s.id, effectiveStrokes({ handicap_strokes: s.strokes })]));
  const gross = new Map<string, Record<string, number | null>>();
  for (const s of game.scores) gross.set(s.unitId, { ...gross.get(s.unitId), [s.label]: s.value });

  return game.matches.flatMap((m) => {
    if (!m.aId || !m.bId) return [];
    const holes = game.holes.filter((h) => h.matchId === m.id);
    const order = playOrder(
      holeCount,
      game.entryMode === "outcome" ? holes : game.scores.flatMap((s) => (s.value !== null && (s.unitId === m.aId || s.unitId === m.bId) ? [{ hole: Number(s.label), at: s.at }] : [])),
    );
    const decided =
      game.entryMode === "outcome"
        ? buildDecidedFromOutcomes(holes)
        : buildDecided(
            gross.get(m.aId) ?? {},
            gross.get(m.bId) ?? {},
            strokes.get(m.aId) ?? 0,
            strokes.get(m.bId) ?? 0,
            units?.metadata?.handicap_index,
            holeCount,
          );
    decided.sort((a, b) => order.indexOf(a.hole) - order.indexOf(b.hole));
    return [{ id: m.id, decided, state: { ...matchState(decided, holeCount, glorious), holesPlayed: decided.length } }];
  });
}
/** Where each match stands, by match id. A match with a side missing isn't in it. */
export const matchStates = (game: GolfGame): Map<string, PlayedMatch["state"]> => new Map(playedMatches(game).map((m) => [m.id, m.state]));

/**
 * A match hole by hole, for its scorecard: how far ahead each hole left side A, below zero for B. Holes played on
 * after it was won aren't in it.
 */
export function matchLeads(game: GolfGame, matchId: string): Map<number, number> {
  const match = playedMatches(game).find((m) => m.id === matchId);
  const glorious = gloriousConfig(game.gameTypeId, game.modifiers, game.entryMode);
  let lead = 0;
  return new Map(match?.decided.slice(0, match.state.thru).map(({ hole, result }) => [hole, (lead += result === "H" ? 0 : (result === "W" ? 1 : -1) * holeWeight(hole, glorious))]));
}
/** The holes worth double, by number. */
export function doubleHoles(game: Pick<PlayedGame, "gameTypeId" | "modifiers" | "entryMode" | "scorecardSchema">): Set<number> {
  const glorious = game.gameTypeId === "gtt_skins" ? skinsGloriousConfig(game.gameTypeId, game.modifiers) : gloriousConfig(game.gameTypeId, game.modifiers, game.entryMode);
  return new Set(holesOf(game.scorecardSchema).flatMap((_, i) => (holeWeight(i + 1, glorious) === 2 ? [i + 1] : [])));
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

/** Why a game can't be finished with this result, or null when it can: the screen, the worker and the server all ask here. */
export function finishRefusal(game: PlayedGame, { results }: GameResult): string | null {
  if (!results.length) {
    const none: Record<string, string> = {
      gtt_stroke_play: FINISH_REFUSAL_WORD.noRound,
      gtt_match_play: FINISH_REFUSAL_WORD.noMatch,
      gtt_skins: FINISH_REFUSAL_WORD.noHoles,
    };
    return none[game.gameTypeId ?? ""] ?? (game.sheet ? FINISH_REFUSAL_WORD.noScores : FINISH_REFUSAL_WORD.noOrder);
  }
  // In a competition a match may be left undecided the first time, and not by a correction (#1431). One on its own can
  // stay the way it was finished (Zach, 28 Dec).
  if (game.competitionId && game.correctionsOpen && [...matchStates(game).values()].some((m) => !m.over)) return RELOCK_BLOCKED_MATCHES;
  return null;
}

/** Everyone with a score, by the sheet's own rules. */
function sheetResults(game: PlayedGame): ResultRow[] {
  const rules = rulesOf(game.config);
  const groups = new Set(game.groups.map((g) => g.id));
  return sheetState(rules, sheetUnits(rules, game), game.scores).places.map(({ unitId, total, place }) => ({
    ...(groups.has(unitId) ? { groupId: unitId } : { playerId: unitId }), valueKind: "rank", rawScore: total, position: place,
  }));
}

/** A round of stroke play as its card reads: the same holes, strokes and rubric for the entry screen, Home and the result. */
export interface StrokeCard {
  /** With a par on every hole, or on none: no course, no par. */
  units: ScoreUnit[];
  /** Gross, by player and then by hole. */
  values: Record<string, Record<string, number>>;
  /** The holes each player gets a stroke on. */
  pips: Record<string, Set<string>>;
  /** Null: strokes are counted, not points. Points need a par. */
  rubric: StablefordRubric | null;
  parByHole: Record<string, number>;
}
/** `players` are whoever has scores of their own: in a match, its sides. */
export function strokeCard(game: Pick<PlayedGame, "config" | "scorecardSchema" | "scores"> & { players: readonly Pick<GamePlayer, "id" | "strokes">[] }): StrokeCard {
  const units = holesOf(game.scorecardSchema);
  const strokeIndex = strokeIndexOf(units);
  const parByHole = Object.fromEntries(units.flatMap((u) => (u.par == null ? [] : [[u.label, u.par]])));
  const values: StrokeCard["values"] = Object.fromEntries(game.players.map((p) => [p.id, {}]));
  for (const s of game.scores) if (s.value !== null && values[s.unitId]) values[s.unitId][s.label] = s.value;
  return {
    units, values, parByHole,
    pips: Object.fromEntries(game.players.map((p) => [
      p.id, new Set([...strokeHoles(effectiveStrokes({ handicap_strokes: p.strokes }), strokeIndex)].map((h) => units[h - 1].label)),
    ])),
    rubric: units.every((u) => u.par != null) ? scoringOf(game.config).rubric : null,
  };
}
/** Every score on the card, each hole's stroke taken off. */
export const netEntries = ({ values, pips }: StrokeCard) =>
  netStrokeEntriesByHole(Object.entries(values).flatMap(([id, holes]) => Object.entries(holes).map(([label, value]) => ({ participant_id: id, unit_label: label, value }))), pips);

/**
 * The holes a round of stroke play is ranked on, by label. Once anyone has every hole, that's all of them. A round on
 * its own that stopped short has the ones every player has a score on, and none when there's no such hole (Zach,
 * 28 Dec). Its Finish row, its result and what's stored all count these.
 */
export function countedHoles(game: Pick<PlayedGame, "competitionId" | "players">, { units, values }: StrokeCard): string[] {
  const has = (id: string, label: string) => values[id][label] !== undefined;
  const all = units.map((u) => u.label);
  if (game.competitionId || game.players.some((p) => all.every((label) => has(p.id, label)))) return all;
  return all.filter((label) => game.players.every((p) => has(p.id, label)));
}

/** Net, or Stableford points. Only someone with every hole that counts has a place: no scores is not a perfect round. */
function strokeResults(game: PlayedGame): ResultRow[] {
  const card = strokeCard(game);
  const counted = countedHoles(game, card);
  if (!counted.length) return [];
  const net = netEntries(card).filter((e) => counted.includes(e.unit_label));
  return computeStrokePlayStandings(
    game.players.map((p) => p.id),
    card.rubric ? stablefordEntries(net, card.parByHole, card.rubric) : net,
    { requiredUnits: counted.length, scoring: card.rubric ? "stableford" : "traditional" },
  ).map((s) => ({ playerId: s.entityId, valueKind: "rank", rawScore: s.rawScore, position: s.position }));
}

/** A row for each side: 1 for the leader, 2 for the other, both 1 when level. */
function matchResults(game: PlayedGame): GameResult {
  const out: GameResult = { results: [], matches: [] };
  const groups = new Set(game.groups.map((g) => g.id));
  const states = matchStates(game);
  for (const m of game.matches) {
    const st = states.get(m.id);
    // Nobody has played it: no place, rather than a tie for first. A correction can clear one that had a winner.
    if (!st?.holesPlayed || !m.aId || !m.bId) {
      if (game.correctionsOpen) out.matches.push({ id: m.id, status: "active", result: null, margin: null });
      continue;
    }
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

/** Each group's skins, by its id. Its lines are in the order the holes were played. */
export function skinsTallies(game: Pick<PlayedGame, "gameTypeId" | "modifiers" | "scorecardSchema" | "players" | "skins">): Record<string, SkinsGroupingTally> {
  const holeCount = holesOf(game.scorecardSchema).length;
  const glorious = skinsGloriousConfig(game.gameTypeId, game.modifiers);
  return Object.fromEntries([...new Set(game.players.flatMap((p) => p.groupId ?? []))].map((id) => {
    const rows = game.skins.filter((s) => s.groupId === id);
    return [id, tallyGrouping(id, rows, holeCount, glorious, playOrder(holeCount, rows))];
  }));
}
/** Skins won, over the whole field, and whether each player's group has played a hole. */
export const skinsStandings = (game: Parameters<typeof skinsTallies>[0]) =>
  computeSkinsStandings(game.players.flatMap((p) => (p.groupId ? [{ userId: p.id, groupingId: p.groupId }] : [])), skinsTallies(game));

/** A group that never recorded a hole has no place: 0 is a real score. */
function skinsResults(game: PlayedGame): ResultRow[] {
  return skinsStandings(game)
    .filter((s) => s.started)
    .map((s) => ({ playerId: s.entityId, valueKind: "rank", rawScore: s.skins, position: s.position }));
}

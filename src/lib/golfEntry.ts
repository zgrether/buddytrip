import type { ScoreUnit } from "@/components/games/types";
import type { EntryKind, EntryValue } from "./entryOrder";
import { sidesOf } from "./golf";
import { strokeCard, type PlayedGame, type StrokeCard } from "./playedGame";

/** Entering a round of golf: what the keypad's keys do, and who and which hole come next (Phase 2, Part D). No React in it. */

export type GolfKey = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10+" | "+1" | "-1" | "back" | "next";

const MOST = 99;

/**
 * What the box holds after a key. A golf score is one tap and not typing, so a digit replaces what was there, 10+ goes
 * to 10 and then up by one, and ⌫ empties the box: taking the 2 off a 12 would leave a hole in one.
 */
export function pressGolf(value: number | null, key: Exclude<GolfKey, "next">): number | null {
  switch (key) {
    case "back": return null;
    case "10+": return value !== null && value >= 10 ? Math.min(MOST, value + 1) : 10;
    case "+1": return Math.min(MOST, (value ?? 0) + 1);
    case "-1": return value === null ? null : Math.max(1, value - 1);
    default: return Number(key);
  }
}

/**
 * What's entered, by who it's for and then by hole. Scores belong to a player, or to a side of a match; who won a hole
 * belongs to the match, and a skin to its group, and then there is one of them and not several.
 */
export type Values = Record<string, Record<string, unknown>>;

/** The next player with nothing on this hole, going round from `after`. Null: everyone is in. */
export function nextEmpty(players: readonly string[], values: Values, hole: string, after: string | null = null): string | null {
  const from = after === null ? 0 : players.indexOf(after) + 1;
  return [...players.slice(from), ...players.slice(0, from)].find((id) => values[id]?.[hole] === undefined) ?? null;
}

type Holes = readonly Pick<ScoreUnit, "label">[];
type Entered = readonly { label: string; value: unknown; at?: string }[];

/** Whether the round began past the first hole, by its earliest score. One still on this phone has no time yet, so it's the latest. */
function startedLater(units: Holes, scores: Entered): boolean {
  const when = (s: Entered[number]) => (s.at ? Date.parse(s.at) : Infinity);
  const entered = scores.filter((s) => s.value !== null);
  const earliest = Math.min(...entered.map(when));
  return entered.length > 0 && !entered.some((s) => s.label === units[0].label && when(s) === earliest);
}

/** After the last hole of a round that began on 10, there's still the front nine: a hole nobody has a score on. */
export function goesRound(units: Holes, players: readonly string[], values: Values, scores: Entered): boolean {
  return startedLater(units, scores) && units.slice(0, -1).some((u) => players.every((id) => values[id]?.[u.label] === undefined));
}

/**
 * The hole a round is on, by its place among the holes: the last one with a score, or the one after it once these
 * players are all in. By the last score and not the first gap, so a round that starts on 10 stays there. Once that
 * round is in on the last hole it goes on from the first (Zach, 28 Dec): up to the first hole nobody has a score on.
 */
export function holeInPlay(units: Holes, players: readonly string[], values: Values, scores: Entered): number {
  const end = units.length - 1;
  const isIn = (at: number) => nextEmpty(players, values, units[at].label) === null;
  const last = units.findLastIndex((u) => players.some((id) => values[id]?.[u.label] !== undefined));
  if (last < 0) return 0;
  if (!isIn(last)) return last;
  if (last < end) return last + 1;
  if (!startedLater(units, scores)) return end;
  const empty = units.findIndex((u) => players.every((id) => values[id]?.[u.label] === undefined));
  if (empty > 0 && !isIn(empty - 1)) return empty - 1;
  if (empty >= 0) return empty;
  // Every hole has been reached: the last one with someone missing, or the round is in.
  const missing = units.findLastIndex((_, at) => !isIn(at));
  return missing < 0 ? end : missing;
}

/**
 * Where the keypad's Next goes once everyone is in on the hole at `at` (Zach, 29 Dec): the next hole, so the keypad
 * never leaves between holes, and 10 to 18 goes on to 1. From a hole that was already full (`fixing` an old score), or
 * when the next hole is full, the hole in play. Null: it stays, because no hole is left to go to.
 */
export function holeAfter(units: Holes, players: readonly string[], values: Values, scores: Entered, at: number, fixing: boolean): number | null {
  const playing = holeInPlay(units, players, values, scores);
  const next = at < units.length - 1 ? at + 1 : goesRound(units, players, values, scores) ? 0 : null;
  if (next !== null && (!fixing || playing === at) && nextEmpty(players, values, units[next].label) !== null) return next;
  return playing === at ? null : playing;
}

/**
 * After Next while a full hole of a round that's all in is put right (Zach, 29 Dec): the players after `from`, then
 * anyone with nothing on it, as after a match won early. A `correcting` one goes on through the holes, filled or not. An
 * empty box at the end of a hole stays, as it does in a live round. Null: that was the last, and nobody is next.
 */
export function nextFixed(units: Holes, players: readonly string[], values: Values, at: number, from: string, correcting: boolean): { at: number; id: string } | null {
  const later = players[players.indexOf(from) + 1];
  if (later) return { at, id: later };
  const { label } = units[at];
  if (!correcting) {
    const id = nextEmpty(players, values, label, from);
    return id === null ? null : { at, id };
  }
  if (values[from]?.[label] === undefined) return { at, id: from };
  return at < units.length - 1 ? { at: at + 1, id: players[0] } : null;
}

/** What a round is entered as, a hole at a time: scores, who won the hole, or who won its skin. */
export interface RoundEntry {
  kind: EntryKind;
  /** Whose: the players, a match's sides, the match, or the skins group. */
  ids: string[];
  values: Record<string, Record<string, EntryValue>>;
  entered: { label: string; value: EntryValue | null; at?: string }[];
  /** The holes, and the scores where there are any. */
  card: StrokeCard;
}
export function roundEntry(game: PlayedGame): RoundEntry {
  if (game.gameTypeId === "gtt_match_play" && game.entryMode === "score") {
    const sides = sidesOf(game, game.matches[0]) ?? [];
    const card = strokeCard({ ...game, players: sides });
    return { kind: "score", ids: sides.map((s) => s.id), values: card.values, entered: game.scores, card };
  }
  const card = strokeCard(game);
  const single = (kind: EntryKind, id: string | undefined, entered: { label: string; value: EntryValue; at?: string }[]): RoundEntry => ({
    kind, ids: id ? [id] : [], values: id ? { [id]: Object.fromEntries(entered.map((e) => [e.label, e.value])) } : {}, entered, card,
  });
  if (game.gameTypeId === "gtt_match_play") {
    const id = game.matches[0]?.id;
    return single("hole", id, game.holes.filter((h) => h.matchId === id).map((h) => ({ label: String(h.hole), value: h.result, at: h.at })));
  }
  if (game.gameTypeId === "gtt_skins") {
    const id = game.players.find((p) => p.groupId)?.groupId ?? undefined;
    return single("skin", id, game.skins.filter((s) => s.groupId === id).map((s) => ({ label: String(s.hole), value: { result: s.result, winnerId: s.winnerId }, at: s.at })));
  }
  return { kind: "score", ids: game.players.map((p) => p.id), values: card.values, entered: game.scores, card };
}

type Tapped = Readonly<Record<string, EntryValue | null>>;
/** The game with what has been tapped on one hole and not sent yet. */
export function withTapped(game: PlayedGame, kind: EntryKind, hole: string, tapped: Tapped): PlayedGame {
  const entries = Object.entries(tapped);
  if (!entries.length) return game;
  const n = Number(hole);
  const set = entries.flatMap(([id, value]) => (value === null ? [] : [{ id, value }]));
  if (kind === "hole") return { ...game, holes: [...game.holes.filter((h) => !(h.hole === n && h.matchId in tapped)), ...set.map(({ id, value }) => ({ matchId: id, hole: n, result: value as PlayedGame["holes"][number]["result"] }))] };
  if (kind === "skin") return { ...game, skins: [...game.skins.filter((s) => !(s.hole === n && s.groupId in tapped)), ...set.map(({ id, value }) => ({ groupId: id, hole: n, ...(value as { result: "won" | "tied"; winnerId: string | null }) }))] };
  return { ...game, scores: [...game.scores.filter((s) => !(s.label === hole && s.unitId in tapped)), ...set.map(({ id, value }) => ({ unitId: id, label: hole, value: value as number }))] };
}

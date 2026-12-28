import type { ScoreUnit } from "@/components/games/types";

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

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

/** Gross scores by player and then by hole, as `strokeCard` has them. */
type Values = Record<string, Record<string, number>>;

/** The next player with nothing on this hole, going round from `after`. Null: everyone is in. */
export function nextEmpty(players: readonly string[], values: Values, hole: string, after: string | null = null): string | null {
  const from = after === null ? 0 : players.indexOf(after) + 1;
  return [...players.slice(from), ...players.slice(0, from)].find((id) => values[id]?.[hole] === undefined) ?? null;
}

/**
 * The hole a round is on, by its place among the holes: the last one with a score, or the one after it once these
 * players are all in. By the last score and not the first gap, so a round that starts on 10 stays there.
 */
export function holeInPlay(units: readonly Pick<ScoreUnit, "label">[], players: readonly string[], values: Values): number {
  const last = units.findLastIndex((u) => players.some((id) => values[id]?.[u.label] !== undefined));
  if (last < 0) return 0;
  return nextEmpty(players, values, units[last].label) === null ? Math.min(last + 1, units.length - 1) : last;
}

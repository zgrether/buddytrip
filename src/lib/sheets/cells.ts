import type { GameScore } from "@/lib/playedGame";

/** Moving around a sheet: which cell is next. A round is its number, from 1. */
export interface SheetCell {
  unitId: string;
  round: number;
}

/** Where play is: the first empty cell after the last one filled in the last round, or a new round. */
export function whereNext(units: readonly string[], scores: readonly GameScore[], rounds: number): SheetCell | null {
  if (!units.length) return null;
  const filled = new Set(scores.filter((s) => s.label === String(rounds) && s.value !== null).map((s) => s.unitId));
  const next = units[units.findLastIndex((u) => filled.has(u)) + 1];
  return rounds > 0 && next ? { unitId: next, round: rounds } : { unitId: units[0], round: rounds + 1 };
}

/**
 * After Next on `from`: along the row, past what's filled in. A round fixed after the table moved on goes back to
 * where play is. `scores` already holds what was just entered.
 */
export function cellAfter(from: SheetCell, units: readonly string[], scores: readonly GameScore[], rounds: number): SheetCell | null {
  if (from.round >= rounds) {
    const filled = new Set(scores.filter((s) => s.label === String(from.round) && s.value !== null).map((s) => s.unitId));
    const next = units.slice(units.indexOf(from.unitId) + 1).find((u) => !filled.has(u));
    if (next) return { unitId: next, round: from.round };
    // Nobody has a score in the empty round at the bottom, so there is no round after it.
    return { unitId: units[0], round: from.round > rounds ? from.round : from.round + 1 };
  }
  return whereNext(units, scores, rounds);
}

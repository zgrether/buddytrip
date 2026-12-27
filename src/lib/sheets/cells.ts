import type { GameScore } from "@/lib/playedGame";
import { START_ROUND } from "./result";

/** Moving around a sheet: which cell is next. A round is its number, from 1; 0 is the starting numbers. */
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

/** After Next on `from`. A cell with a score goes back to where play is, and an empty one is skipped. */
export function cellAfter(from: SheetCell, units: readonly string[], scores: readonly GameScore[], rounds: number): SheetCell | null {
  if (from.round === START_ROUND) return whereNext(units, scores, rounds);
  const label = String(from.round);
  const filled = new Set(scores.filter((s) => s.label === label && s.value !== null).map((s) => s.unitId));
  if (from.round < rounds || filled.has(from.unitId)) return whereNext(units, scores, rounds);
  const next = units.slice(units.indexOf(from.unitId) + 1).find((u) => !filled.has(u));
  if (next) return { unitId: next, round: from.round };
  // Nobody has a score in the empty round at the bottom, so there is no round after it.
  return { unitId: units[0], round: from.round > rounds ? from.round : from.round + 1 };
}

/** After Next while a finished game's scores are corrected: along the row, then the next round, and no further. */
export function correctionAfter(from: SheetCell, units: readonly string[], rounds: number): SheetCell {
  const next = units[units.indexOf(from.unitId) + 1];
  if (next) return { unitId: next, round: from.round };
  return from.round < rounds ? { unitId: units[0], round: from.round + 1 } : from;
}

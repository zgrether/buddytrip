import type { GameScore } from "@/lib/playedGame";
import type { EntryPattern, SheetRules } from "./library";

/**
 * Where a sheet stands, worked out from its rules alone (GAME_LOOP.md section 5). The live sheet, the Finish row
 * and the server's `finish` all ask this, so they can't disagree.
 */

/** The label of a late joiner's starting number: a score, part of their total and enough to be ranked by, but not a round. */
export const START_LABEL = "start";

/** The starting numbers' row on a sheet, above round 1. */
export const START_ROUND = 0;
export const labelOf = (round: number): string => (round === START_ROUND ? START_LABEL : String(round));
export const roundOf = (label: string): number => (label === START_LABEL ? START_ROUND : Number(label));

type Round = ReadonlyMap<string, number>;
/** What each entry in a round is worth, by entry pattern. Counting up, a round is worth what was typed. */
export type RoundPoints = (round: Round) => Round;
export const ROUND_POINTS: Record<EntryPattern, RoundPoints> = { count_up: (round) => round };

export interface SheetPlace {
  unitId: string;
  total: number;
  /** Equal totals share a place, and the next one is skipped: 1, 1, 3. */
  place: number;
}
export interface SheetState {
  /** The last round with a score in it. 0 before the first. */
  rounds: number;
  /** Everyone's total, with a score or without. */
  totals: Record<string, number>;
  /** Best first. Someone with nothing saved, no round and no starting number, isn't in it. */
  places: SheetPlace[];
  /** The rules say it's over. Never true when a person has to say so. */
  over: boolean;
}

/** `units` are the players, or the partners' groups, in the order they take their turns. */
export function sheetState(rules: SheetRules, units: readonly string[], scores: readonly GameScore[], points: RoundPoints = ROUND_POINTS[rules.entry]): SheetState {
  const inGame = new Set(units);
  const rounds: Map<string, number>[] = [];
  const totals = new Map(units.map((u) => [u, rules.startsAt]));
  const scored = new Set<string>();
  for (const { unitId, label, value } of scores) {
    if (value === null || !inGame.has(unitId)) continue;
    if (label === START_LABEL) {
      totals.set(unitId, value);
      scored.add(unitId);
    }
    if (/^[1-9]\d*$/.test(label)) (rounds[Number(label) - 1] ??= new Map()).set(unitId, value);
  }
  const last = rounds.length;

  const direction = rules.counts === "up" ? 1 : -1;
  /** How far past the end a total is: 0 is on it. */
  const past = (total: number) => (rules.endsWhen === "total" ? (total - rules.endsAt!) * direction : -1);
  let first: { round: number; seat: number } | null = null;
  for (let r = 0; r < last; r++) {
    const worth = points(rounds[r] ?? new Map());
    units.forEach((unit, seat) => {
      const value = worth.get(unit);
      if (value === undefined) return;
      scored.add(unit);
      const total = totals.get(unit)! + value * direction;
      if (rules.landing === "exact" && past(total) > 0) return;
      totals.set(unit, total);
      if (past(total) >= 0) first ??= { round: r, seat };
    });
  }

  const better = rules.wins === "highest" ? -1 : 1;
  const ranked = units.filter((u) => scored.has(u)).map((unitId) => ({ unitId, total: totals.get(unitId)! })).sort((a, b) => (a.total - b.total) * better);
  const places = ranked.map((p) => ({ ...p, place: ranked.findIndex((q) => q.total === p.total) + 1 }));

  /** A blank in a round the table has moved on from counts as a turn taken. */
  const taken = (round: number, unit: string) => round < last - 1 || !!rounds[round]?.has(unit);
  const roundDone = last > 0 && units.every((u) => taken(last - 1, u));
  const ended = (): boolean => {
    if (rules.endsWhen === "called") return false;
    if (rules.endsWhen === "rounds") return roundDone && last >= rules.endsAt!;
    if (!first) return false;
    const { round, seat } = first;
    if (rules.endsHow === "at_once") return true;
    if (rules.endsHow === "finish_round") return roundDone;
    return units.every((u, i) => i === seat || taken(i > seat ? round : round + 1, u));
  };
  const lead = ranked.length > 1 ? Math.abs(ranked[0].total - ranked[1].total) : Infinity;
  const enough = lead >= rules.winBy || (lead === 0 && rules.winBy === 1 && rules.ties === "shared");

  return { rounds: last, totals: Object.fromEntries(totals), places, over: ended() && enough };
}

/** Who a sheet's scores belong to: the partners' groups where there are any, and otherwise the players. */
export const sheetUnits = (rules: SheetRules, game: { players: readonly { id: string }[]; groups: readonly { id: string }[] }): string[] =>
  (rules.sides !== "each" && game.groups.length ? game.groups : game.players).map((u) => u.id);

/** A player's name, or the partners' two. */
export function unitName(game: { players: readonly { id: string; name: string; groupId: string | null }[]; groups: readonly { id: string; name: string | null }[] }, unitId: string): string {
  const player = game.players.find((p) => p.id === unitId);
  if (player) return player.name;
  return game.groups.find((g) => g.id === unitId)?.name ?? game.players.filter((p) => p.groupId === unitId).map((p) => p.name).join(" & ");
}

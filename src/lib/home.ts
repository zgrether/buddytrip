import type { Entered } from "./entryOrder";
import type { ClearedCell, GameScore, PlayedGame } from "./playedGame";
import { rulesOf } from "./sheets/library";
import { roundOf, sheetState, sheetUnits, START_ROUND } from "./sheets/result";
import type { CrewColor, CrewMark } from "./storedNames";

/**
 * What goes where on Home (P1-19; "Home: the rules" in REDESIGN_PLAN.md). Pure, so the server and a screen that
 * already holds the rows give the same answer.
 *
 * `today` is the reader's own date, as YYYY-MM-DD: at 11 PM in Denver a trip that starts tomorrow hasn't started.
 */

export interface HomeItem {
  id: string;
  kind: "game" | "competition" | "trip";
  title: string | null;
  /** The thing's own status. A trip has its competition's, or "trip" without one. */
  state: string;
  /** A competition still In planning (D36 (2)). */
  locked: boolean;
  startsOn: string | null;
  endsOn: string | null;
  /** For a finished game, when it finished. */
  at: string;
  crew: { id: string; name: string; color: CrewColor; mark: CrewMark } | null;
  gameTypeId: string | null;
  /** Which score sheet it is played on. */
  sheet: string | null;
  /** Null for anything but a game. */
  game: HomeGame | null;
}

/** What Home knows of a game: enough for its card, and to draw its sheet before the sheet has been read. */
export interface HomeGame {
  config: PlayedGame["config"];
  /** In the order they sit. */
  players: { id: string; name: string; groupId: string | null }[];
  groups: { id: string; name: string | null }[];
  /** Which player is the signed-in person. */
  meId: string | null;
  /** They run it. */
  manage: boolean;
  /** Finished, and open for a correction. */
  correctionsOpen: boolean;
  scores: GameScore[];
  /** Cleared since Home was read. */
  clears?: ClearedCell[];
}

/** A person's own score in a live game, and how many rounds they have one in. Null when they have none yet. */
export function ownStanding(game: HomeGame): { total: number; thru: number } | null {
  const rules = rulesOf(game.config);
  const units = sheetUnits(rules, game);
  const me = game.players.find((p) => p.id === game.meId);
  const unit = units.find((u) => u === me?.id || (!!me?.groupId && u === me.groupId));
  const thru = game.scores.filter((s) => s.unitId === unit && s.value !== null && roundOf(s.label) !== START_ROUND).length;
  return unit && thru ? { total: sheetState(rules, units, game.scores).totals[unit], thru } : null;
}

/** Home with a live message's scores in one of its games. */
export function withScores<H extends { current: HomeItem[] }>(home: H, gameId: string, change: (game: Entered) => Entered): H {
  return {
    ...home,
    current: home.current.map((i) => {
      if (i.id !== gameId || !i.game) return i;
      const { scores, clears } = change({ scores: i.game.scores, clears: i.game.clears, holes: [], skins: [] });
      return { ...i, game: { ...i.game, scores, clears } };
    }),
  };
}

export const COMING_UP = 2;
/** The last finished games, every one a row of its own (Zach, 27 Dec). */
export const RECENT = 3;

/** On now: it is live, or today is one of its days. */
export function isCurrent(event: Pick<HomeItem, "kind" | "state" | "startsOn" | "endsOn">, today: string): boolean {
  if (event.state === "active") return true;
  if (event.kind === "competition" && event.state !== "upcoming") return false;
  const start = event.startsOn ?? event.endsOn;
  const end = event.endsOn ?? event.startsOn;
  return !!start && !!end && start <= today && today <= end;
}

/** Live games, then what is on today, then games ready for play. */
export function currentItems(openGames: HomeItem[], events: HomeItem[], today: string): HomeItem[] {
  return [
    ...openGames.filter((g) => g.state === "active"),
    ...events.filter((e) => isCurrent(e, today)),
    ...openGames.filter((g) => g.state === "pending"),
  ];
}

/** The next dated events, soonest first. */
export function comingUp(events: HomeItem[], today: string): HomeItem[] {
  return events
    .filter((e) => !isCurrent(e, today) && e.startsOn !== null && e.startsOn > today && (e.kind === "trip" || e.state === "upcoming"))
    .sort((a, b) => a.startsOn!.localeCompare(b.startsOn!) || a.id.localeCompare(b.id))
    .slice(0, COMING_UP);
}

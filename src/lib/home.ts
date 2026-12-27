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
  /** Who is in a game, in the order they sit. */
  players: string[];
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

import { withEntries, type Entered } from "./entryOrder";
import { onThisPhone } from "./entrySaver";
import { golfLine, isGolf } from "./golf";
import type { GameMatch, PlayedGame } from "./playedGame";
import { rulesFor, rulesOf, sheetById } from "./sheets/library";
import { scoreText } from "@/components/parts/scoreText";
import { sheetState, sheetUnits, unitName } from "./sheets/result";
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
export interface HomeGame extends Pick<PlayedGame, "entryMode" | "config" | "modifiers" | "scorecardSchema" | "scores" | "holes" | "skins" | "clears"> {
  /** In the order they sit. */
  players: { id: string; name: string; groupId: string | null; strokes: number | null }[];
  groups: { id: string; name: string | null; strokes: number | null }[];
  matches: GameMatch[];
  /** Which player is the signed-in person. */
  meId: string | null;
  /** They run it. */
  manage: boolean;
  /** Finished, and open for a correction. */
  correctionsOpen: boolean;
  /** It has special rules to read. */
  hasRules: boolean;
}

/** A game as far as Home knows it. */
export const playedOf = (known: HomeItem | null): PlayedGame => ({
  id: known?.id ?? "", crewId: known?.crew?.id ?? null, tripId: null, competitionId: null, gameTypeId: known?.gameTypeId ?? null, sheet: known?.sheet ?? null,
  name: known?.title ?? null, status: (known?.state as PlayedGame["status"] | undefined) ?? "active", scoringEnabled: true, correctionsOpen: !!known?.game?.correctionsOpen,
  entryMode: known?.game?.entryMode ?? "score", config: known?.game?.config ?? {}, modifiers: known?.game?.modifiers ?? {}, scorecardSchema: known?.game?.scorecardSchema ?? null,
  players: (known?.game?.players ?? []).map((p) => ({ ...p, personId: null, mark: null, avatarUrl: null, seat: null })),
  groups: (known?.game?.groups ?? []).map((g) => ({ ...g, teeTime: null })),
  matches: known?.game?.matches ?? [], scores: known?.game?.scores ?? [], holes: known?.game?.holes ?? [], skins: known?.game?.skins ?? [],
});

/**
 * A game just started, as Home will have it: what `play.start` was sent, and the players' names in the order they sit.
 * Its sheet is drawn from this until the game has been read.
 */
export function startedItem({ gameId, gameTypeId, sheet, setup }: Started, names: readonly string[], crew: HomeItem["crew"]): HomeItem {
  const definition = sheetById(sheet);
  return {
    id: gameId, kind: "game", title: setup.name ?? null, state: "active", locked: false, startsOn: null, endsOn: null, at: new Date().toISOString(), crew, gameTypeId, sheet: sheet ?? null,
    game: {
      entryMode: setup.entryMode ?? "score", config: definition ? { rules: rulesFor(definition) } : (setup.config ?? {}), modifiers: setup.modifiers ?? {},
      scorecardSchema: (setup.scorecardSchema ?? null) as HomeGame["scorecardSchema"],
      players: (setup.players ?? []).map((p, i) => ({ id: p.id, name: names[i] ?? "", groupId: p.groupId ?? null, strokes: p.strokes ?? null })),
      groups: (setup.groups ?? []).map((g) => ({ id: g.id, name: null, strokes: g.strokes ?? null })),
      matches: (setup.matches ?? []).map((m) => ({ id: m.id, number: m.number ?? null, aId: m.aPlayerId ?? m.aGroupId ?? null, bId: m.bPlayerId ?? m.bGroupId ?? null })),
      scores: [], holes: [], skins: [], meId: null, manage: true, correctionsOpen: false, hasRules: false,
    },
  };
}
type Id = string | null | undefined;
interface Started {
  gameId: string;
  gameTypeId: string;
  sheet?: string | null;
  setup: {
    name?: string | null;
    entryMode?: HomeGame["entryMode"];
    config?: HomeGame["config"];
    modifiers?: HomeGame["modifiers"];
    scorecardSchema?: Record<string, unknown> | null;
    players?: { id: string; groupId?: Id; strokes?: number | null }[];
    groups?: { id: string; strokes?: number | null }[];
    matches?: { id: string; number?: number | null; aPlayerId?: Id; aGroupId?: Id; bPlayerId?: Id; bGroupId?: Id }[];
  };
}

export interface Standings {
  /** Best first. */
  standings: { name: string; score: string }[];
  /** Everyone playing, with a score or without. */
  of: number;
  /** Stays however little room there is: "thru 7". */
  last: string | null;
}
/** Who's winning a live game: everyone with a score, and how many are playing. Null before there is anything to say. */
export function standingsOf(item: HomeItem): Standings | null {
  const game = playedOf(item);
  if (isGolf(game)) return golfLine(game);
  const rules = rulesOf(game.config);
  const units = sheetUnits(rules, game);
  const { places } = sheetState(rules, units, game.scores);
  return places.length ? { standings: places.map((p) => ({ name: unitName(game, p.unitId), score: scoreText(p.total) })), of: units.length, last: null } : null;
}

/** A game's card with what this phone entered and the server's copy may not have. A first score makes it live. */
export function withPhone(item: HomeItem, accountId: string): HomeItem {
  if (!item.game || typeof window === "undefined") return item;
  const mine = onThisPhone(accountId, item.id, window.localStorage);
  if (!mine.length) return item;
  const game = withEntries(item.game, mine);
  const scored = game.scores.length + game.holes.length + game.skins.length > 0;
  return { ...item, state: item.state === "pending" && scored ? "active" : item.state, game };
}

/** Home with a live message's scores, hole winners or skins in one of its games. */
export function withScores<H extends { current: HomeItem[] }>(home: H, gameId: string, change: (game: Entered) => Entered): H {
  return {
    ...home,
    current: home.current.map((i) => {
      if (i.id !== gameId || !i.game) return i;
      return { ...i, game: change(i.game) };
    }),
  };
}

/** Home with one of its finished games opened for corrections, or closed again. */
export const withCorrection = <H extends { recent: HomeItem[] }>(home: H, gameId: string, correctionsOpen: boolean): H => ({
  ...home,
  recent: home.recent.map((i) => (i.id === gameId && i.game ? { ...i, game: { ...i.game, correctionsOpen } } : i)),
});

/** A row of Your games. */
export interface FinishedGame extends Pick<HomeItem, "id" | "title" | "at" | "crew" | "gameTypeId" | "sheet"> {
  /** Whoever came first, from the stored result. A pair or a side is every name in it. */
  winners: string[];
  /** Two or more shared first. */
  tied: boolean;
  /** A match's: "3&2". */
  margin: string | null;
  /** Open for corrections, so none of that is shown. */
  correctionsOpen: boolean;
}
/** In place of a crew's id. */
export const NO_CREW = "none";

/** A list that is newest first, by month where the reader is. */
export function byMonth<T extends { at: string }>(games: readonly T[], monthOf: (at: Date) => string): { month: string; games: T[] }[] {
  const months: { month: string; games: T[] }[] = [];
  for (const g of games) {
    const month = monthOf(new Date(g.at));
    if (months.at(-1)?.month === month) months.at(-1)!.games.push(g);
    else months.push({ month, games: [g] });
  }
  return months;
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

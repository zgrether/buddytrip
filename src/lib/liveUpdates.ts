import { timeOf, withEntries, type Entered, type Held } from "./entryOrder";
import { coalesceInvalidation } from "./invalidationCoalescer";
import type { LiveListener, LiveMessage } from "./liveChannel";
import type { PlayedGame } from "./playedGame";
import { GAME_STATUSES, type GameStatus } from "./storedNames";

/**
 * What a live message does to what is on screen (P1-33). The hooks are in `src/hooks/useLive.ts`; this has no
 * React in it, so it can be tested as it is.
 *
 * It only ever changes the copy of what the server said. A person's own entry sits on top of that copy, and the
 * score screen's reconcile (`reconcileCells`) keeps a cell they are saving over anything that arrives, whether it
 * came in a message or a refetch.
 */

type LiveGame = PlayedGame & { startedAt: string | null };

interface Cell {
  playerId: string | null;
  playGroupId: string | null;
  unit: string;
  /** Null: cleared. */
  value: number | null;
  /** When it was entered or cleared. */
  at: string;
}

/** Who won a hole of a match, or of skins (migration 014). */
interface Outcome {
  matchId: string | null;
  groupId: string | null;
  hole: number;
  /** Null: cleared. */
  result: string | null;
  winnerId: string | null;
  at: string;
}

/**
 * The change a game's message carries, or null when it only says to look again. `matches` carries stored results,
 * which a screen works out from the scores it already has (`matchStates`).
 */
export function gameChange(message: LiveMessage): (<G extends LiveGame>(game: G) => G) | null {
  const scored = entriesChange(message);
  if (scored) return scored;
  if (message.kind === "game" && GAME_STATUSES.includes(message.status as GameStatus)) {
    // A correction that opens or closes waits for the read that follows. A canceled one's scores went back, which the
    // message doesn't have, and the finished game would show the wrong winner until they're in (P3-16).
    const open = message.correctionsOpen === true;
    return (game) => (game.status === "complete" && message.status === "complete" && game.correctionsOpen !== open ? game : {
      ...game,
      status: message.status as GameStatus,
      scoringEnabled: message.scoringEnabled === true,
      correctionsOpen: open,
      startedAt: (message.startedAt as string | null) ?? null,
    });
  }
  if (message.kind === "matches") return (game) => game;
  return null;
}

/** The scores, hole winners or skins a message carries, or null. */
export const entriesChange = (message: LiveMessage) => scoresChange(message) ?? outcomesChange(message);

function scoresChange(message: LiveMessage): (<G extends Entered>(game: G) => G) | null {
  if (message.kind !== "scores" || !Array.isArray(message.cells)) return null;
  const cells = message.cells as Cell[];
  return (game) => withCells(game, cells);
}

/** The hole winners and skins a message carries, or null. One about many holes carries none. */
function outcomesChange(message: LiveMessage): (<G extends Entered>(game: G) => G) | null {
  if (message.kind !== "outcomes" || !Array.isArray(message.cells)) return null;
  const entries = (message.cells as Outcome[]).flatMap(({ matchId, groupId, hole, result, winnerId, at }): Held[] => {
    const cell = { label: String(hole), at: timeOf(at), said: at };
    if (matchId) return [{ ...cell, kind: "hole", unitId: matchId, value: result as Held["value"] }];
    return groupId ? [{ ...cell, kind: "skin", unitId: groupId, value: result === null ? null : { result: result as "won" | "tied", winnerId } }] : [];
  });
  return (game) => withEntries(game, entries);
}

/** A message older than what is shown, or than the game's reset, changes nothing: a read may have brought those first. */
const withCells = <G extends Entered>(game: G, cells: Cell[]): G =>
  withEntries(game, cells.flatMap(({ playerId, playGroupId, unit, value, at }) => {
    const unitId = playerId ?? playGroupId;
    return unitId ? [{ kind: "score" as const, unitId, label: unit, value, at: timeOf(at), said: at }] : [];
  }));

/**
 * Refetch, or wait for the read that is on its way and then refetch. That read may have been answered before the
 * change, and TanStack Query ignores a refetch asked for while a query's first read is still running.
 */
export function lookAgain(key: string, fetching: () => boolean, refetch: () => void): void {
  if (fetching()) coalesceInvalidation(key, () => lookAgain(key, fetching, refetch));
  else refetch();
}

/** Home's reads, whoever asks for one. */
export const HOME_KEY = "live:home";

/** The one cached game a listener keeps up to date. */
export interface GameCache {
  update: (change: <G extends LiveGame>(game: G) => G) => void;
  fetching: () => boolean;
  refetch: () => void;
}

export function gameListener(gameId: string, cache: GameCache): LiveListener {
  const key = `live:game:${gameId}`;
  const now = () => lookAgain(key, () => cache.fetching(), () => cache.refetch());
  const soon = () => coalesceInvalidation(key, now);
  return {
    onMessage(message) {
      const change = gameChange(message);
      if (change) cache.update(change);
      // A game that opened, finished or was reset has more to it than the message says. And a read on its way may
      // put back what the message just changed.
      if (!change || message.kind === "game" || cache.fetching()) soon();
    },
    onCatchUp: (why) => (why === "woke" ? now() : soon()),
  };
}

/** A finished game on Home, whose row says only whether it's open for corrections. */
export interface FinishedCache {
  /** It's one of the finished ones now: a game that finishes keeps its listener. */
  has: () => boolean;
  correcting: (open: boolean) => void;
  fetching: () => boolean;
}

/**
 * One of the games on Home. What is entered goes straight in; for anything else, and after joining, Home reads itself again.
 * Waking is left to Home's own topic, so twenty games don't ask twenty times. A finished one reads nothing: its message has
 * all its row shows, and Home's own topic says the rest. Only a read on its way, which may put the old row back, is followed by another.
 */
export function homeGameListener(update: (change: <G extends Entered>(game: G) => G) => void, lookSoon: () => void, finished?: FinishedCache): LiveListener {
  return {
    onMessage(message) {
      if (finished?.has()) {
        if (message.kind !== "game" || message.status !== "complete") return;
        finished.correcting(message.correctionsOpen === true);
        if (finished.fetching()) lookSoon();
        return;
      }
      const change = entriesChange(message);
      if (change) update(change);
      else if (message.kind !== "matches") lookSoon();
    },
    onCatchUp: (why) => void (why === "joined" && !finished?.has() && lookSoon()),
  };
}

/** For a topic whose messages only say what to look at again: `refetch` by the message's name, or everything. */
export function signalListener(topic: string, refetch: (kind: string | null) => void): LiveListener {
  return {
    onMessage: ({ kind }) => coalesceInvalidation(`live:${topic}:${kind}`, () => refetch(kind)),
    onCatchUp: (why) => (why === "woke" ? refetch(null) : coalesceInvalidation(`live:${topic}`, () => refetch(null))),
  };
}

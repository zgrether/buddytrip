import { coalesceInvalidation } from "./invalidationCoalescer";
import type { LiveListener, LiveMessage } from "./liveChannel";
import type { GameScore, PlayedGame } from "./playedGame";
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
}

/**
 * The change a game's message carries, or null when it only says to look again. `matches` carries stored results,
 * which a screen works out from the scores it already has (`matchStates`).
 */
export function gameChange(message: LiveMessage): (<G extends LiveGame>(game: G) => G) | null {
  if (message.kind === "scores" && Array.isArray(message.cells)) {
    const cells = message.cells as Cell[];
    return (game) => ({ ...game, scores: withCells(game.scores, cells) });
  }
  if (message.kind === "game" && GAME_STATUSES.includes(message.status as GameStatus)) {
    return (game) => ({
      ...game,
      status: message.status as GameStatus,
      scoringEnabled: message.scoringEnabled === true,
      correctionsOpen: message.correctionsOpen === true,
      startedAt: (message.startedAt as string | null) ?? null,
    });
  }
  if (message.kind === "matches") return (game) => game;
  return null;
}

function withCells(scores: GameScore[], cells: Cell[]): GameScore[] {
  const key = (unitId: string, label: string) => `${unitId}|${label}`;
  const next = new Map(scores.map((s) => [key(s.unitId, s.label), s]));
  for (const { playerId, playGroupId, unit, value } of cells) {
    const unitId = playerId ?? playGroupId;
    if (!unitId) continue;
    if (value === null) next.delete(key(unitId, unit));
    else next.set(key(unitId, unit), { unitId, label: unit, value });
  }
  return [...next.values()];
}

/**
 * Refetch, or wait for the read that is on its way and then refetch. That read may have been answered before the
 * change, and TanStack Query ignores a refetch asked for while a query's first read is still running.
 */
export function lookAgain(key: string, fetching: () => boolean, refetch: () => void): void {
  if (fetching()) coalesceInvalidation(key, () => lookAgain(key, fetching, refetch));
  else refetch();
}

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

/** For a topic whose messages only say what to look at again: `refetch` by the message's name, or everything. */
export function signalListener(topic: string, refetch: (kind: string | null) => void): LiveListener {
  return {
    onMessage: ({ kind }) => coalesceInvalidation(`live:${topic}:${kind}`, () => refetch(kind)),
    onCatchUp: (why) => (why === "woke" ? refetch(null) : coalesceInvalidation(`live:${topic}`, () => refetch(null))),
  };
}

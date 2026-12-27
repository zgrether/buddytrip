"use client";

import { useEffect } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { listen, liveTopic, type LiveMessage } from "@/lib/liveChannel";
import { gameListener, lookAgain, signalListener } from "@/lib/liveUpdates";
import type { GameStatus } from "@/lib/storedNames";
import { trpc } from "@/lib/trpc-client";

/**
 * A screen keeps itself up to date by calling the hook for what it shows, and reading with `LIVE_QUERY`
 * (P1-33). Any number of components may ask for the same thing: they share one channel, closed when the last one
 * goes. Without an id yet, nothing is joined.
 */

type Id = string | null | undefined;

/** Every cached page under this key. */
const refetch = (queries: QueryClient, queryKey: QueryKey) =>
  lookAgain(`live:${JSON.stringify(queryKey)}`, () => queries.isFetching({ queryKey }) > 0, () => void queries.invalidateQueries({ queryKey }));

/** Saves of a game's setup. One on its way shows what it changes already, so a read waits for it. */
export const setupSaves = (gameId: string) => ["play.setup", gameId];

/** One game: scores arrive in the message, anything else is read again. */
export function useLiveGame(gameId: Id): void {
  const utils = trpc.useUtils();
  const queries = useQueryClient();
  useEffect(() => {
    if (!gameId) return;
    const queryKey = getQueryKey(trpc.play.get, { gameId }, "query");
    return listen(
      liveTopic("game", gameId),
      gameListener(gameId, {
        update: (change) => utils.play.get.setData({ gameId }, (game) => game && change(game)),
        fetching: () => queries.isFetching({ queryKey, exact: true }) > 0 || queries.isMutating({ mutationKey: setupSaves(gameId) }) > 0,
        refetch: () => void utils.play.get.invalidate({ gameId }),
      }),
    );
  }, [gameId, utils, queries]);
}

/** A crew's page: who is in it, and its own games. */
export function useLiveCrew(crewId: Id): void {
  const queries = useQueryClient();
  useEffect(() => {
    if (!crewId) return;
    const topic = liveTopic("crew", crewId);
    return listen(
      topic,
      signalListener(topic, (kind) => {
        if (kind === null || kind === "people") {
          refetch(queries, getQueryKey(trpc.people.list, { crewId }));
          refetch(queries, getQueryKey(trpc.crews.get, { crewId }));
        }
        if (kind !== "people") refetch(queries, getQueryKey(trpc.lists.crewGames, { crewId } as { crewId: string; status: GameStatus }));
      }),
    );
  }, [crewId, queries]);
}

/** Home. It joins this and nothing else, however much is on it. */
export function useLiveHome(accountId: Id): void {
  const queries = useQueryClient();
  useEffect(() => {
    if (!accountId) return;
    const topic = liveTopic("account", accountId);
    return listen(topic, signalListener(topic, () => refetch(queries, getQueryKey(trpc.home.get))));
  }, [accountId, queries]);
}

/**
 * A competition's board. Its messages are the standings themselves (`standings`, with `stageId` and `rows`) and a
 * game added, removed or changing status. What to do with them comes with the board that reads them (Phase 5);
 * keep both functions stable, or the channel is left and joined on every render.
 */
export function useLiveCompetition(competitionId: Id, onMessage: (message: LiveMessage) => void, onCatchUp: () => void): void {
  useEffect(() => {
    if (!competitionId) return;
    return listen(liveTopic("competition", competitionId), { onMessage, onCatchUp });
  }, [competitionId, onMessage, onCatchUp]);
}

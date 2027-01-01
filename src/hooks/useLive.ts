"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { listen, liveTopic, type LiveMessage } from "@/lib/liveChannel";
import { crewChanged, crewNow, crewPeopleAgain, crewSaves, readAgain as refetch } from "@/lib/crewChange";
import { withCorrection, withScores, type HomeItem } from "@/lib/home";
import { atMostEvery, coalesceInvalidation } from "@/lib/invalidationCoalescer";
import { gameListener, HOME_KEY, homeGameListener, lookAgain, signalListener, type FinishedCache } from "@/lib/liveUpdates";
import { trpc } from "@/lib/trpc-client";

/**
 * A screen keeps itself up to date by calling the hook for what it shows, and reading with `LIVE_QUERY`
 * (P1-33). Any number of components may ask for the same thing: they share one channel, closed when the last one
 * goes. Without an id yet, nothing is joined.
 */

type Id = string | null | undefined;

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

/** Fifty people invited one after another are a read every five seconds on each open phone, and not fifty (Zach, 1 Jan). */
const PEOPLE_EVERY_MS = 5000;

/**
 * A crew's page: its own topic, and that of each game that's on. A score reads nothing. History and Stats are read again
 * where they're on the screen, and otherwise when they next are.
 */
export function useLiveCrew(crewId: Id, gameIds: readonly string[]): void {
  const queries = useQueryClient();
  const queryKey = useMemo(() => getQueryKey(trpc.crewPage.current, { crewId: crewId ?? "" }, "query"), [crewId]);
  const lookSoon = useCallback(() => coalesceInvalidation(`live:crew:${crewId}:current`, () => refetch(queries, queryKey)), [queries, queryKey, crewId]);
  useEffect(() => {
    if (!crewId) return;
    const topic = liveTopic("crew", crewId);
    return listen(
      topic,
      signalListener(topic, (kind) => {
        if (kind === null || kind === "people") {
          atMostEvery(`live:crew:${crewId}:people`, PEOPLE_EVERY_MS, () => crewPeopleAgain(queries, crewId));
        }
        if (kind !== "people") {
          lookSoon();
          refetch(queries, getQueryKey(trpc.crewPage.history, { crewId } as { crewId: string; mine: boolean }));
          refetch(queries, getQueryKey(trpc.crewPage.stats, { crewId }));
        }
      }),
    );
  }, [crewId, queries, lookSoon]);
  useLiveCards(crewId ? gameIds : [], queryKey, lookSoon);
}

/**
 * My crews, on every screen that shows one: a new name, color or icon, and one that is archived, deleted or back. It's the
 * account's own topic, which Home listens to as well.
 */
export function useLiveCrews(accountId: Id): void {
  const queries = useQueryClient();
  useEffect(() => {
    if (!accountId) return;
    return listen(liveTopic("account", accountId), {
      onMessage(message) {
        const now = crewNow(message);
        // Being changed here: what's on the screen is newer than what this says.
        if (now && !(queries.isMutating({ mutationKey: crewSaves(now.crewId) }) && !now.archivedAt && !now.deletedAt)) crewChanged(queries, now);
      },
      // The rest have topics of their own that say so.
      onCatchUp: () => {
        for (const key of [trpc.crewPage.list, trpc.crewPage.archived, trpc.crews.mine]) refetch(queries, getQueryKey(key));
      },
    });
  }, [accountId, queries]);
}

/**
 * Home: its own topic, and that of each game that's on, whose scores are on the cards. A score reads nothing; any
 * number of other changes together read Home once. And that of each finished one, for whether it's open for corrections,
 * which nothing tells the account's own topic. A crew's own changes are `useLiveCrews`'.
 */
export function useLiveHome(accountId: Id, gameIds: readonly string[], finishedIds: readonly string[]): void {
  const queries = useQueryClient();
  const queryKey = useMemo(() => getQueryKey(trpc.home.get), []);
  const look = useCallback(() => lookAgain(HOME_KEY, () => queries.isFetching({ queryKey }) > 0, () => void queries.invalidateQueries({ queryKey })), [queries, queryKey]);
  const lookSoon = useCallback(() => coalesceInvalidation(HOME_KEY, look), [look]);
  useEffect(() => {
    if (!accountId) return;
    return listen(liveTopic("account", accountId), { onMessage: ({ kind }) => void (kind !== "crew" && lookSoon()), onCatchUp: (why) => (why === "woke" ? look() : lookSoon()) });
  }, [accountId, look, lookSoon]);

  const finished = useCallback((id: string): FinishedCache => ({
    has: () => queries.getQueriesData<Finished>({ queryKey }).some(([, home]) => home?.recent.some((g) => g.id === id)),
    correcting: (open) => void queries.setQueriesData<Finished>({ queryKey }, (home) => home && withCorrection(home, id, open)),
    fetching: () => queries.isFetching({ queryKey }) > 0,
  }), [queries, queryKey]);
  useLiveCards(accountId ? [...gameIds, ...finishedIds] : [], queryKey, lookSoon, finished);
}
interface Finished { recent: HomeItem[] }

/** The live games in a list of cards, each on its own topic: `queryKey` is the read that has them, and Home's finished ones. */
function useLiveCards(gameIds: readonly string[], queryKey: QueryKey, lookSoon: () => void, finished?: (id: string) => FinishedCache): void {
  const queries = useQueryClient();
  // A game that comes or goes leaves the others' channels as they are.
  const held = useRef(new Map<string, () => void>());
  const wanted = gameIds.join();
  useEffect(() => {
    const ids = new Set(wanted ? wanted.split(",") : []);
    for (const [id, stop] of held.current) {
      if (ids.has(id)) continue;
      held.current.delete(id);
      stop();
    }
    for (const id of ids) {
      if (held.current.has(id)) continue;
      const update: Parameters<typeof homeGameListener>[0] = (change) =>
        queries.setQueriesData<{ current: HomeItem[] }>({ queryKey }, (cards) => cards && withScores(cards, id, change));
      held.current.set(id, listen(liveTopic("game", id), homeGameListener(update, lookSoon, finished?.(id))));
    }
  }, [wanted, queries, queryKey, lookSoon, finished]);
  useEffect(() => {
    const all = held.current;
    return () => {
      for (const stop of all.values()) stop();
      all.clear();
    };
  }, []);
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

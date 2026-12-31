"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { handleAuthExpiry, isUnauthorizedError } from "@/lib/authExpiry";
import { createPhoneClock } from "@/lib/entryOrder";
import { createEntrySaver, NOTHING_UNSAVED, sendEntry } from "@/lib/entrySaver";
import type { PlayedGame } from "@/lib/playedGame";
import { attachReconnectTriggers } from "@/lib/retryOnReconnect";
import { trpc } from "@/lib/trpc-client";

/** One phone, one clock, whichever games are open. */
const clock = createPhoneClock();

/** A game's saver on this phone, for this login. */
export function phoneSaver(client: ReturnType<typeof trpc.useUtils>["client"], accountId: string, gameId: string, background = false) {
  return createEntrySaver({
    gameId,
    accountId,
    clock,
    background,
    storage: typeof window === "undefined" ? null : window.localStorage,
    send: (entry, enteredAt) => sendEntry(client.play, gameId, entry, enteredAt).catch((error) => {
      // The entry stays on the phone whatever comes of this.
      if (isUnauthorizedError(error)) void handleAuthExpiry();
      throw error;
    }),
    whoEntered: ({ kind, unitId, label, owner }) => client.play.whoEntered.query({ gameId, kind, label, [kind === "hole" ? "matchId" : kind === "skin" || owner === "group" ? "groupId" : "playerId"]: unitId }),
    sendReset: (enteredAt) => client.play.reset.mutate({ gameId, enteredAt }),
  });
}

/**
 * Entering scores, hole winners and skins in a game of the new kind (P1-28), for the score sheet (P2-04) to shape.
 * The rules are in `src/lib/entrySaver.ts`; this only ties them to React, tRPC and the browser.
 *
 * `game` is `play.get`'s answer. Draw `shown`, which has this phone's own entries on it, and never `game`.
 */
export function useEntrySaver<G extends PlayedGame & { serverTime: string }>(accountId: string, gameId: string, game: G | undefined) {
  const { client } = trpc.useUtils();
  const saver = useMemo(() => phoneSaver(client, accountId, gameId), [client, accountId, gameId]);
  const unsaved = useSyncExternalStore(saver.subscribe, saver.unsaved, () => NOTHING_UNSAVED);

  // Before `start`, so what is sent again is measured against the game on screen.
  useEffect(() => {
    if (game) saver.see(game);
  }, [saver, game]);
  useEffect(() => {
    saver.start();
    const detach = attachReconnectTriggers({ win: window, doc: document, onTrigger: saver.retryAll });
    return () => {
      detach();
      saver.stop();
    };
  }, [saver]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `unsaved` is new whenever what `show` puts on top is
  const shown = useMemo(() => game && saver.show(game), [saver, game, unsaved]);
  return { shown, ...unsaved, enter: saver.enter, retry: saver.retry, retryAll: saver.retryAll, allSaved: () => saver.allSaved(), reset: saver.reset, forgetAll: saver.forgetAll, /** Asked now, and not as of the last render. */ anyUnsaved: () => Object.keys(saver.unsaved().status).length > 0, keepNewer: saver.keepNewer, useOlder: (key: string) => saver.useOlder(key), leave: saver.leave };
}

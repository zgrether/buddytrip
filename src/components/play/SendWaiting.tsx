"use client";

import { useEffect } from "react";
import { phoneSaver } from "@/hooks/useEntrySaver";
import { useAuthUser } from "@/lib/auth-context";
import { gamesWaiting } from "@/lib/entrySaver";
import { attachReconnectTriggers } from "@/lib/retryOnReconnect";
import { trpc } from "@/lib/trpc-client";

/**
 * Sends, as the app opens, what is waiting on the phone for any game, not only the one that gets opened (#1831). Only
 * the signed-in account's, and with nothing waiting it does nothing.
 */
export function SendWaiting() {
  const accountId = useAuthUser()?.id;
  const { client } = trpc.useUtils();
  useEffect(() => {
    if (!accountId) return;
    let savers: ReturnType<typeof phoneSaver>[];
    try {
      savers = gamesWaiting(accountId, window.localStorage).map((gameId) => phoneSaver(client, accountId, gameId, true));
    } catch {
      return; // no storage, so nothing was kept
    }
    if (!savers.length) return;
    savers.forEach((s) => s.start());
    const detach = attachReconnectTriggers({ win: window, doc: document, onTrigger: () => savers.forEach((s) => s.retryAll()) });
    return () => {
      detach();
      savers.forEach((s) => s.stop());
    };
  }, [accountId, client]);
  return null;
}

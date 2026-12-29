import { useSyncExternalStore } from "react";
import type { HomeItem } from "@/lib/home";
import { gamePath } from "./paths";

/**
 * The game being opened, drawn from what is known of it until its own page has it (`PlayFrame`). Its page is an answer
 * from the server away.
 */
let arriving: HomeItem | null = null;
const watchers = new Set<() => void>();
function put(item: HomeItem | null) {
  if (item === arriving) return;
  arriving = item;
  watchers.forEach((w) => w());
}
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};
export const useArriving = () => useSyncExternalStore(watch, () => arriving, () => null);

if (typeof window !== "undefined") window.addEventListener("popstate", () => put(null));

/**
 * Opens a game at once. The address goes first, while the page it's opened from is still what is on the screen: a phone
 * keeps a picture of the page as its address is left, and shows it under a swipe back. With the game drawn first, the
 * picture was of the game (P2-22).
 */
export function goToGame(router: { replace: (path: string) => void }, item: HomeItem) {
  window.history.pushState(null, "", gamePath(item.id));
  put(item);
  router.replace(gamePath(item.id));
}

/** Its own page has it now, or can't have it. */
export const gameArrived = (gameId: string) => void (arriving?.id === gameId && put(null));
/** Gone somewhere else instead. */
export const leaveArriving = (path?: string) => void (arriving && !path?.startsWith(gamePath(arriving.id)) && put(null));

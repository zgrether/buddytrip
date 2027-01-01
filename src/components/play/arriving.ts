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

type Router = { replace: (path: string) => void };
/** For going back, which can be from a page loaded since the game was opened. */
let router: Router | null = null;
export const routerIs = (r: Router) => void (router = r);
let last: HomeItem | null = null;

/** On an entry whose game's page is still on its way. Next makes the entry anew once the page is there, without this. */
const onItsWay = (state: unknown) => !!(state as { onItsWay?: true } | null)?.onItsWay;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => {
    if (!onItsWay(e.state)) return put(null);
    // They went on, to Settings, before the page was in, and that stopped it. Next still has the page it was opened from
    // here, and would draw that one at the game's address (#1872). So it's drawn and asked for again, after Next's own turn.
    const path = window.location.pathname;
    put(last && path === gamePath(last.id) ? last : null);
    setTimeout(() => {
      if (window.location.pathname === path && onItsWay(window.history.state)) router?.replace(path);
    });
  });
}

/**
 * Opens a game at once. The address goes first, while the page it's opened from is still what is on the screen: a phone
 * keeps a picture of the page as its address is left, and shows it under a swipe back. With the game drawn first, the
 * picture was of the game (P2-22).
 */
export function goToGame(router: Router, item: HomeItem) {
  window.history.pushState({ onItsWay: true }, "", gamePath(item.id));
  last = item;
  put(item);
  router.replace(gamePath(item.id));
}

/** Its own page has it now, or can't have it. */
export const gameArrived = (gameId: string) => void (arriving?.id === gameId && put(null));
/** Gone somewhere else instead. */
export const leaveArriving = (path?: string) => void (arriving && !path?.startsWith(gamePath(arriving.id)) && put(null));

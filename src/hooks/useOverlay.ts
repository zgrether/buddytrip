"use client";

import { useSyncExternalStore } from "react";

/**
 * After the #, which the server never sees. As a `?open=`, a refreshed page and the entries before it counted as
 * different pages to Next: going back read the page again, and a step taken during that read loaded all of it (#1816).
 */
const openNow = () => window.location.hash.slice(1) || null;
const address = (name: string | null) => `${window.location.pathname}${window.location.search}${name ? `#${name}` : ""}`;

/** How many history entries, this one included, were opened over the bare page. Each entry carries its own. */
const entryDepth = (state: unknown) => (state as { over?: number } | null)?.over ?? 0;
/** Kept here as well: after a refresh, Next rewrites an entry it goes back to and drops ours. */
let depth = typeof window === "undefined" ? 0 : entryDepth(window.history.state);
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());
if (typeof window !== "undefined") {
  window.addEventListener("popstate", (e) => {
    depth = entryDepth(e.state);
    tell();
  });
}
function put(how: "pushState" | "replaceState", name: string | null, over: number) {
  window.history[how]({ over }, "", address(name));
  depth = over;
  tell();
}

/** A move back takes a moment, and a second Escape in that moment must not leave the page. */
let moving = false;
export const isMoving = () => moving;
export function goBack(by: number, then?: () => void) {
  moving = true;
  window.addEventListener("popstate", () => {
    moving = false;
    then?.();
  }, { once: true });
  window.history.go(-by);
}

/** Opens a sheet over the page. With another one open, takes its place. */
export function showOverlay(name: string) {
  if (openNow()) put("replaceState", name, depth);
  else put("pushState", name, 1);
}

/** Opens it as it was, on a page just come back to: nothing to go back to under it. */
export const openAgain = (name: string) => put("replaceState", name, 0);
/** The one that is open now. */
export const openOverlay = openNow;

/** Opens the next step of what's open: back returns to this one. */
export const stepOverlay = (name: string) => put("pushState", name, depth + 1);

/** Back one step, to `name`. */
export function stepBack(name: string) {
  if (moving) return;
  if (depth) goBack(1);
  else put("replaceState", name, 0);
}

/** Closes one that came with the page's address. Nothing was opened to go back over, and `depth` may still be the last page's. */
export const dropOverlay = () => put("replaceState", null, 0);

/** Closes all of it, so back doesn't open it again, and then does `then` on the bare page. */
export function closeOverlay(then?: () => void) {
  if (moving) return;
  const bare = () => {
    // Come to straight, by its address: nothing to go back to, so just drop it.
    if (openNow()) put("replaceState", null, 0);
    then?.();
  };
  if (depth) goBack(depth, bare);
  else bare();
}

const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};
/** On the server, which can't know. */
const closed = () => null;

/**
 * Which sheet is open over a screen, kept in the address: the phone's back button closes it, and a refresh keeps it
 * open. Read from the address itself: after a refresh and two steps back, Next's `useSearchParams` stops following it.
 */
export function useOverlay() {
  return { open: useSyncExternalStore(watch, openNow, closed), show: showOverlay, close: () => closeOverlay() };
}

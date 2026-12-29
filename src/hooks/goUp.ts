import { goBack, isMoving } from "./useOverlay";

const GAMES = "/game/";

type Router = { replace: (path: string) => void; push: (path: string) => void };

/** The entries behind this one, the nearest first, with their addresses, as far as they were made since the page was loaded. */
function behind() {
  const nav = window.navigation as Navigation | undefined;
  const at = nav?.currentEntry?.index ?? 0;
  const entries = (nav?.entries() ?? []).slice(0, at).reverse();
  const loaded = entries.findIndex((e) => !e.url || !e.sameDocument);
  return entries.slice(0, loaded < 0 ? undefined : loaded).map((e) => new URL(e.url!));
}
const isAt = (url: URL | undefined, path: string) => url?.pathname === path && !url.search && !url.hash;

/** How many steps back `path` is, with nothing but games' own screens on the way, or 0. */
function stepsBackTo(path: string) {
  for (const [i, url] of behind().entries()) {
    if (isAt(url, path)) return i + 1;
    if (!url.pathname.startsWith(GAMES)) return 0;
  }
  return 0;
}

/**
 * Up to the page this one belongs to: back to it where it's already behind this one, so that it's never there twice and
 * the phone's own back always goes somewhere else (P2-22). A browser that can't say what is behind gets it in place of this one.
 */
export function goUp(router: Pick<Router, "replace">, path: string) {
  if (isMoving()) return;
  const steps = stepsBackTo(path);
  if (steps) goBack(steps);
  else router.replace(path);
}

/** What is ahead of this entry goes when a new one is made, so make one, the same as this, and step back off it. */
function dropAhead() {
  window.history.pushState({ over: 0 }, "", window.location.pathname);
  goBack(1);
}

/** Waiting for `path` to be on the screen, to drop what is ahead of it. */
let landing: string | null = null;
export function landed(path: string) {
  if (landing !== path) return;
  landing = null;
  dropAhead();
}

/**
 * Off a page that is gone, `gone` and everything under it, to `path`. No back or forward reaches it afterwards: it goes
 * back past the first time it was open, and what was ahead is dropped (P2-22).
 */
export function leaveForGood(router: Router, gone: string, path: string) {
  const urls = behind();
  const isGone = (url: URL) => url.pathname === gone || url.pathname.startsWith(`${gone}/`);
  const steps = urls.findLastIndex(isGone) + 1;
  const before = urls[steps];
  if (!before) {
    // It was the first thing opened: `path` takes its place there.
    landing = path;
    if (steps) goBack(steps, () => router.replace(path));
    else router.replace(path);
  } else {
    const there = isAt(before, path) ? steps + 1 : stepsBackTo(path);
    if (there > steps) goBack(there, dropAhead);
    else goBack(steps + 1, () => router.push(path));
  }
}

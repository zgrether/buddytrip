import { safeNextPath } from "./nextPath";

/** Where every sign-in lands first: it saves the free sheet, asks a new account's name, and goes on to `next`. */
export const WELCOME = "/welcome";

export function welcomePath(next: string | null | undefined): string {
  const safe = safeNextPath(next);
  if (!safe || safe === "/") return WELCOME;
  return safe === WELCOME || safe.startsWith(`${WELCOME}?`) ? safe : `${WELCOME}?next=${encodeURIComponent(safe)}`;
}

/** The page a sign-in was for, behind /welcome. */
export const beyondWelcome = (path: string | null) =>
  (path?.startsWith(`${WELCOME}?`) ? safeNextPath(new URLSearchParams(path.slice(WELCOME.length)).get("next")) : path);

/**
 * Set while this browser has someone who hasn't said their name, so Home can send them back to say it without asking
 * the server on every visit.
 */
const UNNAMED = "pmdf.unnamed.v1";
export function markUnnamed(unnamed: boolean) {
  try {
    if (unnamed) localStorage.setItem(UNNAMED, "1");
    else localStorage.removeItem(UNNAMED);
  } catch {
    // Storage is off: the next sign-in asks.
  }
}
export function isUnnamed(): boolean {
  try {
    return localStorage.getItem(UNNAMED) !== null;
  } catch {
    return false;
  }
}

/** "Not now", after a save that failed: Home stops sending them back until this tab closes. */
const LATER = "pmdf.save-later.v1";
export const saveLater = () => {
  try {
    sessionStorage.setItem(LATER, "1");
  } catch {
    // Storage is off: Home asks again.
  }
};
export const isLater = () => {
  try {
    return sessionStorage.getItem(LATER) !== null;
  } catch {
    return false;
  }
};

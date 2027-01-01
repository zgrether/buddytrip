import { createClient } from "@/lib/supabase";
import { currentPathAsNext } from "@/lib/nextPath";
import { sessionIsOver } from "@/lib/sessionOver";
import { holdsWork, setSignedOut } from "@/lib/signedOut";

/**
 * Involuntary session-expiry recovery.
 *
 * Called when a tRPC query comes back UNAUTHORIZED (401), from the global
 * QueryCache onError; when a score does, from its saver (P3-20); and when the
 * browser's own client finds the session gone (`auth-context.tsx`). Before this
 * existed, a poll that outlived its session just kept firing forever against a
 * dead session — the leaderboard silently froze on stale scores while the app
 * cheerfully polled (the mid-round-expiry bug the Vercel CPU investigation
 * surfaced). Now a 401 triggers one of three
 * outcomes:
 *
 *   1. Self-heal — the browser Supabase client still holds a valid refresh
 *      token (the common "backgrounded tab, access token expired" case). One
 *      refreshSession() writes fresh cookies; the next poll tick succeeds and
 *      the surface recovers on its own, no user disruption.
 *   2. Over — Auth says so (`sessionOver.ts`). We hard-nav to /login, which
 *      tears down every mounted poll/observer so the loop stops immediately, and
 *      forces re-auth. Scores are safe: they stay on the phone, and are sent when
 *      the same person signs in again. Unless they are in the middle of
 *      something: a button they pressed didn't save, or a sheet or a form is
 *      open. Then they stay, and the page says so with a way to sign in
 *      (`signedOut.ts`, #1868).
 *   3. No answer — no signal, a timeout, an outage. Nothing happens, and whatever
 *      failed tries again.
 *
 * A module-level in-flight guard collapses the burst of simultaneous 401s from
 * one batched poll into a single refresh/redirect.
 */

type Outcome = "renewed" | "over" | "unknown";
let handling: Promise<Outcome> | null = null;
/** Something they tapped was refused since it was last known to be alive. */
let tapped = false;

/** Public routes never gate on auth, so a 401 there must not bounce (and never
 *  loop /login → /login). Mirrors middleware's isPublicRoute set. */
function isPublicPath(path: string): boolean {
  return (
    path === "/" ||
    path === "/login" ||
    path === "/sheet" ||
    path === "/privacy" ||
    path === "/terms" ||
    path === "/stop" ||
    path.startsWith("/auth/") ||
    path.startsWith("/invite")
  );
}

/** Nobody is signed in on this page any more, or ever was: nothing of theirs is on it to stay for. */
let nobody = false;
export const setNobody = (is: boolean) => void (nobody = is);

/** They are in the middle of something here, so the page isn't taken from under them. */
export const mustStay = () => !nobody && (tapped || holdsWork()) && staysOpen(window.location.pathname);
/** Home is for everyone, but what is done there needs an account all the same. */
const staysOpen = (path: string) => path === "/" || !isPublicPath(path);

/** Whether this browser still has a session once it has tried to renew it. */
export async function renew(): Promise<Outcome> {
  try {
    const { auth } = createClient();
    const { data, error } = await auth.refreshSession();
    if (data.session) return "renewed";
    // Another tab may have renewed it while this one was asking.
    const kept = await auth.getSession();
    if (kept.data.session) return "renewed";
    return sessionIsOver(error) ? "over" : "unknown";
  } catch {
    return "unknown";
  }
}

/** `byTap`: what was refused is something they did, and not a read. "public": a page where being signed out is fine. */
export async function handleAuthExpiry(byTap = false): Promise<Outcome | "public"> {
  if (typeof window === "undefined") return "public";
  const { pathname } = window.location;
  if (byTap && staysOpen(pathname)) tapped = true;
  if (handling) return handling;
  if (isPublicPath(pathname) && !mustStay()) return "public";
  handling = renew().then((session) => {
    if (session !== "over") {
      // They stay where they are, and what failed asks again by itself. The guard is released so a later 401 is looked at too.
      handling = null;
      tapped = false;
    } else if (mustStay()) setSignedOut(true);
    else if (window.location.pathname !== "/") leave();
    else handling = null; // nobody is sent away from Home, and the next tap there still has to say so
    return session;
  });
  return handling;
}

/** They signed in again in another tab, so all is as it was. */
export function signedInAgain() {
  handling = null;
  tapped = false;
  setSignedOut(false);
}

function leave() {
  // Truly over. The guard stays latched (we're leaving the page anyway) and hard-nav so all polls unmount. Not
  // router.push: a full load guarantees no observer survives to keep 401-polling. Leaving the page also puts a score
  // that is only typed with the ones waiting on the phone, as putting the phone away does.
  //
  // Carry where they were as ?next= so re-auth returns them to their scorecard.
  // Without it someone bounced mid-round lands on /login, then the dashboard,
  // and has to renavigate while their group waits on the tee. The value is
  // validated same-origin (nextPath.ts) — an unchecked next is an open redirect.
  const next = currentPathAsNext();
  window.location.assign(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
}

/** Detects the tRPC/react-query UNAUTHORIZED shape (401) on a query error. */
export function isUnauthorizedError(error: unknown): boolean {
  const data = (error as { data?: { code?: string; httpStatus?: number } } | null)
    ?.data;
  return data?.code === "UNAUTHORIZED" || data?.httpStatus === 401;
}

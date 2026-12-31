import { createClient } from "@/lib/supabase";
import { currentPathAsNext } from "@/lib/nextPath";
import { sessionIsOver } from "@/lib/sessionOver";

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
 *      the same person signs in again.
 *   3. No answer — no signal, a timeout, an outage. Nothing happens, and whatever
 *      failed tries again.
 *
 * A module-level in-flight guard collapses the burst of simultaneous 401s from
 * one batched poll into a single refresh/redirect.
 */

let handling = false;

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

/** Whether this browser still has a session once it has tried to renew it. */
async function renew(): Promise<"renewed" | "over" | "unknown"> {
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

export async function handleAuthExpiry(): Promise<void> {
  if (typeof window === "undefined") return;
  if (handling) return;
  if (isPublicPath(window.location.pathname)) return;
  handling = true;

  // Renewed, or no answer: they stay where they are, and what failed asks again by itself. The guard is released so a
  // later 401 is looked at too.
  if ((await renew()) !== "over") {
    handling = false;
    return;
  }

  // Truly over. Keep the guard latched (we're leaving the page anyway) and hard-nav so all polls unmount. Not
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

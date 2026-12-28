import { safeNextPath } from "./nextPath";

/**
 * The URL Google sends people back to. `/auth/callback` makes the session there and then honors `?next=`, so where
 * they were going survives the trip in this one query param. An email carries a code and no link.
 */

/**
 * `${origin}/auth/callback` with a validated `?next=`, or bare when there is
 * nowhere in particular to go. `next` is re-validated here even though callers
 * validate it server-side: this value leaves the app,
 * and deny-by-default at every layer is cheaper than reasoning about which
 * caller checked (`safeNextPath` refuses anything that isn't plainly a rooted
 * same-origin path — see `nextPath.ts` for the open-redirect it exists to stop).
 */
export function authCallbackUrl(origin: string, next: string | null | undefined): string {
  const safe = safeNextPath(next);
  const base = `${origin}/auth/callback`;
  return safe ? `${base}?next=${encodeURIComponent(safe)}` : base;
}

/**
 * What the root route shows. `/` is the installed app's `start_url`, so this runs on every launch.
 *
 * When auth gives no answer (it hung or threw, #691), the browser's own session cookie decides: someone signed in on
 * bad signal is never shown the signed-out page (#1094). Home's own reads check who they are, so a dead session goes
 * the ordinary way from there.
 */
export function rootRouteDecision({ timedOut, hasUser, hasSessionCookie }: { timedOut: boolean; hasUser: boolean; hasSessionCookie: boolean }): "home" | "first-open" {
  return (timedOut ? hasSessionCookie : hasUser) ? "home" : "first-open";
}

/** Supabase's session cookie, whole or in parts: `sb-<project>-auth-token`, `...-auth-token.0`. */
export const isSessionCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);

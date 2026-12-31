/**
 * What the root route shows. `/` is the installed app's `start_url`, so this runs on every launch.
 *
 * When auth gives no answer (it hung, threw, or couldn't be reached: `sessionOver.ts` says what an answer is), the
 * browser's own session cookie decides: someone signed in on bad signal is never shown the signed-out page (#691, #1094). Home's own reads check who they are, so a dead session goes
 * the ordinary way from there.
 */
export function rootRouteDecision({ answered, hasUser, hasSessionCookie }: { answered: boolean; hasUser: boolean; hasSessionCookie: boolean }): "home" | "first-open" {
  return (answered ? hasUser : hasSessionCookie) ? "home" : "first-open";
}

/** Supabase's session cookie, whole or in parts: `sb-<project>-auth-token`, `...-auth-token.0`. */
export const isSessionCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);

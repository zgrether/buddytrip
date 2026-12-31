/**
 * Did Supabase Auth say the session is over? The one rule for it (P3-20): `/`, the middleware, tRPC and the browser all
 * ask here, so they can't disagree about who is signed in.
 *
 * Only a clear answer counts. No signal, a timeout, an outage, a limit reached or anything unexpected is no answer, and
 * no answer never signs anyone out.
 */
const OVER = new Set([
  "session_not_found", // signed out elsewhere, or a new password
  "user_not_found", // the account was deleted
  "user_banned",
  "session_expired",
  "refresh_token_not_found",
  // What this browser holds is two renewals old. Two tabs renewing at once never get this: Auth takes the token just
  // before the newest one too (`sessionOver.test.ts`).
  "refresh_token_already_used",
  // Not a session at all.
  "bad_jwt",
  "no_authorization",
  "validation_failed",
]);

export function sessionIsOver(error: unknown): boolean {
  const { name, code } = (error ?? {}) as { name?: string; code?: string };
  return name === "AuthSessionMissingError" || (!!code && OVER.has(code));
}

/**
 * For every Supabase client that holds a session. The auth client throws the session away at any refusal to renew it, a
 * rate limit or a hotel Wi-Fi's page included. Here a refusal that isn't a clear answer becomes an outage, which it
 * waits out with the session kept.
 */
export function keepingSession(send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const answer = await send(input, init);
    const url = input instanceof Request ? input.url : String(input);
    if (answer.ok || !url.includes("/auth/v1/token?grant_type=refresh_token")) return answer;
    const said = (await answer.clone().json().catch(() => null)) as { code?: unknown; error_code?: unknown } | null;
    const code = [said?.error_code, said?.code].find((c) => typeof c === "string");
    return sessionIsOver({ code }) ? answer : new Response(null, { status: 503 });
  };
}

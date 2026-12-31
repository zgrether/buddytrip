import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isObviouslyBogusPath } from "@/lib/botPaths";
import { safeNextPath } from "@/lib/nextPath";
import {
  resolveWithTimeout,
  authProbeLine,
  errorKindOf,
  AUTH_TIMEOUT_MS,
  AUTH_SLOW_MS,
} from "@/lib/middlewareAuthTimeout";
import { resolveMiddlewareUser } from "@/lib/middlewareUser";
import { isSessionCookie } from "@/lib/rootRouteDecision";
import { keepingSession, sessionIsOver } from "@/lib/sessionOver";

type CookieToWrite = Parameters<SetAllCookies>[0][number];

export async function middleware(request: NextRequest) {
  // Credential scanners, 404'd at the edge BEFORE anything else. They were being
  // 307'd to /login like any other unauthenticated request; the scanner follows the
  // redirect and we pay a full serverless page render so someone can check whether
  // we leak AWS keys. 76 distinct such paths in one 3-hour production window.
  //
  // Deliberately the FIRST thing in the function — ahead of the Supabase client and
  // the auth check — so a bogus path costs one edge invocation and no auth work.
  // Nothing legitimate reaches here: the rules key on shapes the App Router cannot
  // produce, never on observed scanner names (see `botPaths.ts` for why, and for the
  // tRPC batch-URL case that makes the dotfile rule `startsWith`, not `includes`).
  //
  // This is also the CLASS fix for a bug patched narrowly twice before —
  // `manifest.webmanifest`, then `/api/trpc` — each time by naming the one thing
  // that broke.
  if (isObviouslyBogusPath(request.nextUrl.pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  // The database's own call, with a secret the route checks. It has no session to look for or refresh.
  if (request.nextUrl.pathname === "/api/worker") return NextResponse.next();

  // What the auth client asked to write, sent with WHICHEVER reply this request ends in. The headers say
  // "don't cache this": a cached reply with a session cookie in it would sign the next reader in as someone else.
  const sessionCookies = new Map<string, CookieToWrite>();
  const sessionHeaders = new Headers();
  const withSession = (response: NextResponse) => {
    sessionCookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    sessionHeaders.forEach((value, name) => response.headers.set(name, value));
    return response;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: keepingSession((input, init) => fetch(input, init)) },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        // Can run more than once, and only the first call carries the headers, so both accumulate.
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach((cookie) => {
            request.cookies.set(cookie.name, cookie.value);
            sessionCookies.set(cookie.name, cookie);
          });
          Object.entries(headers).forEach(([name, value]) => sessionHeaders.set(name, value));
        },
      },
    }
  );

  // Validate the session. `resolveMiddlewareUser` uses getClaims(), which
  // refreshes an expired session (writing the rotated cookies via setAll above)
  // and then VERIFIES the access token's signature locally against the project
  // JWKS — never trusting whatever the cookie merely decodes to, which is what
  // getSession() alone did and why an orphaned/expired cookie once read as
  // "logged in". It replaced a getUser() network round trip on every request;
  // the refresh, the no-/user and the dead-token behaviours are pinned against
  // the installed libraries in `supabaseGetClaims.contract.test.ts`, and the
  // signed-out window it accepts is explained in `middlewareUser.ts`.
  //
  // ── RACED AGAINST THE CLOCK, AND CAUGHT IF IT THROWS ───────────────────
  // Un-timed, this call is the whole function's failure mode: production hit
  // bursts of 25s MIDDLEWARE_INVOCATION_TIMEOUT while Supabase was answering
  // every /user request in milliseconds. See `middlewareAuthTimeout.ts` for the
  // measurements and for why the timeout branch decides NOTHING.
  //
  // #691: this function has no `try/catch` and its matcher covers essentially
  // every route, so a REJECTION here — the auth server unreachable rather than
  // slow — was a 500 on every page and every tRPC call at once. The race now
  // catches it and reports it as a stall with `cause: "rejected"`.
  const resolved = await resolveWithTimeout(
    () => resolveMiddlewareUser(supabase.auth),
    AUTH_TIMEOUT_MS
  );

  if (resolved.timedOut) {
    // PASS THROUGH. No redirect, no 401, whatever the route — a stall must
    // never sign anyone out, because on bad signal it could be routine. Safe
    // because middleware is a redirect layer, not the security boundary:
    // `authedProcedure` and RLS re-check this request regardless.
    //
    // Returned BEFORE the redirect logic below rather than threaded through it
    // as a condition, so no future edit to that logic can accidentally start
    // redirecting on a timeout. `middlewareAuthTimeout.test.ts` pins the rule.
    console.warn(
      authProbeLine({
        cookieNames: request.cookies.getAll().map((c) => c.name),
        surface: "middleware",
        pathname: request.nextUrl.pathname,
        method: request.method,
        elapsedMs: resolved.elapsedMs,
        outcome: resolved.cause,
        errorKind: errorKindOf(resolved.error),
      })
    );
    return withSession(NextResponse.next({ request }));
  }

  // A slow-but-successful call is logged too: the latency DISTRIBUTION is what
  // would have shortened the investigation that produced this code, where every
  // failure left a 25s hole and no near-misses to reason from.
  if (resolved.elapsedMs > AUTH_SLOW_MS) {
    console.warn(
      authProbeLine({
        cookieNames: request.cookies.getAll().map((c) => c.name),
        surface: "middleware",
        pathname: request.nextUrl.pathname,
        method: request.method,
        elapsedMs: resolved.elapsedMs,
        outcome: "slow",
      })
    );
  }

  const user = resolved.value;

  // Redirect unauthenticated users to /login (except for public routes).
  // `/` is First open for someone signed out, and /sheet the score sheet they
  // can keep without an account (GAME_LOOP.md section 5b).
  const isPublicRoute =
    request.nextUrl.pathname === "/" ||
    request.nextUrl.pathname === "/login" ||
    request.nextUrl.pathname === "/sheet" ||
    request.nextUrl.pathname === "/privacy" ||
    request.nextUrl.pathname === "/terms" ||
    request.nextUrl.pathname === "/stop" ||
    request.nextUrl.pathname === "/stop/mail" ||
    request.nextUrl.pathname.startsWith("/auth/") ||
    request.nextUrl.pathname.startsWith("/invite");

  if (!user && !isPublicRoute) {
    // /api/trpc gets a 401, NOT a 307 (DATA_FRESHNESS_AUDIT.md §8-F1). `fetch`
    // follows a redirect preserving the method, so the old 307 rendered a full
    // /login PAGE and handed a tRPC client unparseable HTML — one Edge
    // invocation plus a complete page render, returning nothing usable
    // (~1,150 /login renders in one measured 30-minute window, the single
    // largest CPU line item). The route STAYS in the matcher: middleware is the
    // confirmed token-refresh path (§6.3) — getClaims() above rotates cookies via
    // setAll for a user whose access token expired while they only polled, and
    // excluding /api/trpc would delete that, stranding the browser on a
    // consumed refresh token (Supabase rotates them) = a hard mid-round logout.
    //
    // The body is the FULL tRPC error envelope, not a convenience shape. The
    // client's transformResult() rejects anything whose `error` isn't an object
    // with a NUMERIC `code`, throwing TransformResultError — which surfaces as a
    // TRPCClientError with `data: undefined`, so the authExpiry handler's
    // `data.code === "UNAUTHORIZED"` check would never match and the recovery
    // would be silently inert. Verified against the installed @trpc/client +
    // superjson. Shape matches authedProcedure's own UNAUTHORIZED (trpc.ts:100)
    // so the handler can't tell the two apart. Non-array is deliberate:
    // httpBatchLink fans a single object out to every op in the batch.
    if (request.nextUrl.pathname.startsWith("/api/trpc")) {
      const body = {
        error: {
          json: {
            message: "UNAUTHORIZED",
            code: -32001, // TRPC_ERROR_CODES_BY_KEY.UNAUTHORIZED
            data: { code: "UNAUTHORIZED", httpStatus: 401 },
          },
        },
      };
      // Carry over anything setAll wrote. On a definitively dead session
      // getClaims() → failed refresh → _removeSession() → SIGNED_OUT → setAll writes cookie
      // DELETIONS; the old redirect discarded them, so the
      // browser kept re-sending a known-dead token on every request. (A rotated
      // -cookie refresh can't land here — a successful refresh returns a user.)
      return withSession(NextResponse.json(body, { status: 401 }));
    }

    // Carry WHERE THEY WERE GOING across the bounce. Without this, every deep
    // link to a signed-out browser is a dead end that lands on /login with the
    // destination discarded — which is what an existing-account invite email
    // (`sendInviteExistingUser`, a plain `/trips/{id}` link with no token) did
    // to anyone who wasn't already signed in on that device.
    //
    // Deliberately generic: this is the same `?next=` chain an involuntary
    // session expiry already uses (authExpiry.ts), so a link to a trip, a game,
    // or a competition all survive re-auth the same way, and nothing here knows
    // what an invite is. `safeNextPath` on the READ side (login/page.tsx,
    // auth/callback) is what makes honoring it safe — this side only has to
    // avoid writing a useless one.
    const url = request.nextUrl.clone();
    const intended = request.nextUrl.pathname + request.nextUrl.search;
    url.pathname = "/login";
    url.search = "";
    // "/" is where login lands anyway, so a next of "/" is pure URL noise.
    if (intended !== "/") url.searchParams.set("next", intended);
    return withSession(NextResponse.redirect(url));
  }

  // Redirect authenticated users away from /login — honoring `?next=` so a deep
  // link opened on a device that already has a session goes where it points
  // instead of being flattened to "/". Same param, same chain; the destination
  // is validated by whatever serves it, and a bogus one just 404s in-app rather
  // than leaving the origin (see nextPath.ts).
  if (user && request.nextUrl.pathname === "/login") {
    // The token can be in date after its session ended somewhere else (#1863), and `/` asks Auth. So this one address
    // asks too, and only of someone with a session: sent back to `/` instead, they could never sign in.
    const asked = await resolveWithTimeout(() => supabase.auth.getUser(), AUTH_TIMEOUT_MS);
    if (!asked.timedOut && !asked.value.data.user && sessionIsOver(asked.value.error)) {
      // The client takes the cookie away for some of these answers and not for a deleted account or a ban.
      for (const { name } of request.cookies.getAll().filter((c) => isSessionCookie(c.name))) {
        request.cookies.delete(name);
        sessionCookies.set(name, { name, value: "", options: { path: "/", maxAge: 0 } });
      }
      sessionHeaders.set("cache-control", "private, no-store");
      return withSession(NextResponse.next({ request }));
    }
    const requested = safeNextPath(request.nextUrl.searchParams.get("next"));
    const url = request.nextUrl.clone();
    url.search = "";
    url.hash = "";
    url.pathname = "/";
    // A session refreshed on this very request goes with it: the browser's old refresh token is already spent.
    return withSession(NextResponse.redirect(requested ? new URL(requested, request.nextUrl.origin) : url));
  }

  return withSession(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    // manifest.webmanifest + sw.js are excluded like favicon.ico: they must be
    // publicly fetchable (Android install + SW registration send no auth
    // context), and without the exclusion the auth check 307'd them to /login.
    //
    // robots.txt + sitemap.xml join them, and were a LIVE bug rather than a cost
    // problem: both were 307'd to /login, which then answered 200 with an HTML
    // page. A crawler asking for robots.txt got a redirect chain ending in
    // markup, so search engines could not read this site's robots.txt at all.
    // They are crawler-facing by definition and must never be auth-gated.
    //
    // NB there is no `robots.ts`/`sitemap.ts` in `src/app`, so both now answer
    // with Next's 404 — which is the CORRECT response for a crawler (an absent
    // robots.txt means "no restrictions"), and is what it should have been all
    // along. Adding a real robots.txt/sitemap is a separate product call.
    //
    // `favicon.ico` is escaped now; it was `favicon.ico` with a bare `.`, which
    // matches any character. Cosmetic — no route was affected either way.
    "/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|manifest\\.webmanifest|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

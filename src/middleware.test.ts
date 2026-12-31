import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextResponse } from "next/server";
import { middleware } from "./middleware";

/**
 * Every reply the middleware can give carries what the auth client asked it to write: the session cookies, and the
 * headers that keep a reply holding them out of any cache. Driven through the real `@supabase/ssr` client, with only
 * the network faked, because the headers are the library's to send and ours to pass on.
 *
 * What the client does with an expired or dead session is pinned in `lib/supabaseGetClaims.contract.test.ts`.
 */

const NO_STORE = "private, no-cache, no-store, must-revalidate, max-age=0";
const COOKIE = "sb-mwtest-auth-token";
const nowSec = () => Math.floor(Date.now() / 1000);
const user = { id: "user-1", aud: "authenticated", role: "authenticated", email: "p0@example.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const b64url = (text: string) => Buffer.from(text).toString("base64url");

// HS256, so the client asks /user instead of checking a signature: no key to generate here.
const token = (exp: number) =>
  [b64url(JSON.stringify({ alg: "HS256", typ: "JWT" })), b64url(JSON.stringify({ sub: user.id, exp })), b64url("sig")].join(".");
const session = (exp: number, refresh_token: string) => ({
  access_token: token(exp), refresh_token, expires_at: exp, expires_in: exp - nowSec(), token_type: "bearer", user,
});

let refresh: "rotate" | "dead" | "stall" | "limited" | "down";
/** What Auth says when it's asked who this is. */
let who: () => Promise<Response>;
let asked: number;
const says = (status: number, error_code: string) => async () => Response.json({ code: status, error_code, msg: error_code }, { status });

beforeEach(() => {
  asked = 0;
  refresh = "rotate";
  who = async () => Response.json(user);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mwtest.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    if (pathname === "/auth/v1/user") {
      asked++;
      return refresh === "stall" ? new Promise<Response>(() => {}) : who();
    }
    if (pathname !== "/auth/v1/token") return Response.json({}, { status: 404 });
    if (refresh === "down") throw new TypeError("fetch failed");
    if (refresh === "limited") return says(429, "over_request_rate_limit")();
    return refresh === "dead"
      ? Response.json({ code: 400, error_code: "refresh_token_already_used", msg: "Already Used" }, { status: 400 })
      : Response.json(session(nowSec() + 3600, "rt-rotated"));
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const visit = (path: string, exp: number | null) =>
  middleware(
    new NextRequest(`https://app.test${path}`, {
      headers: exp === null ? {} : { cookie: `${COOKIE}=base64-${b64url(JSON.stringify(session(exp, "rt-original")))}` },
    })
  );
const EXPIRED = () => nowSec() - 60;
const FRESH = () => nowSec() + 3600;

const sessionCookie = (res: NextResponse) => res.cookies.get(COOKIE)?.value;
const expectNotCacheable = (res: NextResponse) => {
  expect(res.headers.get("cache-control")).toBe(NO_STORE);
  expect(res.headers.get("expires")).toBe("0");
  expect(res.headers.get("pragma")).toBe("no-cache");
};
const expectRotated = (res: NextResponse) =>
  expect(Buffer.from(sessionCookie(res)!.slice("base64-".length), "base64url").toString()).toContain("rt-rotated");

describe("signed out", () => {
  it("the stop page is open, and so is the address a mail app posts to, with no cookies and never a redirect", async () => {
    expect((await visit("/stop?a=1&s=2", null)).headers.get("x-middleware-next")).toBe("1");
    const posted = await middleware(new NextRequest("https://app.test/stop/mail?a=1&s=2", { method: "POST", body: "List-Unsubscribe=One-Click" }));
    expect(posted.headers.get("x-middleware-next")).toBe("1");
    expect((await visit("/stop/other", null)).headers.get("location"), "and nothing else under it").toContain("/login");
  });
  it("First open, the free sheet and the sign-in page are open, and /welcome isn't", async () => {
    for (const path of ["/", "/sheet", "/login"]) expect((await visit(path, null)).headers.get("location"), path).toBeNull();
    expect((await visit("/welcome", null)).headers.get("location")).toBe("https://app.test/login?next=%2Fwelcome");
  });
});

describe("middleware replies carry the session it wrote", () => {
  it("a page, after a refresh: the new session to the browser AND to the page being rendered", async () => {
    refresh = "rotate";
    const res = await visit("/dashboard", EXPIRED());
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expectRotated(res);
    expect(res.headers.get("x-middleware-request-cookie")).toContain(sessionCookie(res));
    expectNotCacheable(res);
  });

  it("/login, after a refresh: the redirect home carries the new session", async () => {
    refresh = "rotate";
    const res = await visit("/login?next=%2Fdashboard", EXPIRED());
    expect(res.headers.get("location")).toBe("https://app.test/dashboard");
    expectRotated(res);
    expectNotCacheable(res);
  });

  it("a dead session on a page: the redirect to /login clears the cookie", async () => {
    refresh = "dead";
    const res = await visit("/dashboard", EXPIRED());
    expect(res.headers.get("location")).toBe("https://app.test/login?next=%2Fdashboard");
    expect(sessionCookie(res)).toBe("");
    expectNotCacheable(res);
  });

  it("a dead session on tRPC: the 401 clears the cookie", async () => {
    refresh = "dead";
    const res = await visit("/api/trpc/trips.list", EXPIRED());
    expect(res.status).toBe(401);
    expect(sessionCookie(res)).toBe("");
    expectNotCacheable(res);
  });

  it("auth stalls after the refresh: the pass-through still carries the new session", async () => {
    refresh = "stall";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await visit("/dashboard", EXPIRED());
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expectRotated(res);
    expectNotCacheable(res);
  });

  it("nothing written, nothing added: a valid session and a signed-out visitor keep the page's own caching", async () => {
    refresh = "rotate";
    for (const res of [await visit("/dashboard", FRESH()), await visit("/", null)]) {
      expect(res.headers.get("x-middleware-next")).toBe("1");
      expect(res.cookies.getAll()).toEqual([]);
      expect(res.headers.get("cache-control")).toBeNull();
    }
  });
});

describe("a session that ended somewhere else, with its token still in date (#1863)", () => {
  // These tokens are HS256, so the client asks once about any address. The second time is `/login`'s own.
  it.each(["session_not_found", "user_not_found", "user_banned"])("%s: the sign-in page is shown, and the cookie goes", async (code) => {
    let first = true;
    who = async () => (first ? ((first = false), Response.json(user)) : says(403, code)());
    const res = await visit("/login?next=%2Fgame%2F1", FRESH());
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.cookies.get(COOKIE)).toMatchObject({ value: "", maxAge: 0, path: "/" });
    expect(res.headers.get("x-middleware-request-cookie") ?? "").not.toContain(COOKIE);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it.each([
    ["an outage", says(503, "unexpected_failure")],
    ["a limit", says(429, "over_request_rate_limit")],
    ["no signal", () => Promise.reject(new TypeError("fetch failed"))],
    ["a timeout", () => new Promise<Response>(() => {})],
  ])("%s says nothing: they're still signed in", async (_, answer) => {
    let first = true;
    who = async () => (first ? ((first = false), Response.json(user)) : answer());
    const res = await visit("/login?next=%2Fgame%2F1", FRESH());
    expect(res.headers.get("location")).toBe("https://app.test/game/1");
    expect(sessionCookie(res)).toBeUndefined();
  });

  it("asks at /login only, and only of someone with a session", async () => {
    refresh = "rotate";
    const askedAt = async (path: string, exp: number | null) => {
      asked = 0;
      await visit(path, exp);
      return asked;
    };
    expect([await askedAt("/login", FRESH()), await askedAt("/game/1", FRESH()), await askedAt("/", FRESH()), await askedAt("/api/trpc/play.get", FRESH()), await askedAt("/login", null)]).toEqual([2, 1, 1, 1, 0]);
  });
});

describe("a session that couldn't be renewed because nobody answered", () => {
  it.each(["limited", "down"] as const)("%s: the page and the score go through, and the cookie stays", async (how) => {
    refresh = how;
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const path of ["/game/1", "/api/trpc/play.setScore"]) {
      const res = await visit(path, EXPIRED());
      expect(res.headers.get("x-middleware-next"), path).toBe("1");
      expect(sessionCookie(res), path).toBeUndefined();
    }
  });
});

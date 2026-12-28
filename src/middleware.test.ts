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

let refresh: "rotate" | "dead" | "stall";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mwtest.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    if (pathname === "/auth/v1/user") {
      return refresh === "stall" ? new Promise<Response>(() => {}) : Response.json(user);
    }
    if (pathname !== "/auth/v1/token") return Response.json({}, { status: 404 });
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

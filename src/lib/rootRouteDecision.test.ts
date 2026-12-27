import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { isSessionCookie, rootRouteDecision } from "./rootRouteDecision";

describe("what the root route shows", () => {
  it("is Home for someone signed in, and the marketing page for anyone else, whatever cookies they have", () => {
    expect(rootRouteDecision({ timedOut: false, hasUser: true, hasSessionCookie: true })).toBe("home");
    for (const hasSessionCookie of [true, false]) expect(rootRouteDecision({ timedOut: false, hasUser: false, hasSessionCookie })).toBe("marketing");
  });
  it("goes by the session cookie when auth doesn't answer, never by a user nobody confirmed", () => {
    for (const hasUser of [true, false]) {
      expect(rootRouteDecision({ timedOut: true, hasUser, hasSessionCookie: true })).toBe("home");
      expect(rootRouteDecision({ timedOut: true, hasUser, hasSessionCookie: false })).toBe("marketing");
    }
  });
  it("knows a session cookie, whole or in parts, from the code a sign-in leaves", () => {
    expect(["sb-abc-auth-token", "sb-abc-auth-token.0", "sb-abc-auth-token.12"].every(isSessionCookie)).toBe(true);
    expect(["sb-abc-auth-token-code-verifier", "bt-last-trip-id"].some(isSessionCookie)).toBe(false);
  });
});

describe("the root route actually uses the guard", () => {
  const source = readFileSync(join(__dirname, "..", "app", "page.tsx"), "utf8");

  it("races its auth call instead of awaiting it bare", () => {
    // `/` is the launch path and had a bare `await supabase.auth.getUser()`.
    // Guarding only the middleware (#1095) left this hang in place, which is
    // why a reported failure ran to minutes rather than one 25s ceiling.
    expect(source).toContain("resolveWithTimeout");
    expect(source).not.toMatch(/await\s+supabase\.auth\.getUser\(\)/);
  });

  it("logs the stall with the shared probe line", () => {
    expect(source).toContain("authProbeLine");
  });

  it("CALLS rootRouteDecision rather than re-deriving the arms inline", () => {
    // Caught before shipping: the first version extracted this function, tested
    // all four arms, and left `page.tsx` branching inline — so every assertion
    // above described a function the launch path did not call. A tested
    // function nothing uses is decorative, and worse than no test, because it
    // reads as coverage.
    expect(source).toContain("rootRouteDecision({");
    // ...and the inline branching it replaced is gone.
    expect(source).not.toMatch(/if \(!user\) \{\s*return <MarketingPage/);
  });
});

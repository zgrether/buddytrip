import { describe, it, expect } from "vitest";
import { authCallbackUrl } from "./authRedirect";

/** What is handed to Supabase as `redirect_to`: a `?next=` that isn't right here can't be recovered later. */

const ORIGIN = "https://bbmi.app";

describe("authCallbackUrl", () => {
  it("carries a same-origin path through as ?next=", () => {
    expect(authCallbackUrl(ORIGIN, "/trips/abc-123")).toBe(
      "https://bbmi.app/auth/callback?next=%2Ftrips%2Fabc-123"
    );
  });

  it("omits ?next= entirely when there is nowhere in particular to go", () => {
    expect(authCallbackUrl(ORIGIN, null)).toBe("https://bbmi.app/auth/callback");
    expect(authCallbackUrl(ORIGIN, "")).toBe("https://bbmi.app/auth/callback");
  });

  it("preserves a query string on the destination", () => {
    expect(authCallbackUrl(ORIGIN, "/trips/abc?game=g1")).toBe(
      "https://bbmi.app/auth/callback?next=%2Ftrips%2Fabc%3Fgame%3Dg1"
    );
  });

  it("REFUSES an off-origin destination rather than repairing it", () => {
    // It leaves the app and comes back, so it is refused before it goes.
    for (const hostile of [
      "https://evil.example/harvest",
      "//evil.example",
      "/\\evil.example",
      "@evil.example",
      "/\n//evil.example",
    ]) {
      expect(authCallbackUrl(ORIGIN, hostile)).toBe("https://bbmi.app/auth/callback");
    }
  });
});

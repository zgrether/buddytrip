import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock the browser Supabase client so we can drive refreshSession outcomes.
const refreshSession = vi.fn();
const getSession = vi.fn();
vi.mock("@/lib/supabase", () => ({
  createClient: () => ({ auth: { refreshSession, getSession } }),
}));
const OVER = { data: { session: null }, error: { name: "AuthSessionMissingError" } };

// handleAuthExpiry is imported dynamically per-test (after vi.resetModules) so
// each case gets a fresh module-level in-flight guard; only the stateless
// isUnauthorizedError is safe to bind statically.
import { isUnauthorizedError } from "./authExpiry";

// The suite runs in the node environment (no DOM — component tests here use
// renderToStaticMarkup), so stub a minimal window with just the surface
// handleAuthExpiry touches.
function setPath(pathname: string, search = "") {
  const assign = vi.fn();
  vi.stubGlobal("window", { location: { pathname, search, assign } });
  return assign;
}

describe("isUnauthorizedError", () => {
  it("detects the tRPC UNAUTHORIZED shape by code and by httpStatus", () => {
    expect(isUnauthorizedError({ data: { code: "UNAUTHORIZED" } })).toBe(true);
    expect(isUnauthorizedError({ data: { httpStatus: 401 } })).toBe(true);
  });

  it("ignores other errors", () => {
    expect(isUnauthorizedError({ data: { httpStatus: 500 } })).toBe(false);
    expect(isUnauthorizedError({ data: { code: "NOT_FOUND" } })).toBe(false);
    expect(isUnauthorizedError(new Error("network"))).toBe(false);
    expect(isUnauthorizedError(null)).toBe(false);
  });
});

describe("handleAuthExpiry", () => {
  beforeEach(() => {
    refreshSession.mockReset();
    getSession.mockReset().mockResolvedValue({ data: { session: null } });
    vi.resetModules();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("self-heals without redirecting when refresh returns a session", async () => {
    const assign = setPath("/trips/t1/leaderboard");
    refreshSession.mockResolvedValue({ data: { session: { access_token: "x" } } });

    // Re-import to reset the module-level in-flight guard.
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    await fn();

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it("redirects to /login when Auth says the session is over", async () => {
    const assign = setPath("/trips/t1/leaderboard");
    refreshSession.mockResolvedValue(OVER);

    const { handleAuthExpiry: fn } = await import("./authExpiry");
    await fn();

    expect(assign).toHaveBeenCalledWith(
      "/login?next=%2Ftrips%2Ft1%2Fleaderboard"
    );
  });

  it("stays when nobody answered, and looks again at the next 401", async () => {
    const assign = setPath("/game/g1");
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    const noAnswer = (name: string, more = {}) => ({ data: { session: null }, error: { name, ...more } });
    refreshSession.mockRejectedValueOnce(new Error("Failed to fetch"));
    refreshSession.mockResolvedValueOnce(noAnswer("AuthRetryableFetchError", { status: 0 }));
    refreshSession.mockResolvedValueOnce(noAnswer("AuthRetryableFetchError", { status: 503 }));
    refreshSession.mockResolvedValueOnce(noAnswer("AuthApiError", { status: 429, code: "over_request_rate_limit" }));
    refreshSession.mockResolvedValueOnce(noAnswer("AuthRefreshDiscardedError"));
    for (let i = 0; i < 5; i++) await fn();
    expect(assign).not.toHaveBeenCalled();

    refreshSession.mockResolvedValue(OVER);
    await fn();
    expect(refreshSession).toHaveBeenCalledTimes(6);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("stays when another tab renewed the session while this one was asking", async () => {
    const assign = setPath("/game/g1");
    refreshSession.mockResolvedValue({ data: { session: null }, error: { code: "refresh_token_already_used" } });
    getSession.mockResolvedValue({ data: { session: { access_token: "theirs" } } });
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    await fn();
    expect(assign).not.toHaveBeenCalled();
  });

  it("carries the query string through ?next= (the game panel is ?game=)", async () => {
    const assign = setPath("/trips/t1/games/match/new", "?game=g9");
    refreshSession.mockResolvedValue(OVER);

    const { handleAuthExpiry: fn } = await import("./authExpiry");
    await fn();

    expect(assign).toHaveBeenCalledWith(
      "/login?next=%2Ftrips%2Ft1%2Fgames%2Fmatch%2Fnew%3Fgame%3Dg9"
    );
  });

  it("does nothing on a public route (no refresh, no redirect)", async () => {
    const assign = setPath("/login");
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    await fn();

    expect(refreshSession).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("collapses a burst of 401s into a single refresh/redirect", async () => {
    const assign = setPath("/trips/t1/leaderboard");
    refreshSession.mockResolvedValue(OVER);

    const { handleAuthExpiry: fn } = await import("./authExpiry");
    // Three simultaneous 401s from one batched poll.
    await Promise.all([fn(), fn(), fn()]);

    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("stays, and says so, when something they did was refused, and once is enough", async () => {
    const assign = setPath("/game/g1/settings");
    refreshSession.mockResolvedValue(OVER);
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    const { isSignedOut } = await import("./signedOut");
    // The read that saw it first is on its way when they tap.
    await Promise.all([fn(), fn(true)]);
    expect([isSignedOut(), refreshSession.mock.calls.length]).toEqual([true, 1]);
    await fn();
    expect(assign).not.toHaveBeenCalled();
  });

  it("stays over an open sheet, and leaves once nothing is open", async () => {
    const assign = setPath("/crews");
    let open = true;
    vi.stubGlobal("document", { querySelector: () => (open ? {} : null), querySelectorAll: () => [] });
    refreshSession.mockResolvedValue(OVER);
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    await fn();
    expect(assign).not.toHaveBeenCalled();
    vi.resetModules();
    open = false;
    const { handleAuthExpiry: again } = await import("./authExpiry");
    await again();
    expect(assign).toHaveBeenCalledWith("/login?next=%2Fcrews");
  });

  it("never asks someone to sign in again who wasn't signed in", async () => {
    setPath("/");
    refreshSession.mockResolvedValue(OVER);
    const { handleAuthExpiry: fn, setNobody } = await import("./authExpiry");
    const { isSignedOut } = await import("./signedOut");
    setNobody(true);
    expect(await fn(true)).toBe("public");
    expect(isSignedOut()).toBe(false);
  });

  it("says so on Home for a tap, and never on a page for signed-out people", async () => {
    refreshSession.mockResolvedValue(OVER);
    const { handleAuthExpiry: fn } = await import("./authExpiry");
    const { isSignedOut } = await import("./signedOut");
    setPath("/invite/abc");
    expect(await fn(true)).toBe("public");
    setPath("/");
    expect(await fn(), "a read on Home").toBe("public");
    expect(isSignedOut()).toBe(false);
    const assign = setPath("/");
    expect(await fn(true)).toBe("over");
    expect(isSignedOut()).toBe(true);
    expect(assign).not.toHaveBeenCalled();
  });
});

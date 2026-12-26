import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, pinHeaders } from "./apiFetch";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function sent(): { headers: Headers; method?: string } {
  const [, init] = vi.mocked(fetch).mock.calls[0]!;
  return { headers: new Headers(init?.headers), method: init?.method };
}

describe("apiFetch", () => {
  it("names the page's deployment, keeping the caller's own headers", async () => {
    vi.stubEnv("NEXT_DEPLOYMENT_ID", "dpl_page");
    vi.stubGlobal("fetch", vi.fn(async () => new Response()));
    await apiFetch("/api/places", { method: "POST", headers: { "Content-Type": "application/json" } });
    expect(sent().headers.get("x-deployment-id")).toBe("dpl_page");
    expect(sent().headers.get("content-type")).toBe("application/json");
    expect(sent().method).toBe("POST");
  });

  it("sends nothing extra where there is no deployment id", async () => {
    vi.stubEnv("NEXT_DEPLOYMENT_ID", "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response()));
    await apiFetch("/api/places");
    expect(vi.mocked(fetch).mock.calls[0]).toEqual(["/api/places"]);
    expect(pinHeaders()).toEqual({});
  });
});

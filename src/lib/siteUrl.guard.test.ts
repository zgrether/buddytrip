import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { siteUrl } from "./siteUrl";

afterEach(() => vi.unstubAllEnvs());

describe("the site's address", () => {
  it("is the named domain, then the deployment's own, then localhost", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.test");
    vi.stubEnv("VERCEL_URL", "preview.vercel.app");
    expect(siteUrl()).toBe("https://site.test");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(siteUrl()).toBe("https://preview.vercel.app");
    vi.stubEnv("VERCEL_URL", "");
    expect(siteUrl()).toBe("http://localhost:3000");
  });

  it("is worked out in one file", () => {
    const src = resolve(__dirname, "..");
    const readers = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /env\.(NEXT_PUBLIC_SITE_URL|VERCEL_URL)/.test(readFileSync(join(src, f), "utf8")));
    expect(readers).toEqual([join("lib", "siteUrl.ts")]);
  });
});

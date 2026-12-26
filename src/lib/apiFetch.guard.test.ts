import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** A browser call to our own API that skips `apiFetch`, or a tRPC link without `pinHeaders`, reaches whatever
 *  deployment is newest (#1505). This reads the client source for both. */
const SRC = path.resolve(__dirname, "..");
const SERVER = ["server/", "app/api/"];

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .map((f) => f.split(path.sep).join("/"))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !SERVER.some((d) => f.startsWith(d)))
  .map((rel) => ({ rel, source: readFileSync(path.join(SRC, rel), "utf8") }));

const BARE = /(?<![\w.])(?:window\.|globalThis\.)?fetch\(\s*[`"']\/api\//g;
const LINK = /\b(?:httpLink|httpBatchLink|httpBatchStreamLink|httpSubscriptionLink)\(\{[^}]*?(?:\$\{[^}]*\}[^}]*?)*\}\)/g;

describe("calls to our API are pinned", () => {
  it("the matchers find what they're for", () => {
    expect('await fetch("/api/places")'.match(BARE)).toHaveLength(1);
    expect("window.fetch(\n  `/api/x?q=${q}`)".match(BARE)).toHaveLength(1);
    expect('apiFetch("/api/places")'.match(BARE)).toBeNull();
    expect("httpLink({ url: `${base()}/api/trpc`, transformer })".match(LINK)).toHaveLength(1);
  });

  it("no browser code calls fetch on /api/ itself", () => {
    expect(files.filter((f) => f.source.match(BARE)).map((f) => f.rel)).toEqual([]);
  });

  it("every tRPC link sends the pin", () => {
    const links = files.flatMap((f) => (f.source.match(LINK) ?? []).map((link) => ({ rel: f.rel, link })));
    expect(links.length).toBeGreaterThanOrEqual(2);
    expect(links.filter((l) => !/headers:\s*pinHeaders\b/.test(l.link)).map((l) => l.rel)).toEqual([]);
  });
});

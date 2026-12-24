import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PARKED, PARKED_E2E, PARKED_VITEST } from "./parkedTests";

const ROOT = resolve(__dirname, "../..");

describe("the parked tests only get fewer", () => {
  it.each(Object.entries(PARKED))("holds exactly the count written beside %s's", (_, part) => {
    expect({ vitest: part.vitest.length, e2e: part.e2e.length }).toEqual(part.count);
  });

  it("never grows past the 178 and 18 it had after P1-12", () => {
    expect(PARKED_VITEST.length).toBeLessThanOrEqual(178);
    expect(PARKED_E2E.length).toBeLessThanOrEqual(18);
  });

  it("names files that exist, each once", () => {
    const all = [...PARKED_VITEST, ...PARKED_E2E];
    expect(all.filter((f) => !existsSync(resolve(ROOT, f))), "a deleted test leaves the list too").toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });
});

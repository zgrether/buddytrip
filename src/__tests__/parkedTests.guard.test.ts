import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PARKED_COUNT, PARKED_E2E, PARKED_VITEST } from "./parkedTests";

const ROOT = resolve(__dirname, "../..");

describe("the parked tests only get fewer", () => {
  it("holds exactly the count written beside the list", () => {
    expect({ vitest: PARKED_VITEST.length, e2e: PARKED_E2E.length }).toEqual(PARKED_COUNT);
  });

  it("never grows past the 231 and 18 it started with", () => {
    expect(PARKED_COUNT.vitest).toBeLessThanOrEqual(231);
    expect(PARKED_COUNT.e2e).toBeLessThanOrEqual(18);
  });

  it("names files that exist, each once", () => {
    const all = [...PARKED_VITEST, ...PARKED_E2E];
    expect(all.filter((f) => !existsSync(resolve(ROOT, f))), "a deleted test leaves the list too").toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });
});

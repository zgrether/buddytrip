import { describe, expect, it } from "vitest";
import { unsavedOnPhone } from "./entrySaver";

describe("what signing out would leave on the phone", () => {
  it("counts this login's entries in every game, and nobody else's", () => {
    const kept = new Map([
      ["pmdf.entries.v2:ann:g1", '{"a":{},"b":{}}'],
      ["pmdf.entries.v2:ann:g2", '{"a":{}}'],
      ["pmdf.entries.v2:ann:g3", "not json"],
      ["pmdf.entries.v2:bob:g1", '{"a":{}}'],
      ["other", '{"a":{}}'],
    ]);
    const storage = { length: kept.size, key: (i: number) => [...kept.keys()][i] ?? null, getItem: (k: string) => kept.get(k) ?? null };
    expect(unsavedOnPhone("ann", storage)).toBe(3);
    expect(unsavedOnPhone("cat", storage)).toBe(0);
  });
});

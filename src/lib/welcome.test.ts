import { describe, expect, it } from "vitest";
import { welcomePath } from "./welcome";

describe("where a sign-in lands", () => {
  it("is /welcome, which goes on to where they were going", () => {
    expect(welcomePath("/game/g1?x=1")).toBe("/welcome?next=%2Fgame%2Fg1%3Fx%3D1");
    for (const nowhere of [null, undefined, "", "/", "//evil.example", "https://evil.example"]) expect(welcomePath(nowhere)).toBe("/welcome");
  });
  it("never wraps itself", () => {
    for (const p of ["/welcome", "/welcome?next=%2Fyou"]) expect(welcomePath(p)).toBe(p);
  });
});

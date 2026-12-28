import { expect, it } from "vitest";
import { markOf } from "./ScoreMark";

it("marks a score by how far from par it is, and nothing without a par", () => {
  expect([1, 2, 3, 4, 5, 6, 9].map((s) => markOf(s, 4))).toEqual(["eagle", "eagle", "birdie", null, "bogey", "double", "double"]);
  expect(markOf(3, undefined)).toBeNull();
});

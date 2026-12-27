import { describe, expect, it } from "vitest";
import { addName, newDraft, playersOf, swapSeats, togglePick } from "./startDraft";

const ids = () => {
  let n = 0;
  return () => `seat${++n}`;
};

describe("who's playing", () => {
  it("starts with me in, and seats people in the order they're picked", () => {
    let d = newDraft("g", { personId: "me" });
    d = togglePick(togglePick(d, "dad"), "mom");
    expect(playersOf(d, ["me", "mom", "dad"], ids())).toEqual([
      { id: "seat1", personId: "me", seat: 0 }, { id: "seat2", personId: "dad", seat: 1 }, { id: "seat3", personId: "mom", seat: 2 },
    ]);
  });
  it("takes someone out, and puts them back at the end", () => {
    const d = togglePick(newDraft("g", { personId: "me" }), "mom");
    expect(togglePick(d, "me").picked).toEqual(["mom"]);
    expect(togglePick(togglePick(d, "me"), "me").picked).toEqual(["mom", "me"]);
  });
  it("has two people trade places", () => {
    const d = { ...newDraft("g", { personId: "a" }), picked: ["a", "b", "c"] };
    expect(swapSeats(d, "a", "c").picked).toEqual(["c", "b", "a"]);
  });
  it("with no crew, says which name is mine", () => {
    const d = addName(newDraft("g", { id: "n1", name: "Zach" }), "n2", "Lou");
    expect(playersOf(d, [], ids())).toEqual([{ id: "seat1", name: "Zach", isMe: true, seat: 0 }, { id: "seat2", name: "Lou", seat: 1 }]);
  });
  it("leaves out someone who left the crew since", () => {
    const d = togglePick(newDraft("g", { personId: "gone" }), "mom");
    expect(playersOf(d, ["mom"], ids())).toEqual([{ id: "seat1", personId: "mom", seat: 0 }]);
  });
});

import { describe, expect, it } from "vitest";
import { addName, moveDraft, newDraft, playersOf, swapSeats, togglePick } from "./startDraft";

const ids = () => {
  let n = 0;
  return () => `seat${++n}`;
};

describe("the same game in another crew, or in none", () => {
  const d = { ...newDraft("g", { personId: "me" }), names: [{ id: "n1", name: "Mom" }, { id: "n2", name: "Lou" }], picked: ["n1", "me", "n2"], strokes: { me: 3, n1: 5 }, partner: "n1" };
  it("makes me my own name in a game with no crew", () => {
    const none = moveDraft(d, "me", { id: "login", name: "Zach" }, []);
    expect(playersOf(none, [], ids())).toEqual([
      { id: "seat1", name: "Mom", strokes: 5, seat: 0 }, { id: "seat2", name: "Zach", isMe: true, strokes: 3, seat: 1 }, { id: "seat3", name: "Lou", seat: 2 },
    ]);
  });
  it("seats the names that are somebody there, and keeps what was chosen for them", () => {
    const moved = moveDraft(d, "me", { personId: "me2" }, [{ id: "n1", personId: "mom2" }, { id: "n2", personId: null }]);
    expect(playersOf(moved, ["me2", "mom2"], ids())).toEqual([
      { id: "seat1", personId: "mom2", strokes: 5, seat: 0 }, { id: "seat2", personId: "me2", strokes: 3, seat: 1 }, { id: "seat3", name: "Lou", seat: 2 },
    ]);
    expect(moved.partner).toBe("mom2");
  });
});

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

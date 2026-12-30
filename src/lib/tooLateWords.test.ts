import { describe, expect, it } from "vitest";
import { tooLateWords } from "./vocabulary";

describe("a score the game finished without (P3-19)", () => {
  const { score, winner } = tooLateWords;
  it("names it, and says what its reader can do", () => {
    expect(tooLateWords([score("Dad", "14")], true)).toBe("Dad's 14 wasn't saved. Tap Correct scores to change it.");
    expect(tooLateWords([score("Dad", "14")], false)).toBe("Dad's 14 wasn't saved. This game is finished.");
  });
  it("names three, and counts more", () => {
    const some = [score("Dad", "14"), score("Mom", null), winner("Hole 7")];
    expect(tooLateWords(some, true)).toBe("Dad's 14, Mom's cleared score, and Hole 7's winner weren't saved. Tap Correct scores to change them.");
    expect(tooLateWords([...some, score("Lou", "3")], false)).toBe("4 scores weren't saved. This game is finished.");
  });
});

import { describe, expect, it } from "vitest";
import { fits } from "./gameCrew";
import { byMonth } from "./home";
import { GAME_CREW_WORD, YOUR_GAMES_WORD } from "./vocabulary";

const who = (...names: string[]) => names.map((name, i) => ({ id: `${name.trim()}${i}`, name }));

describe("who a typed name is in a crew", () => {
  it("doesn't mind capitals or spaces at the ends", () => {
    expect(fits(who(" mom ", "Dad"), who("Mom", "Dad", "Kate"))).toEqual([{ id: "mom0", personId: "Mom0", people: 1 }, { id: "Dad1", personId: "Dad1", people: 1 }]);
    expect(fits(who("Mo"), who("Mom"))).toEqual([{ id: "Mo0", personId: null, people: 0 }]);
  });
  it("guesses nobody when two people have the name, or two names would be one person", () => {
    expect(fits(who("Bill"), who("Bill", "bill"))[0]).toMatchObject({ personId: null, people: 2 });
    expect(fits(who("Bill", "bill"), who("Bill")).map((s) => s.personId)).toEqual([null, null]);
  });
});

it("says who is in a crew as it's drawn", () => {
  expect(GAME_CREW_WORD.addLine(["Zach", "Mom", "Dad"])).toBe("Zach, Mom and Dad are all in that crew.");
  expect(GAME_CREW_WORD.addLine(["Zach", "Mom"])).toBe("Zach and Mom are both in that crew.");
  expect(GAME_CREW_WORD.addLine(["Mom"])).toBe("Mom is in that crew.");
  expect(GAME_CREW_WORD.allIn(["Gina", "Jo", "Lu"])).toBe("Gina, Jo and Lu are all in it");
  expect(GAME_CREW_WORD.notIn(["Lu"])).toBe("Lu isn\u2019t in it");
  expect(GAME_CREW_WORD.makeAsk(["A", "B", "C", "D", "E"])).toBe("Make a crew with A, B, C and 2 more?");
});

describe("Your games", () => {
  const line = { winners: ["Zach", "Mom"], tied: false, margin: null, crew: { name: "Test Crew" }, correctionsOpen: false };
  it("says who won and where", () => {
    expect(YOUR_GAMES_WORD.line({ ...line, margin: "3&2" })).toBe("Zach and Mom won 3&2 \u00b7 Test Crew");
    expect(YOUR_GAMES_WORD.line({ ...line, margin: "1 UP" })).toBe("Zach and Mom won 1 up \u00b7 Test Crew");
    expect(YOUR_GAMES_WORD.line({ ...line, tied: true, crew: null })).toBe("Zach and Mom tied \u00b7 No crew");
    expect(YOUR_GAMES_WORD.line({ ...line, winners: [], crew: null }), "no result").toBe("No crew");
    expect(YOUR_GAMES_WORD.line({ ...line, margin: "3&2", correctionsOpen: true }), "open for corrections").toBe("Test Crew");
  });
  it("is by month, with the year once it's over", () => {
    const now = new Date(2026, 11, 28);
    const at = (y: number, m: number, d: number) => ({ at: new Date(y, m, d, 12).toISOString() });
    const months = byMonth([at(2026, 11, 27), at(2026, 11, 1), at(2026, 10, 30), at(2025, 10, 30)], (d) => YOUR_GAMES_WORD.month(d, now));
    expect(months.map((m) => [m.month, m.games.length])).toEqual([["December", 2], ["November", 1], ["November 2025", 1]]);
  });
});

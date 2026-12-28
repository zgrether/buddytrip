import { describe, expect, it } from "vitest";
import { askedCard, askState } from "./askToFinish";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const game = (over: object = {}, finishing: object = {}) => ({
  status: "active" as const, scoringEnabled: true, competitionId: null, scores: [{ unitId: "a", label: "1", value: 1, at: "2026-12-04T10:00:00Z" }], holes: [], skins: [],
  finishing: { askedAt: null, lastScoredAt: "2026-12-04T10:00:01Z", ...finishing }, ...over,
});

describe("asking for a finish", () => {
  it("can be done once nobody has scored for three days", () => {
    expect(askState(game(), NOW)).toEqual({ kind: "quiet", since: new Date("2026-12-04T10:00:01Z") });
    expect(askState(game({}, { lastScoredAt: "2026-12-07T12:00:01Z" }), NOW)).toBeNull();
    expect(askState(game({}, { lastScoredAt: "2026-12-07T12:00:00Z" }), NOW)).not.toBeNull();
  });
  it("can't once a score or a clear has come since the game was read", () => {
    expect(askState(game({ scores: [{ unitId: "a", label: "2", value: 1, at: "2026-12-10T11:00:00Z" }] }), NOW)).toBeNull();
    expect(askState(game({ clears: [{ kind: "score", unitId: "a", label: "1", at: "2026-12-10T11:00:00Z" }] }), NOW)).toBeNull();
  });
  it("says when it finishes, three days after the ask", () => {
    expect(askState(game({}, { askedAt: "2026-12-09T08:00:00Z" }), NOW)).toEqual({ kind: "asked", finishesAt: new Date("2026-12-12T08:00:00Z") });
  });
  it.each([["finished", { status: "complete" as const }], ["not open for scoring", { scoringEnabled: false }], ["in a competition", { competitionId: "c" }]])("isn't there for a game that is %s", (_, over) => {
    expect(askState(game(over, { askedAt: "2026-12-09T08:00:00Z" }), NOW)).toBeNull();
  });
  it("counts who won a hole, and skins, as scores", () => {
    const hole = (at: string) => ({ scores: [], holes: [{ matchId: "m", hole: 1, result: "side_a" as const, at }] });
    expect(askState(game(hole("2026-12-04T10:00:00Z")), NOW)?.kind).toBe("quiet");
    expect(askState(game(hole("2026-12-10T11:00:00Z")), NOW)).toBeNull();
    expect(askState(game({ scores: [], skins: [{ groupId: "g", hole: 1, result: "tied", winnerId: null, at: "2026-12-04T10:00:00Z" }] }), NOW)?.kind).toBe("quiet");
  });
  it("isn't there with no score at all, or with every score cleared", () => {
    expect(askState(game({ scores: [] }, { lastScoredAt: null }), NOW)).toBeNull();
    expect(askState(game({ scores: [] }), NOW)).toBeNull();
  });
});

describe("what the card says once someone has asked", () => {
  const [zach, mom] = [{ name: "Zach" }, { name: "Mom" }];
  const told = { organizer: zach, iOrganize: false, askedBy: mom, iAsked: false };
  const day = new Date(2026, 11, 30, 12);
  const [nobody, unlessYou] = ["If nobody does, it finishes by itself on Dec 30.", "If you don\u2019t, it finishes by itself on Dec 30."];
  it.each([
    ["to the one who asked", { iAsked: true }, zach, "You asked Zach to finish the game", nobody],
    ["to the organizer", { iOrganize: true }, mom, "Mom wants you to finish the game", unlessYou],
    ["to anyone else", {}, zach, "Mom asked Zach to finish the game", nobody],
    ["to the organizer, when who asked isn't known", { iOrganize: true, askedBy: null }, zach, "Someone wants you to finish the game", unlessYou],
    ["to anyone else, when who asked isn't known", { askedBy: null }, zach, "Someone asked Zach to finish the game", nobody],
  ])("%s", (_, over, face, title, sub) => {
    expect(askedCard({ ...told, ...over }, day)).toEqual({ face, title, sub });
  });
});

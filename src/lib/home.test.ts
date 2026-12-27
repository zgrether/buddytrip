import { describe, expect, it } from "vitest";
import { scoresChange } from "./liveUpdates";
import { comingUp, currentItems, isCurrent, ownStanding, withScores, type HomeGame, type HomeItem } from "./home";

const TODAY = "2026-12-24";
const item = (id: string, over: Partial<HomeItem> = {}): HomeItem => ({
  id, kind: "game", title: id, state: "active", locked: false, startsOn: null, endsOn: null, at: "2026-12-24T12:00:00+00:00", crew: null, gameTypeId: null, sheet: null, game: null, ...over,
});
const trip = (id: string, startsOn: string | null, endsOn: string | null, state = "trip") => item(id, { kind: "trip", state, startsOn, endsOn });
const cup = (id: string, state: string, startsOn: string | null, endsOn: string | null = null) => item(id, { kind: "competition", state, startsOn, endsOn });
const ids = (items: HomeItem[]) => items.map((i) => i.id);

describe("Current", () => {
  it.each([
    ["on its first day", trip("t", TODAY, "2026-12-27"), true],
    ["on its last day", trip("t", "2026-12-20", TODAY), true],
    ["the day after", trip("t", "2026-12-20", "2026-12-23"), false],
    ["the day before", trip("t", "2026-12-25", "2026-12-27"), false],
    ["a one-day trip with no end", trip("t", TODAY, null), true],
    ["no dates", trip("t", null, null), false],
    ["a trip whose cup is decided, with a day to go", trip("t", "2026-12-20", TODAY, "completed"), true],
    ["a competition that is decided", cup("c", "completed", "2026-12-20", TODAY), false],
    ["a live competition with no dates", cup("c", "active", null), true],
  ])("%s", (_, event, on) => expect(isCurrent(event, TODAY)).toBe(on));

  it("is live games, then what is on, then games ready for play", () => {
    const games = [item("live"), item("ready", { state: "pending" })];
    expect(ids(currentItems(games, [trip("on", TODAY, TODAY), trip("later", "2027-01-01", null)], TODAY))).toEqual(["live", "on", "ready"]);
  });
});

describe("Coming up", () => {
  it("is the next two with a date, soonest first, in planning or not", () => {
    const events = [trip("feb", "2027-02-01", null), cup("jan", "upcoming", "2027-01-05"), { ...cup("dec", "upcoming", "2026-12-25"), locked: true }, trip("on", TODAY, null), cup("undated", "upcoming", null)];
    expect(ids(comingUp(events, TODAY))).toEqual(["dec", "jan"]);
  });
  it("doesn't repeat what is already live", () => {
    expect(comingUp([cup("early", "active", "2026-12-26")], TODAY)).toEqual([]);
  });
});

describe("a live game's card", () => {
  const score = (unitId: string, label: string, value: number) => ({ unitId, label, value });
  const game = (over: Partial<HomeGame> = {}): HomeGame => ({
    config: {}, players: [{ id: "ann", name: "Ann", groupId: null }, { id: "bob", name: "Bob", groupId: null }], groups: [], meId: "bob", manage: false, correctionsOpen: false,
    scores: [score("ann", "1", 12), score("bob", "1", 30), score("bob", "3", -5), score("bob", "start", 10)], ...over,
  });
  it("says my own total and the rounds I have a score in", () => {
    expect(ownStanding(game()), "a starting number counts, and isn't a round").toEqual({ total: 35, thru: 2 });
  });
  it.each([["watching", { meId: null }], ["with no score of my own", { scores: [score("ann", "1", 12)] }]])("says nothing %s", (_, over) => {
    expect(ownStanding(game(over))).toBeNull();
  });
  it("takes scores into the one game they are for", () => {
    const home = { current: [item("g", { game: game() }), item("h", { game: game() })], recent: [] };
    const next = withScores(home, "g", scoresChange({ kind: "scores", cells: [{ playerId: "ann", playGroupId: null, unit: "2", value: 1, at: "2026-12-24T10:00:00Z" }, { playerId: "bob", playGroupId: null, unit: "3", value: null, at: "2026-12-24T10:00:00Z" }] })!);
    expect(next.current.map((i) => i.game!.scores.length)).toEqual([4, 4]);
    expect(next.current[0].game!.clears).toHaveLength(1);
    expect(next.current[1]).toBe(home.current[1]);
  });
});

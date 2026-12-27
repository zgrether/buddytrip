import { describe, expect, it } from "vitest";
import { comingUp, currentItems, isCurrent, recentGames, type FinishedGame, type HomeItem } from "./home";

const TODAY = "2026-12-24";
const item = (id: string, over: Partial<HomeItem> = {}): HomeItem => ({
  id, kind: "game", title: id, state: "active", locked: false, startsOn: null, endsOn: null, at: "2026-12-24T12:00:00+00:00", crew: null, gameTypeId: null, sheet: null, players: [], ...over,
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

describe("Recent", () => {
  const done = (id: string, group: string, over: Partial<HomeItem> = {}): FinishedGame => ({ ...item(id, { state: "complete", gameTypeId: "gtt_skins", ...over }), group });
  it("is one row for the same game with the same people, the latest, three at most", () => {
    const finished = [done("a2", "ann,bob"), done("a1", "ann,bob"), done("golf", "ann,bob", { gameTypeId: "gtt_stroke_play" }), done("cat", "ann,cat"), done("dan", "ann,dan")];
    const rows = recentGames(finished);
    expect(ids(rows)).toEqual(["a2", "golf", "cat"]);
    expect(rows[0]).not.toHaveProperty("group");
  });
  it("tells two games on the same sheet apart by their names", () => {
    const on = (id: string, title: string | null) => done(id, "ann,bob", { sheet: "s", title });
    expect(ids(recentGames([on("r2", "Rummy"), on("r1", "rummy "), on("h", "Hearts"), on("none", null)]))).toEqual(["r2", "h", "none"]);
  });
});

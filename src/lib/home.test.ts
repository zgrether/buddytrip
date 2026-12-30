import { describe, expect, it } from "vitest";
import { entriesChange } from "./liveUpdates";
import { DEFAULT_RULES } from "./sheets/library";
import { standingsWords } from "./vocabulary";
import { comingUp, currentItems, isCurrent, standingsOf, withCorrection, withScores, type HomeGame, type HomeItem } from "./home";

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
    entryMode: "score", config: {}, modifiers: {}, scorecardSchema: null, matches: [], holes: [], skins: [], players: [{ id: "ann", name: "Ann", groupId: null, strokes: null }, { id: "bob", name: "Bob", groupId: null, strokes: null }], groups: [], meId: "bob", manage: false, correctionsOpen: false, hasRules: false,
    scores: [score("ann", "1", 12), score("bob", "1", 30), score("bob", "3", -5), score("bob", "start", 10)], ...over,
  });
  const line = (over: Partial<HomeGame>) => {
    const s = standingsOf(item("g", { sheet: "blank", game: game(over) }));
    return s && standingsWords(s.standings, s.of, s.last);
  };
  const people = (...names: string[]) => names.map((name) => ({ id: name, name, groupId: null, strokes: null }));
  it("has everyone's total, best first, and counts who has no score yet", () => {
    expect(line({}), "a starting number counts").toBe("Bob 35 \u00b7 Ann 12");
    expect(line({ players: people("Mom", "Dad", "Kate"), scores: [score("Dad", "1", -4), score("Kate", "1", 9)] })).toBe("Kate 9 \u00b7 Dad \u22124 \u00b7 1 more");
  });
  it("has someone with a starting number and no round", () => {
    expect(line({ scores: [score("ann", "1", 5), score("ann", "2", 49), score("bob", "start", 75)] })).toBe("Bob 75 \u00b7 Ann 54");
  });
  it("goes by the game's own rule, and ties keep seat order", () => {
    const over = { players: people("Mom", "Dad", "Kate"), scores: [score("Kate", "1", 7), score("Dad", "1", 7), score("Mom", "1", 30)] };
    expect(line(over)).toBe("Mom 30 \u00b7 Dad 7 \u00b7 Kate 7");
    expect(line({ ...over, config: { rules: { ...DEFAULT_RULES, wins: "lowest" } } })).toBe("Dad 7 \u00b7 Kate 7 \u00b7 Mom 30");
  });
  it("has no standings before the first score", () => {
    expect(line({ scores: [] })).toBeNull();
  });
  it("says how a round of golf stands, in each format, and how far they are", () => {
    const golf = (gameTypeId: string, over: Partial<HomeGame>) => {
      const s = standingsOf(item("g", { gameTypeId, game: game({ scores: [], scorecardSchema: { units: { count: 18, labels: Array.from({ length: 18 }, (_, i) => String(i + 1)) } }, ...over }) }));
      return s && standingsWords(s.standings, s.of, s.last);
    };
    expect(golf("gtt_stroke_play", { scores: [score("ann", "1", 5), score("bob", "1", 4), score("bob", "2", 4)] })).toBe("Bob 4 \u00b7 Ann 5 \u00b7 thru 1");
    expect(golf("gtt_stroke_play", {})).toBeNull();
    expect(golf("gtt_match_play", { entryMode: "outcome", matches: [{ id: "m", number: 1, aId: "ann", bId: "bob" }], holes: [{ matchId: "m", hole: 1, result: "side_b" }] })).toBe("Bob 1 up thru 1");
    const players = people("Ann", "Bob").map((p) => ({ ...p, groupId: "s" }));
    expect(golf("gtt_skins", { entryMode: "outcome", players, groups: [{ id: "s", name: null, strokes: null }], skins: [{ groupId: "s", hole: 1, result: "won", winnerId: "Bob" }, { groupId: "s", hole: 2, result: "tied", winnerId: null }] })).toBe("Bob 1 skin \u00b7 Ann 0 \u00b7 hole 3 worth 2");
  });
  it("takes who won a hole into a match", () => {
    const home = { current: [item("g", { game: game() })] };
    const next = withScores(home, "g", entriesChange({ kind: "outcomes", cells: [{ matchId: "m", groupId: null, hole: 4, result: "halved", winnerId: null, at: "2026-12-24T10:00:00Z" }] })!);
    expect(next.current[0].game!.holes).toMatchObject([{ matchId: "m", hole: 4, result: "halved" }]);
  });
  it("takes scores into the one game they are for", () => {
    const home = { current: [item("g", { game: game() }), item("h", { game: game() })], recent: [] };
    const next = withScores(home, "g", entriesChange({ kind: "scores", cells: [{ playerId: "ann", playGroupId: null, unit: "2", value: 1, at: "2026-12-24T10:00:00Z" }, { playerId: "bob", playGroupId: null, unit: "3", value: null, at: "2026-12-24T10:00:00Z" }] })!);
    expect(next.current.map((i) => i.game!.scores.length)).toEqual([4, 4]);
    expect(next.current[0].game!.clears).toHaveLength(1);
    expect(next.current[1]).toBe(home.current[1]);
  });
  it("opens the one finished game for corrections, and closes it", () => {
    const home = { recent: [item("g", { game: game() }), item("h", { game: game() })] };
    const open = withCorrection(home, "g", true);
    expect(open.recent.map((i) => i.game!.correctionsOpen)).toEqual([true, false]);
    expect(withCorrection(open, "g", false)).toEqual(home);
  });
});

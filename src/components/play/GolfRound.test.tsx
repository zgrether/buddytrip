import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlayedGame } from "@/lib/playedGame";
import { FINISH_REFUSAL_WORD } from "@/lib/vocabulary";
import { GolfRound } from "./GolfRound";
import type { Canceling } from "./useCancel";

const labels = Array.from({ length: 9 }, (_, i) => String(i + 1));
const game = (more: Partial<PlayedGame> = {}): PlayedGame => ({
  id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active",
  scoringEnabled: true, correctionsOpen: false, entryMode: "score", config: {}, modifiers: {}, scorecardSchema: { units: { count: 9, labels } },
  players: ["Zach", "Brandon"].map((id) => ({ id, name: id, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null })),
  groups: [], matches: [], scores: [], holes: [], skins: [], ...more,
});
const on = (label: string, ...who: string[]) => who.map((unitId) => ({ unitId, label, value: 4 }));
const draw = (g: PlayedGame, mayScore: (id: string) => boolean = () => true, onFinish?: () => void) => renderToStaticMarkup(<GolfRound game={g} mayScore={mayScore} onEnter={() => {}} onFinish={onFinish} />);
const finish = () => {};

describe("a round of stroke play", () => {
  it("opens on the hole in play, at the first player with no score", () => {
    const html = draw(game({ scores: [...on("1", "Zach", "Brandon"), ...on("2", "Zach")] }));
    expect(html).toContain("Brandon, Hole 2: empty");
    expect(html).toContain("Zach, Hole 2: 4");
  });
  it("says Next on the keypad while the box is empty, for the only one still empty too", () => {
    const key = (scores: PlayedGame["scores"], mayScore?: (id: string) => boolean) => draw(game({ scores }), mayScore).match(/bg-pen[^>]*>([^<]*)<\/button>/)?.[1];
    expect(key(on("1", "Zach", "Brandon"))).toBe("Next");
    expect(key([...on("1", "Zach", "Brandon"), ...on("2", "Zach")])).toBe("Next");
    expect(key([], (id) => id === "Zach"), "the only one this person scores").toBe("Next");
  });
  it("opens past a hole once everyone this person may score is in, whoever else is missing", () => {
    const html = draw(game({ scores: on("1", "Zach") }), (id) => id === "Zach");
    expect(html).toContain("Zach, Hole 2: empty");
  });
  it("has no way in for someone who may not score", () => {
    const html = draw(game(), () => false);
    expect(html).not.toContain("Next hole</button>");
    expect(html).not.toContain("10+");
  });
  it("started on the back, has Next hole on the last one until the front is played", () => {
    const back = ["6", "7", "8", "9"].flatMap((label, i) => on(label, "Zach", "Brandon").map((s) => ({ ...s, at: `2026-12-28T09:0${i}:00Z` })));
    const front = (...holes: string[]) => holes.flatMap((label) => on(label, "Zach", "Brandon").map((s) => ({ ...s, at: "2026-12-28T10:00:00Z" })));
    expect(draw(game({ scores: back }))).toContain("Zach, Hole 1: empty");
    expect(draw(game({ scores: [...back, ...front("1")] })), "reopened").toContain("Zach, Hole 2: empty");
    const allIn = draw(game({ scores: [...back, ...front("1", "2", "3", "4", "5")] }));
    expect(allIn).toContain("Zach, Hole 9: 4");
    expect(allIn).not.toContain("Next hole</button>");
  });
});

const eighteen = { scorecardSchema: { units: { count: 18, labels: Array.from({ length: 18 }, (_, i) => String(i + 1)) } } };
const won = (results: ("side_a" | "side_b" | "halved")[]) => results.map((result, i) => ({ matchId: "m", hole: i + 1, result, at: `2026-12-28T09:${10 + i}:00Z` }));
const match = (holes: PlayedGame["holes"], more: Partial<PlayedGame> = {}) =>
  game({ gameTypeId: "gtt_match_play", entryMode: "outcome", matches: [{ id: "m", number: 1, aId: "Zach", bId: "Brandon" }], holes, ...eighteen, ...more });

describe("a match", () => {
  it("asks who won the hole, over how the match stands", () => {
    const html = draw(match(won(["side_a", "halved"])));
    expect(html).toContain("Who won hole 3?");
    expect(html).toMatch(/1 up.*thru 2/);
    expect(html).not.toContain("Next hole</button>");
  });
  it("has Finish round for whoever may, once it's won, and the arrows to play on", () => {
    const over = match(won(Array(10).fill("side_a")));
    expect(draw(over, undefined, finish)).toMatch(/10<span[^>]*>&amp;<\/span>8.*That’s the match.*Tap who won to change it\..*>Finish round<\/button>/);
    expect(draw(over)).not.toContain(">Finish round</button>");
    expect(draw(over, undefined, finish)).toMatch(/<button(?![^>]*disabled="")[^>]*aria-label="Next hole"/);
  });
  it("takes a score for each side when it's played by scores", () => {
    const html = draw(match([], { entryMode: "score", scores: on("1", "Zach") }));
    expect(html).toContain("Zach, Hole 1: 4");
    expect(html).toContain("Brandon, Hole 1: empty");
    expect(html).toContain("10+");
  });
});

describe("skins", () => {
  const skins = (list: (string | null)[], more: Partial<PlayedGame> = {}) => {
    const g = game({ gameTypeId: "gtt_skins", entryMode: "outcome", groups: [{ id: "s", name: null, teeTime: null, strokes: null }], ...more });
    return { ...g, players: g.players.map((p) => ({ ...p, groupId: "s" })), skins: list.map((winnerId, i) => ({ groupId: "s", hole: i + 1, result: winnerId ? ("won" as const) : ("tied" as const), winnerId })) };
  };
  it("says what the hole is worth, and why", () => {
    const html = draw(skins(["Zach", null]));
    expect(html).toContain("Hole 3 is worth 2 skins");
    expect(html).toContain("Hole 2 was tied, so its skin carried over.");
  });
  it("has Finish round once every hole is in, a tied last one too", () => {
    const html = draw(skins([...Array(8).fill("Zach"), null]), undefined, finish);
    expect(html).toContain("Nobody wins its 1 skin.");
    expect(html).toContain(">Finish round</button>");
    expect(html).toContain("That’s 9<");
  });
});

describe("starting on 10", () => {
  const START = "Start on hole 10</button>";
  it("is offered on hole 1 of 18 until something is in", () => {
    expect(draw(game(eighteen))).toContain(START);
    expect(draw(match([]))).toContain(START);
    expect(draw(game({ ...eighteen, scores: on("1", "Zach") }))).not.toContain(START);
    expect(draw(game()), "nine holes").not.toContain(START);
    expect(draw(game(eighteen), () => false), "watching").not.toContain(START);
  });
});

describe("putting a finished round right", () => {
  const round = (scores: PlayedGame["scores"]) => game({ status: "complete", correctionsOpen: true, scores });
  const all = labels.flatMap((l) => on(l, "Zach", "Brandon"));
  it("can be saved only while it still has a result, and says why not", () => {
    expect(draw(round(all), undefined, finish)).toMatch(/<button(?![^>]*disabled="")[^>]*>Save scoring changes/);
    const html = draw(round(on("1", "Zach")), undefined, finish);
    expect(html).toContain(FINISH_REFUSAL_WORD.noRound.replace("'", "&#x27;"));
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Save scoring changes/);
  });
  it("has Cancel when there is something to go back to, and its question takes the keypad's place (P3-16)", () => {
    const g = round(all.filter((s) => s.unitId !== "Brandon" || s.label !== "9"));
    const with_ = (cancel?: Canceling) => renderToStaticMarkup(<GolfRound game={g} mayScore={() => true} onEnter={() => {}} onFinish={finish} cancel={cancel} />);
    expect(with_()).not.toContain(">Cancel<");
    expect(with_({ onCancel: () => {} })).toMatch(/10\+.*>Cancel<\/button>.*>Save scoring changes/);
    const asking = with_({ asking: <p>Undo?</p> });
    expect(asking).toContain("Undo?");
    for (const gone of ["10+", "Save scoring changes", 'aria-pressed="true"']) expect(asking).not.toContain(gone);
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlayedGame } from "@/lib/playedGame";
import { SHEETS } from "@/lib/sheets/library";
import { ROUND_POINTS } from "@/lib/sheets/result";
import { ENTRY_PANELS, type EntryPanelProps } from "./entryPanels";
import { SaveButtons } from "./Finished";
import { ScoreSheet, type ScoreSheetProps } from "./ScoreSheet";
import { undoProblem, type Canceling } from "./useCancel";

const player = (id: string, name: string) => ({ id, name, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null });
const game = (more: Partial<PlayedGame> = {}): PlayedGame => ({
  id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_generic_card", sheet: SHEETS[0].id, name: null, status: "active",
  scoringEnabled: true, correctionsOpen: false, entryMode: "score", config: {}, modifiers: {}, scorecardSchema: null,
  players: [player("a", "Ann"), player("b", "Bob"), player("c", "Cat")], groups: [], matches: [], holes: [], skins: [],
  scores: [{ unitId: "a", label: "1", value: 12 }, { unitId: "b", label: "1", value: -4 }, { unitId: "c", label: "start", value: 12 }], ...more,
});
const draw = (more: Partial<ScoreSheetProps> = {}) => renderToStaticMarkup(<ScoreSheet game={game()} mayScore={() => true} onEnter={() => {}} {...more} />);
const labels = (html: string) => [...html.matchAll(/aria-label="([^"]+: [^"]*)"/g)].map((m) => m[1]);
const leaders = (html: string) => [...html.matchAll(/data-leads="true" aria-label="([^"]+)"/g)].map((m) => m[1]);

describe("the score sheet", () => {
  it("shows every score, a round to fill, and who leads", () => {
    const html = draw();
    expect(labels(html)).toEqual([
      "Ann, Start: empty", "Bob, Start: empty", "Cat, Start: 12", "Ann, Round 1: 12", "Bob, Round 1: -4", "Cat, Round 1: empty", "Ann, Round 2: empty", "Bob, Round 2: empty", "Cat, Round 2: empty",
      "Ann: 12", "Bob: -4", "Cat: 12",
    ]);
    expect(leaders(html), "a starting number is a score").toEqual(["Ann: 12", "Cat: 12"]);
    expect(leaders(draw({ game: game({ config: { rules: { wins: "lowest" } } }) }))).toEqual(["Bob: -4"]);
  });
  it("gives someone else's scores no buttons, and nobody a keypad once it's finished", () => {
    const mine = draw({ mayScore: (id) => id === "b" });
    expect([...mine.matchAll(/<button[^>]*role="gridcell"[^>]*aria-label="([^",]+)/g)].map((m) => m[1])).toEqual(["Bob", "Bob", "Bob"]);
    const done = draw({ mayScore: () => false });
    expect(done).not.toContain("<button");
    expect(done).not.toContain("Round 2");
  });
  it("offers Finish game between rounds, under who leads, to whoever may finish", () => {
    const FINISH = ">Finish game</button>";
    const onFinish = () => {};
    const full = ["a", "b", "c"].map((unitId) => ({ unitId, label: "1", value: 5 }));
    expect(draw({ game: game({ scores: full }), onFinish })).toContain(FINISH);
    expect(draw({ game: game({ scores: full }) }), "someone who doesn't run it").not.toContain(FINISH);
    expect(draw({ onFinish }), "Cat is still to go in round 1").not.toContain(FINISH);
    expect(draw({ game: game({ scores: [...full, { unitId: "a", label: "2", value: 1 }] }), onFinish }), "round 2 has begun").not.toContain(FINISH);
    expect(draw({ game: game({ scores: [{ unitId: "c", label: "start", value: 12 }] }), onFinish }), "a starting number isn't a round").not.toContain(FINISH);
    expect(draw({ game: game({ scores: full }), onFinish, waiting: { says: null } }), "drawn, and not to be tapped, while the game is on its way").toMatch(/<section inert="".*>Finish game<\/button>/);
  });
  it("says who leads, and counts them once more than two are tied", () => {
    const after = (...rounds: number[][]) => draw({ onFinish: () => {}, game: game({ scores: rounds.flatMap((r, i) => r.map((value, p) => ({ unitId: "abc"[p], label: String(i + 1), value }))) }) });
    expect(after([5, 9, 1])).toMatch(/Bob leads with 9<.*After 1 round</);
    expect(after([5, 5, 1], [1, 1, 2])).toMatch(/Ann and Bob lead with 6<.*After 2 rounds</);
    expect(after([5, 5, 5])).toContain("3 players lead with 5<");
  });
  it("says Low wins only when that's the setting", () => {
    expect(draw({ game: game({ config: { rules: { wins: "lowest" } } }) })).toContain("Low wins");
    expect(draw()).not.toContain("wins");
  });
  it("says which scores aren't saved", () => {
    const html = draw({ unsaved: { status: { "score|a|1": "error", "score|b|1": "saving" }, refusals: {} } });
    expect(labels(html)).toContain("Ann, Round 1: 12, not saved");
    expect(html).toContain("1 score not saved");
  });
  // A new way to score is a key, a panel and what its entries are worth. The sheet doesn't change.
  it("takes a way to score it has never seen", () => {
    Object.assign(ROUND_POINTS, { bids: (round: ReadonlyMap<string, number>) => new Map([...round].map(([id, n]) => [id, n * 10])) });
    const asked: EntryPanelProps[] = [];
    const Bids = (props: EntryPanelProps) => {
      asked.push(props);
      return <p>What did you bid?</p>;
    };
    const html = draw({ panels: { ...ENTRY_PANELS, bids: Bids } as typeof ENTRY_PANELS, game: game({ config: { rules: { entry: "bids", roundWord: "Hand" } } }) });
    expect(html).toContain("What did you bid?");
    expect(html).not.toContain("Keypad");
    expect(leaders(html)).toEqual(["Ann: 120"]);
    expect(asked[0]).toMatchObject({ cell: { unitId: "c", round: 1 }, unit: "Hand 1", who: "Cat", held: null });
  });
});

describe("canceling a correction (P3-16)", () => {
  const correcting = game({ status: "complete", correctionsOpen: true });
  const buttons = (cancel?: Canceling) => renderToStaticMarkup(<SaveButtons onSave={() => {}} cancel={cancel} />);
  const off = (html: string, name: string) => new RegExp(`<button[^>]*disabled=""[^>]*>${name}</button>`).test(html);
  it("has Cancel beside Save only when there is something to go back to", () => {
    expect(buttons()).not.toContain(">Cancel<");
    const html = buttons({ onCancel: () => {} });
    expect(html).toMatch(/>Cancel<\/button>.*>Save scoring changes<\/button>/);
    expect([off(html, "Cancel"), off(html, "Save scoring changes")]).toEqual([false, false]);
    const busy = buttons({ busy: true });
    expect([off(busy, "Cancel"), off(busy, "Save scoring changes")], "while it's on its way").toEqual([true, true]);
  });
  it("asks in place of the foot, and no score can be tapped meanwhile", () => {
    const foot = <SaveButtons onSave={() => {}} cancel={{}} />;
    expect(draw({ game: correcting, foot })).toContain("Save scoring changes");
    const html = draw({ game: correcting, foot, asking: <p>Undo?</p> });
    expect(html).toContain("Undo?");
    expect(html).not.toContain("<button");
  });
  it("says it couldn't be done when nobody answered, and otherwise what the server said", () => {
    expect(undoProblem(null)).toBeNull();
    expect(undoProblem(new Error("Failed to fetch"))).toBe("Couldn\u2019t undo the changes. Try again.");
    expect(undoProblem({ message: "<html>", data: { code: "INTERNAL_SERVER_ERROR" } })).toBe("Couldn\u2019t undo the changes. Try again.");
    expect(undoProblem({ message: "Look again.", data: { code: "CONFLICT" } })).toBe("Look again.");
  });
});

describe("opened again after someone joined late", () => {
  const minute = (n: number) => `2026-12-28T20:0${n}:00Z`;
  const players = [["a", "Ann", 0], ["b", "Bob", 0], ["j", "Jake", 5]].map(([id, name, at]) => ({ ...player(id as string, name as string), joinedAt: minute(at as number) }));
  const scores = [{ unitId: "a", label: "1", value: 3, at: minute(1) }, { unitId: "b", label: "1", value: 4, at: minute(2) }];
  const opensOn = (extra: PlayedGame["scores"] = []) => {
    const asked: EntryPanelProps[] = [];
    const Spy = (props: EntryPanelProps) => (asked.push(props), <p />);
    draw({ game: game({ players, scores: [...scores, ...extra] }), panels: { count_up: Spy } });
    return asked[0].cell;
  };
  it("waits on the next round's first box, with a starting number or at 0", () => {
    expect(opensOn()).toEqual({ unitId: "a", round: 2 });
    expect(opensOn([{ unitId: "j", label: "start", value: 50, at: minute(6) }])).toEqual({ unitId: "a", round: 2 });
  });
});

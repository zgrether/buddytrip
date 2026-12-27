import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PlayedGame } from "@/lib/playedGame";
import { GolfRound } from "./GolfRound";

const labels = Array.from({ length: 9 }, (_, i) => String(i + 1));
const game = (more: Partial<PlayedGame> = {}): PlayedGame => ({
  id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active",
  scoringEnabled: true, correctionsOpen: false, entryMode: "score", config: {}, modifiers: {}, scorecardSchema: { units: { count: 9, labels } },
  players: ["Zach", "Brandon"].map((id) => ({ id, name: id, personId: null, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: null })),
  groups: [], matches: [], scores: [], holes: [], skins: [], ...more,
});
const on = (label: string, ...who: string[]) => who.map((unitId) => ({ unitId, label, value: 4 }));
const draw = (g: PlayedGame, mayScore: (id: string) => boolean = () => true) => renderToStaticMarkup(<GolfRound game={g} mayScore={mayScore} onEnter={() => {}} />);

describe("a round of stroke play", () => {
  it("opens on the hole in play, at the first player with no score", () => {
    const html = draw(game({ scores: [...on("1", "Zach", "Brandon"), ...on("2", "Zach")] }));
    expect(html).toContain("Brandon, Hole 2: empty");
    expect(html).toContain("Zach, Hole 2: 4");
    expect(html).not.toContain("Next hole</button>");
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
});

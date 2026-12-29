import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AskToFinish } from "./AskToFinish";

const shown = vi.hoisted(() => ({ now: {} as object }));
vi.mock("./GameProvider", () => ({ useThisGame: () => shown.now }));
vi.mock("./useFinish", () => ({ useFinish: () => ({ ready: true, run: () => {} }) }));
vi.mock("@/lib/trpc-client", () => ({ trpc: { play: { askToFinish: { useMutation: () => ({}) } } } }));

const on = (unitId: string, label: string) => ({ unitId, label, value: 4, at: "2026-12-04T10:00:00Z" });
const together = [on("Zach", "1"), on("Mom", "1")];
const apart = [on("Zach", "1"), on("Mom", "2")];
const face = (name: string) => ({ name, mark: null, avatarUrl: null });
/** A round of golf on its own, quiet since Dec 4 2026, drawn on Dec 10. */
function draw(scores: object[], { manage = false, asked = false }) {
  vi.useFakeTimers({ now: Date.parse("2026-12-10T12:00:00Z") });
  shown.now = {
    manage, reload: () => {},
    game: {
      id: "g", crewId: null, tripId: null, competitionId: null, gameTypeId: "gtt_stroke_play", sheet: null, name: null, status: "active", scoringEnabled: true, correctionsOpen: false,
      entryMode: "score", config: {}, modifiers: {}, scorecardSchema: { units: { count: 9 } }, groups: [], matches: [], holes: [], skins: [], scores, meId: "Mom",
      players: ["Zach", "Mom"].map((id) => ({ ...face(id), id, personId: null, groupId: null, strokes: null, seat: null })),
      finishing: { organizer: face("Zach"), iOrganize: manage, askedBy: asked ? face("Mom") : null, iAsked: asked && !manage, askedAt: asked ? "2026-12-09T12:00:00Z" : null, lastScoredAt: "2026-12-04T10:00:00Z" },
    },
  };
  const html = renderToStaticMarkup(<AskToFinish />);
  vi.useRealTimers();
  return html;
}

const reason = "no hole everyone has played yet.";
describe("the card about finishing a quiet game", () => {
  it("has the button to ask, or to finish, on a game that can be finished", () => {
    expect(draw(together, {})).toMatch(/No scores since Dec 4.*<button/);
    expect(draw(together, { asked: true })).toContain("finishes by itself on Dec 12.");
    expect(draw(together, { asked: true, manage: true })).toMatch(/finishes by itself on Dec 12\..*<button.*>Finish round</);
  });
  it.each([["before anyone asks", {}], ["to whoever asked", { asked: true }], ["to the organizer", { asked: true, manage: true }]])("gives the reason one can't be, with no day and no button, %s", (_, who) => {
    const html = draw(apart, who);
    expect(html).toContain(reason);
    expect(html).not.toContain("by itself");
    expect(html).not.toContain("<button");
  });
});

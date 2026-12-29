import { describe, expect, it } from "vitest";
import { golfSeats } from "./golf";
import type { PlayedGame } from "./playedGame";
import { playerChanges } from "./playerChanges";

const game = (gameTypeId: string, count: number, scored: boolean) => ({
  id: "g", gameTypeId, sheet: gameTypeId === "gtt_generic_card" ? "blank_sheet" : null, config: {}, meId: "p0", scores: [], holes: [],
  skins: scored ? [{ groupId: "s", hole: 1, result: "tied", winnerId: null }] : [],
  players: Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}`, personId: null, groupId: "s" })),
}) as unknown as PlayedGame & { meId: string | null };
const SKINS = "gtt_skins";
const me = { id: "p0", personId: null };

describe("who can come and go, and what scores lock (P2-24)", () => {
  it("scores lock a skins group, and only where there was something to lock", () => {
    expect(golfSeats(game(SKINS, 3, false))).toEqual({ add: true, remove: true, locked: false });
    expect(golfSeats(game(SKINS, 3, true))).toEqual({ add: true, remove: true, locked: true });
    expect(golfSeats(game(SKINS, 4, true)), "full").toMatchObject({ add: false, remove: true });
    expect(golfSeats(game(SKINS, 2, true)), "the fewest").toMatchObject({ add: true, remove: false });
    expect(golfSeats(game("gtt_match_play", 2, false))).toEqual({ add: false, remove: false, locked: false });
  });
  it("a player opens for a name or a Remove, locked or not, and otherwise has nothing", () => {
    const nothing = { rename: false, remove: false, locked: false };
    expect(playerChanges(game(SKINS, 3, true), me)).toEqual({ ...nothing, locked: true });
    expect(playerChanges(game(SKINS, 2, true), me)).toEqual(nothing);
    expect(playerChanges(game("gtt_match_play", 2, false), me)).toEqual(nothing);
    expect(playerChanges(game("gtt_match_play", 2, false), { id: "p1", personId: "crew" })).toEqual(nothing);
    expect(playerChanges(game("gtt_match_play", 2, false), { id: "p1", personId: null })).toEqual({ ...nothing, rename: true });
    expect(playerChanges(game("gtt_stroke_play", 2, true), me)).toEqual({ ...nothing, remove: true });
  });
});

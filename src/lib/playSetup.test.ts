import { describe, expect, it, vi } from "vitest";
import type { GamePlayer, PlayedGame } from "./playedGame";
import { deleteGame, rematchOf } from "./playSetup";
import { resultLine } from "./vocabulary";

const refused = (code: string) => Object.assign(new Error(code), { data: { code } });

describe("deleting a game", () => {
  it("is done when the first answer was lost and there is nothing left to delete", async () => {
    await deleteGame({ delete: vi.fn().mockRejectedValue(refused("FORBIDDEN")), get: vi.fn().mockRejectedValue(refused("FORBIDDEN")) }, "g");
  });
  it("is refused for a game that's still there, and isn't called done when nobody can say", async () => {
    await expect(deleteGame({ delete: vi.fn().mockRejectedValue(refused("FORBIDDEN")), get: vi.fn().mockResolvedValue({}) }, "g")).rejects.toThrow("FORBIDDEN");
    await expect(deleteGame({ delete: vi.fn().mockRejectedValue(refused("FORBIDDEN")), get: vi.fn().mockRejectedValue(new Error("offline")) }, "g")).rejects.toThrow("FORBIDDEN");
    const get = vi.fn();
    await expect(deleteGame({ delete: vi.fn().mockRejectedValue(new Error("offline")), get }, "g")).rejects.toThrow("offline");
    expect(get).not.toHaveBeenCalled();
  });
});

describe("playing again", () => {
  const seat = (id: string, name: string, personId: string | null = null): GamePlayer => ({ id, name, personId, mark: null, avatarUrl: null, groupId: null, strokes: null, seat: 0 });
  const game = (crewId: string | null, players: GamePlayer[]) => ({ crewId, sheet: null, name: "Rummy", config: {}, specialRules: "No coaching", players }) as unknown as PlayedGame & { specialRules: string };
  const ids = () => {
    let n = 0;
    return () => `new${++n}`;
  };

  it("keeps the crew's people and the typed names in their seats, without anyone who has left the crew", () => {
    const again = rematchOf(game("crew", [seat("a", "Kate", "kate"), seat("b", "Gone", "gone"), seat("c", "Lou")]), "a", ["kate"], ids());
    expect(again).toMatchObject({ crewId: "crew", setup: { name: "Rummy", rulesForToday: "No coaching" } });
    expect(again.setup.players).toEqual([{ id: "new1", personId: "kate", seat: 0 }, { id: "new2", name: "Lou", seat: 1 }]);
  });
  it("still knows which name is the signed-in person's, with no crew", () => {
    expect(rematchOf(game(null, [seat("a", "Lou"), seat("b", "Zoe")]), "b", undefined, ids()).setup.players).toEqual([{ id: "new1", name: "Lou", seat: 0 }, { id: "new2", name: "Zoe", isMe: true, seat: 1 }]);
  });
});

describe("a finished game's line", () => {
  const now = new Date("2026-12-27T15:00:00Z");
  const line = (finishedAt: string, rounds = 6) => resultLine({ rounds, roundWord: "Round", wins: "highest", finishedAt }, now);
  it("says just now for an hour, and then the day, with its year once that's over", () => {
    expect(line("2026-12-27T14:30:00Z")).toBe("6 rounds \u00b7 high score wins \u00b7 just now");
    expect(line("2026-10-26T14:30:00Z", 1)).toBe("1 round \u00b7 high score wins \u00b7 Oct 26");
    expect(line("2025-10-26T14:30:00Z")).toContain("Oct 26, 2025");
  });
});

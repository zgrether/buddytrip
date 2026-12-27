import { describe, expect, it, vi } from "vitest";
import { deleteGame } from "./playSetup";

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

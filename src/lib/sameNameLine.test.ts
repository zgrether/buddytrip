import { describe, expect, it } from "vitest";
import { sameNameLine } from "./sameNameLine";

const now = new Date(2026, 11, 26, 15);
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).toISOString();
const bill = { sameName: true, state: "member" as const, created_at: at(2026, 12, 3), invited_at: at(2026, 12, 17), email: null };

describe("the line that tells two people with one name apart", () => {
  it("is there only when the name is shared", () => {
    expect(sameNameLine({ ...bill, sameName: false }, now)).toBeNull();
  });
  it("says when a member was added, not when they were invited", () => {
    expect(sameNameLine(bill, now)).toBe("added Dec 3");
  });
  it("says when someone was invited, once an invite was sent, and their email to an admin", () => {
    expect(sameNameLine({ ...bill, state: "pending" }, now)).toBe("invited Dec 17");
    expect(sameNameLine({ ...bill, state: "pending", invited_at: null }, now)).toBe("added Dec 3");
    expect(sameNameLine({ ...bill, state: "pending", email: "bill@x.test" }, now)).toBe("invited Dec 17 · bill@x.test");
    expect(sameNameLine({ ...bill, state: "suggested", invited_at: null }, now)).toBe("suggested Dec 3");
  });
  it("gives the year when it isn't this one", () => {
    expect(sameNameLine({ ...bill, created_at: at(2025, 12, 30) }, now)).toBe("added Dec 30, 2025");
  });
});

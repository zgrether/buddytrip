import { describe, expect, it } from "vitest";
import { accountLine } from "./accountLine";

const now = new Date(2026, 11, 26, 15);
const added = new Date(2026, 11, 3, 12).toISOString();
let next = 0;
const member = (name: string, login: string, over: object = {}) => ({
  id: String(next++), name, sameName: false, state: "member" as "member" | "pending", created_at: added, invited_at: null, email: null, account: { display_name: login } as { display_name: string } | null, ...over,
});

describe("the line under someone who has joined", () => {
  it("is their name on their account", () => {
    const mom = member("Mom", " Linda Hayes ");
    expect(accountLine(mom, [mom], now)).toBe("Linda Hayes");
  });
  it("isn't there when it's the same name, whatever the case and the spaces around it", () => {
    for (const login of ["Mom", "mom", "  MOM "]) expect(accountLine(member("Mom", login), [], now)).toBeNull();
  });
  it("is never an email", () => {
    expect(accountLine(member("Mom", "mom@example.com"), [], now)).toBeNull();
  });
  it("is enough for two with one name when it differs", () => {
    const [a, b, plain] = [member("Mike", "Mike Jones", { sameName: true }), member("mike ", "Mike Ruiz", { sameName: true }), member("Mike", "Mike", { sameName: true })];
    expect([a, b, plain].map((p) => accountLine(p, [a, b, plain], now))).toEqual(["Mike Jones", "Mike Ruiz", null]);
  });
  it("says when they were added where it doesn't tell them apart", () => {
    const same = [member("Mike", "Mike Jones", { sameName: true }), member("Mike", "mike jones", { sameName: true })];
    expect(same.map((p) => accountLine(p, same, now))).toEqual(["Mike Jones \u00b7 added Dec 3", "mike jones \u00b7 added Dec 3"]);
    const none = [member("Mike", "Mike", { sameName: true }), member("Mike", "Mike", { sameName: true })];
    expect(none.map((p) => accountLine(p, none, now))).toEqual(["added Dec 3", "added Dec 3"]);
  });
  it("is told from someone invited by their line, and keeps its date until the other one is loaded", () => {
    const joined = member("Mike", "Mike", { sameName: true });
    expect(accountLine(joined, [joined, member("Mike", "", { sameName: true, state: "pending", account: null })], now)).toBeNull();
    expect(accountLine(joined, [joined], now)).toBe("added Dec 3");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

/** What was typed is kept in the tab, for one account and one page, and is gone once it's back (Zach, 31 Dec; #1868). */
const KEPT = "pmdf.kept.v1";
let stored: Map<string, string>;
const at = (pathname: string) => vi.stubGlobal("window", { location: { pathname, search: "", assign: vi.fn() } });
const load = async () => {
  vi.resetModules();
  return import("./signedOut");
};
const EMAIL = "dad@example.com";

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
  });
});

/** Ann typed an email on /crews, in the sheet "new", and went to sign in. */
async function annLeft() {
  at("/crews");
  const { addField, signInAgain } = await load();
  addField("email", { read: () => EMAIL, set: () => {} });
  addField("name", { read: () => undefined, set: () => {} });
  expect(stored.size, "nothing is written before they go").toBe(0);
  signInAgain("ann", "new");
  expect(window.location.assign).toHaveBeenCalledWith("/login?next=%2Fcrews");
  expect(JSON.parse(stored.get(KEPT)!).values, "only what was changed").toEqual({ email: EMAIL });
}
/** Every page is a fresh load. */
async function visit(path: string, account: string | null) {
  at(path);
  const { bringBack, waitingFor } = await load();
  const reopen = vi.fn();
  bringBack(account, reopen);
  return { email: waitingFor("email"), opened: reopen.mock.calls.flat() };
}

describe("what was typed when the session ended", () => {
  it("waits while they sign in, comes back to its page, and is then kept nowhere", async () => {
    await annLeft();
    for (const [path, who] of [["/login", null], ["/login", "ann"], ["/welcome", "ann"]] as const) {
      expect(await visit(path, who)).toEqual({ email: undefined, opened: [] });
      expect(stored.has(KEPT), path).toBe(true);
    }
    expect(await visit("/crews", "ann")).toEqual({ email: EMAIL, opened: ["new"] });
    expect(stored.has(KEPT)).toBe(false);
    expect(await visit("/crews", "ann")).toEqual({ email: undefined, opened: [] });
  });

  it("is gone the moment someone else signs in", async () => {
    await annLeft();
    await visit("/login", "bob");
    expect(stored.has(KEPT)).toBe(false);
    await annLeft();
    expect(await visit("/crews", "bob")).toEqual({ email: undefined, opened: [] });
    expect(stored.has(KEPT)).toBe(false);
  });

  it("is gone on any other page, signed in or not", async () => {
    for (const who of ["ann", null]) {
      await annLeft();
      expect(await visit("/you", who)).toEqual({ email: undefined, opened: [] });
      expect(stored.has(KEPT)).toBe(false);
    }
  });
});

describe("the one card", () => {
  it("goes to the top sheet, and there to what's nearest the button", async () => {
    const { addSlot, hasCard, setSignedOut } = await load();
    const [page, button] = [addSlot("page", 0), addSlot("button", 1)];
    expect(hasCard("button")).toBe(false);
    setSignedOut(true);
    const has = () => ["page", "button", "sheet"].filter(hasCard);
    expect(has()).toEqual(["button"]);
    const sheet = addSlot("sheet", 11);
    expect(has()).toEqual(["sheet"]);
    sheet();
    button();
    expect(has()).toEqual(["page"]);
    page();
  });
});

import { describe, expect, it } from "vitest";
import type { StartDraft } from "@/lib/startDraft";
import { asksCrew } from "./StartCrew";
import type { Table } from "./useTable";

const crew = { id: "c", myPersonId: "me" } as Table["crew"];
const faces = [{ id: "me", name: "Zach" }, { id: "mom", name: "Mom" }];
const draft = (picked: string[], ...names: string[]): StartDraft => ({ gameId: "g", title: "", names: names.map((name) => ({ id: name, name })), picked: [...picked, ...names] });

describe("whether Start asks which crew", () => {
  it("does when nobody else playing is in the one that's picked", () => {
    expect(asksCrew(draft(["me"], "Priya", "Lou"), { crew, faces })).toBe(true);
    expect(asksCrew(draft([], "Priya"), { crew, faces }), "I'm not playing").toBe(true);
  });
  it("doesn't when someone is, when I play alone, or with no crew", () => {
    expect(asksCrew(draft(["me", "mom"], "Priya"), { crew, faces })).toBe(false);
    expect(asksCrew(draft(["me"], "Priya", " MOM"), { crew, faces }), "typed").toBe(false);
    expect(asksCrew(draft(["me"]), { crew, faces })).toBe(false);
    expect(asksCrew({ ...draft(["me"], "Lou"), picked: ["me"] }, { crew, faces }), "typed and then left out").toBe(false);
    expect(asksCrew(draft(["me"], "Priya"), { crew: null, faces: null })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { SHEETS } from "@/lib/sheets/library";
import { CREWS, CREWS_ARCHIVED, crewAt, crewOf, crewPath, crewSettingsPath, GOLF_STEPS, golfStep, NO_CREW, START, START_CREW, startAt, whoStep } from "./paths";

describe("where + Start is", () => {
  it("reads back every step it can write", () => {
    expect(startAt(START)).toEqual({ step: "what", crews: false });
    expect(startAt(START_CREW)).toEqual({ step: "what", crews: true });
    const crewId = "372bc4ec-6d97-4841-b602-ce8e7648a743";
    for (const { id } of SHEETS) {
      expect(startAt(whoStep(id, crewId))).toEqual({ step: "who", sheetId: id, crewId, ask: false });
      expect(startAt(whoStep(id, crewId, true))).toEqual({ step: "who", sheetId: id, crewId, ask: true });
      expect(startAt(whoStep(id, null))).toEqual({ step: "who", sheetId: id, crewId: NO_CREW, ask: false });
    }
  });
  it("reads back golf's steps", () => {
    for (const on of GOLF_STEPS) {
      expect(startAt(golfStep(on, "c1"))).toEqual({ step: "golf", on, crewId: "c1" });
      expect(startAt(golfStep(on, null))).toEqual({ step: "golf", on, crewId: NO_CREW });
    }
    for (const open of ["start.golf", "start.golf.how", "start.golf.putt.c1"]) expect(startAt(open)).toBeNull();
  });
  it("is closed for a page's own sheets, and for half an address", () => {
    for (const open of [null, "rules", "player:1", "start.who", "start.who.blank_sheet"]) expect(startAt(open)).toBeNull();
  });
});

describe("a crew's page", () => {
  it("knows its crew and its tab, and Archived crews is no crew's", () => {
    expect(crewAt(crewPath("c1"))).toEqual({ crewId: "c1", tab: "current" });
    expect(crewAt(crewPath("c1", "stats"))).toEqual({ crewId: "c1", tab: "stats" });
    expect(crewAt(crewSettingsPath("c1"))).toBeNull();
    expect(crewOf(crewSettingsPath("c1")), "+ behind the gear starts in that crew too").toBe("c1");
    for (const path of [CREWS, CREWS_ARCHIVED, "/", "/crews/"]) expect([crewOf(path), crewAt(path)]).toEqual([null, null]);
    expect(crewAt("/crews/c1/stats/more")).toBeNull();
  });
});

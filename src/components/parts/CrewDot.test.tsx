import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CREW_MARKS, type CrewMark } from "@/lib/storedNames";
import { CrewDot } from "./CrewDot";
import { MARK_GROUPS } from "./CrewMarks";
import { CREW_MARK_PATHS } from "./crewMarks";

it("draws the crew marks as they are in the design folder", () => {
  const dir = join(process.cwd(), "docs/design/marks/crew");
  const drawn = Object.fromEntries(readdirSync(dir).map((f) => {
    const paths = [...readFileSync(join(dir, f), "utf8").matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
    return [f.replace(".svg", ""), paths.filter((d) => d !== "M0 0h24v24H0z")];
  }));
  expect(CREW_MARK_PATHS).toEqual(drawn);
});
it("falls back to the brand mark for one no longer in the set", () => {
  const dot = (mark: string) => renderToStaticMarkup(<CrewDot color="green" mark={mark as CrewMark} />);
  expect(dot("retired")).toBe(dot("pmdf"));
  expect(dot("spade")).not.toBe(dot("pmdf"));
});
it("offers every mark once, in the groups the design has", () => {
  expect(Object.values(MARK_GROUPS).flat()).toEqual(CREW_MARKS.filter((m) => m !== "pmdf"));
  const ds = readFileSync(join(process.cwd(), "docs/design/canvas/ds.py"), "utf8");
  for (const marks of Object.values(MARK_GROUPS)) expect(ds).toContain(`[${marks.map((m) => `'${m}'`).join(", ")}]`);
});

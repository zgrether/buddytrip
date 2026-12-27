import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { CrewMark } from "@/lib/storedNames";
import { CrewDot } from "./CrewDot";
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

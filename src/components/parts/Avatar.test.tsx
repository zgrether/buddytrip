import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { PersonMark } from "@/lib/storedNames";
import { Avatar } from "./Avatar";
import { PERSON_MARK_PATHS } from "./personMarks";

it("draws the person marks as they are in the design folder", () => {
  const dir = join(process.cwd(), "docs/design/marks/person");
  const drawn = Object.fromEntries(readdirSync(dir).map((f) => {
    const paths = [...readFileSync(join(dir, f), "utf8").matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
    return [f.replace(".svg", ""), paths.filter((d) => d !== "M0 0h24v24H0z")];
  }));
  expect(PERSON_MARK_PATHS).toEqual(drawn);
});
it("falls back to the initial for one no longer in the set", () => {
  expect(renderToStaticMarkup(<Avatar name="zoë" mark={"retired" as PersonMark} />)).toBe(renderToStaticMarkup(<Avatar name="Zoë" />));
});

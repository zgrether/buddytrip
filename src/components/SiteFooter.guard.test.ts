import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** v1's footer was in the root layout, with a list of the paths it wasn't for, and showed under each new tab until its path was added. */
const SRC = join(__dirname, "..");

it("is drawn only by the pages still in v1's look, so no new screen gets it", () => {
  const drawnBy = readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .map((f) => f.replace(/\\/g, "/"))
    .filter((f) => /\.tsx$/.test(f) && f !== "components/SiteFooter.tsx" && /\bSiteFooter\b/.test(readFileSync(join(SRC, f), "utf8")));
  expect(drawnBy.sort()).toEqual(["app/invite/layout.tsx", "app/privacy/page.tsx", "app/terms/page.tsx"]);
});

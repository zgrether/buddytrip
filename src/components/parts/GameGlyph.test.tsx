import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { gameArt } from "@/lib/gameArt";
import { GameTile } from "./GameGlyph";
import { GLYPH_PATHS } from "./glyphPaths";

describe("the game glyphs", () => {
  it("are the ten drawn ones", () => {
    const dir = join(process.cwd(), "docs/design/glyphs");
    const drawn = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".svg")).map((f) => [f.replace(".svg", ""), readFileSync(join(dir, f), "utf8").match(/ d="([^"]+)"/)![1]]));
    expect(GLYPH_PATHS).toEqual(drawn);
  });
  it("follow the design doc's map, and a type the app doesn't know gets the dice", () => {
    const doc = readFileSync(join(process.cwd(), "docs/design/BRAND_TOKENS.md"), "utf8");
    const rows = [...doc.matchAll(/^\| `(gtt_\w+)` \| `([\w-]+)\.svg` \| (\w+) \|$/gm)].map(([, id, glyph, tint]) => [id, { glyph, tint }] as const);
    expect(rows).toHaveLength(10);
    for (const [id, art] of rows) expect(gameArt(id), id).toEqual(art);
    expect(gameArt("gtt_from_elsewhere")).toEqual({ glyph: "any-game", tint: "blue" });
    expect(gameArt(null)).toEqual({ glyph: "any-game", tint: "blue" });
  });
  it("sit on their tint once scoring is on, and on grey before", () => {
    const tile = (on: boolean) => renderToStaticMarkup(<GameTile art={gameArt("gtt_generic_card")} on={on} />);
    expect(tile(true)).toContain("bg-team-red-tint");
    expect(tile(false)).toContain("bg-raised");
    expect(tile(false)).not.toContain("-tint");
  });
});

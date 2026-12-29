import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SHEETS } from "./library";

/** Code reads a game's properties, never which game it is (GAME_PROPERTIES.md, "How a definition is used"). */
const LIBRARY = "src/lib/sheets/library.ts";
const files = (readdirSync("src", { recursive: true }) as string[])
  .map((f) => join("src", f))
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== LIBRARY && !f.includes("__tests__"));

const NAMES = SHEETS.flatMap((s) => [s.id, s.name]);
const quoted = new RegExp(`["'\`>](${NAMES.join("|")})["'\`<]`);
const compared = /\b(sheet|sheetId|sheet\??\.id)\s*[=!]==?\s*["'`]/;
const naming = (code: string) => code.split("\n").filter((line) => quoted.test(line) || compared.test(line));

describe("a game's name", () => {
  it("is in the library and nowhere else in the app", () => {
    expect(files.length).toBeGreaterThan(300);
    expect(files.flatMap((f) => naming(readFileSync(f, "utf8")).map((line) => `${f}: ${line.trim()}`))).toEqual([]);
  });
  it("is found when code asks for one", () => {
    for (const bad of ['if (game.sheet === "scrabble") {', 'const s = "blank_sheet";', "<h2>Score sheet</h2>", 'sheet.id !== "hearts"']) expect(naming(bad), bad).toHaveLength(1);
    expect(naming("if (game.sheet === null) {")).toEqual([]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * One look, from the design docs. The colors and the type roles in globals.css are the ones BRAND_TOKENS.md and
 * TYPOGRAPHY.md rule, there is no second theme, and nothing built from the drawings types a color or a size of its
 * own. The docs are checked against the drawings by docs/design/canvas/check_tokens.py.
 */
const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const css = read("src/app/globals.css");

const tokensIn = (block: string) => Object.fromEntries([...block.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

describe("the look is the docs'", () => {
  it("every color and shadow", () => {
    const doc = tokensIn(between(read("docs/design/BRAND_TOKENS.md"), "@theme {", "\n}"));
    expect(Object.keys(doc).length).toBeGreaterThan(80);
    expect(tokensIn(between(css, "@theme static {", "\n}"))).toEqual(doc);
  });

  it("every type role", () => {
    const kebab = (role: string) => role.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    const cells = (line: string) => line.split("|").slice(1, -1).map((c) => c.trim().replace(/[*`]/g, ""));
    const table = (heading: string) => between(read("docs/design/TYPOGRAPHY.md"), heading, "\n#").split("\n").filter((l) => /^\| `/.test(l)).map(cells);
    const doc = Object.fromEntries([
      ...table("### 2a.").map(([role, size, line, track, letters]) => [kebab(role), [`${size}px`, line, "800", "62%", track, letters === "caps" ? "uppercase" : "none"]]),
      ...table("### 2b.").map(([role, size, weight, line]) => [kebab(role), [`${size}px`, line, weight, "100%", "0", "none"]]),
    ]);
    const app = Object.fromEntries([...css.matchAll(/@utility type-([\w-]+) \{([^}]*)\}/g)].map(([, role, body]) => {
      const of = (prop: string) => body.match(new RegExp(`${prop}: ([^;]+);`))?.[1];
      return [role, ["font-size", "line-height", "font-weight", "font-stretch", "letter-spacing", "text-transform"].map(of)];
    }));
    expect(Object.keys(doc).length).toBe(20);
    expect(app).toEqual(doc);
  });

  it("there is no second theme", () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/\.dark\b|prefers-color-scheme/);
    expect(read("package.json")).not.toContain("next-themes");
  });
});

/** Where the drawn parts and the screens made of them live. */
const DRAWN = ["src/components/parts", "src/components/play", "src/components/signed-out", "src/app/(play)"];
/** What a drawn file may not say, and why. */
const BANNED: [string, RegExp][] = [
  ["a color typed by hand", /#[0-9a-f]{3,8}\b(?=["'`\s;,)\]])|\b(?:rgba?|hsla?)\(/i],
  ["one of v1's colors", /--color-bt-|\b(?:bg|text|border)-bt-/],
  ["Tailwind's own palette", /\b(?:bg|text|border|ring|fill|stroke)-(?:white|black|(?:slate|gray|zinc|red|orange|amber|yellow|lime|green|teal|cyan|blue|purple|pink)-\d+)\b/],
  ["a size, weight or face outside the roles", /\btext-(?:xs|sm|base|lg|\d?xl|\[)|\bfont-(?:\w*bold|medium|normal|light|mono|sans)\b|fontSize|fontWeight|fontFamily|letterSpacing|\btracking-|\bleading-/],
];
/** Art, which is sized by its object and not by a role (TYPOGRAPHY.md section 3). A line says so with this comment. */
const ART = "art:";
export const offences = (source: string) =>
  source.split("\n").flatMap((line, i, all) =>
    line.includes(ART) || all[i - 1]?.includes(ART) || /^\s*(?:\/\/|\/?\*)/.test(line) ? [] : BANNED.filter(([, re]) => re.test(line)).map(([what]) => `${i + 1}: ${what}: ${line.trim()}`));

describe("a drawn file uses the tokens and the roles", () => {
  const files = DRAWN.flatMap((dir) => {
    try {
      return readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !f.name.includes(".test.")).map((f) => relative(ROOT, join(f.parentPath, f.name)));
    } catch {
      return []; // not built yet
    }
  });
  it("in every one", () => {
    expect(files.flatMap((f) => offences(read(f)).map((o) => `${f}:${o}`))).toEqual([]);
  });
  it("and the check can fail", () => {
    for (const bad of ['style={{ color: "#fff" }}', "rgba(0,0,0,.5)", "var(--color-bt-text)", 'className="text-white"', 'className="text-sm"', 'className="font-bold"', "style={{ fontSize: 13 }}"]) expect(offences(bad), bad).toHaveLength(1);
    expect(offences('className="type-row-title bg-ink text-quiet" href="#top"')).toEqual([]);
  });
});

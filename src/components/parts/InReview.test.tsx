import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { FinishedRow, RecentRow } from "./GameRow";
import { ResultColumns } from "./ResultColumns";

/** What each list shows of a finished game, closed and open for corrections. */

const art = { glyph: "any-game", tint: "any" } as never;
const words = (row: ReactNode) => renderToStaticMarkup(row).replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").split("|").filter(Boolean);

describe("a finished game open for corrections", () => {
  it.each([
    ["Home's Recent", (inReview: boolean) => <RecentRow href="/g" art={art} name="Hearts" crew="The Porters" day="Dec 29" inReview={inReview} />],
    ["Your games", (inReview: boolean) => <FinishedRow href="/g" art={art} name="Hearts" line="The Porters" day="Dec 29" inReview={inReview} />],
  ])("has the badge in place of the day in %s", (_, row) => {
    expect(words(row(false))).toEqual(["Hearts", "The Porters", "Dec 29"]);
    expect(words(row(true))).toEqual(["Hearts", "The Porters", "In review"]);
  });
  it("has the day under a name that has nothing else there, in Recent and in a crew's rows", () => {
    const row = (inReview: boolean, crew?: string) => words(<RecentRow href="/g" art={art} name="Scrabble" crew={crew} day="Dec 27" inReview={inReview} />);
    expect(row(true)).toEqual(["Scrabble", "Dec 27", "In review"]);
    expect(row(true, "")).toEqual(["Scrabble", "Dec 27", "In review"]);
    expect(row(false)).toEqual(["Scrabble", "Dec 27"]);
    expect(row(true, "18 holes \u00b7 Zach, Dad")).toEqual(["Scrabble", "18 holes \u00b7 Zach, Dad", "In review"]);
  });
  it("has the badge in place of every score in a crew's columns, and keeps the day", () => {
    const columns = (inReview: boolean) => (
      <ResultColumns people={[{ id: "a", name: "Ann" }, { id: "b", name: "Bob" }]} rows={[{ id: "g", href: "/g", name: "Hearts", line: "Dec 29", cells: [{ text: "61", won: false }, { text: "23", won: true }], inReview, says: "" }]} />
    );
    expect(words(columns(false))).toEqual(["Ann", "Bob", "Hearts", "Dec 29", "61", "23"]);
    expect(renderToStaticMarkup(columns(false))).toContain("bg-won");
    expect(words(columns(true))).toEqual(["Ann", "Bob", "Hearts", "Dec 29", "In review"]);
    expect(renderToStaticMarkup(columns(true))).not.toContain("bg-won");
  });
});

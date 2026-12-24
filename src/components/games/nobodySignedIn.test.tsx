import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NO_GLORIOUS } from "@/lib/gloriousHoles";
import { memberCanScoreMatch } from "@/lib/scoreUnit";
import { MatchCard } from "./MatchCard";
import { MatchEntryView, type MatchGroupData } from "./MatchEntryView";
import { MatchOutcomeEntryView } from "./MatchOutcomeEntryView";
import { SkinsEntryView } from "./skins/SkinsEntryView";

/**
 * "Which player is me" is null when nobody is signed in, and when the person signed in isn't in the game (P1-24).
 * Then no player is marked as mine. Each screen is drawn both ways, so a mark that never appears can't pass.
 */

const ann = { id: "ann", name: "Ann", color: "#22c55e" };
const bob = { id: "bob", name: "Bob", color: "#f97316" };
const units = Array.from({ length: 18 }, (_, i) => ({ label: String(i + 1), par: 4 }));
const match: MatchGroupData = { matchId: "m", label: "Match 1", a: ann, b: bob, strokesA: 0, strokesB: 0 };
const nothing = () => {};

const SCREENS: [string, (meId: string | null) => string, RegExp][] = [
  ["a match's card", (me) => renderToStaticMarkup(<MatchCard a={ann} b={bob} results={[]} youId={me} holeCount={18} />), /data-mine/],
  [
    "entering a match's scores",
    (me) => renderToStaticMarkup(<MatchEntryView gameName="G" units={units} matches={[match]} values={{}} onChange={nothing} currentHole={1} meId={me} />),
    /\(you\)|data-mine/,
  ],
  [
    "entering who won a hole",
    (me) =>
      renderToStaticMarkup(
        <MatchOutcomeEntryView gameName="G" units={units} match={match} values={{}} onChange={nothing} onClear={nothing} currentHole={1} glorious={NO_GLORIOUS} meId={me} />,
      ),
    /data-mine/,
  ],
  [
    "entering skins",
    (me) =>
      renderToStaticMarkup(
        <SkinsEntryView gameName="G" units={units} grouping={{ id: "g", name: "Group 1", players: [ann, bob] }} rows={[]} onChange={nothing} currentHole={1} glorious={NO_GLORIOUS} meId={me} />,
      ),
    />You</,
  ],
];

describe("nobody signed in", () => {
  it.each(SCREENS)("%s marks nobody", (_, draw, mark) => {
    expect(draw("ann")).toMatch(mark);
    expect(draw(null)).not.toMatch(mark);
    expect(draw(null)).toContain("Ann");
  });

  it("and may score nothing", () => {
    const mine = (meId: string | null) =>
      memberCanScoreMatch({ meId, sideAId: "ann", sideBId: "bob", matches: [{ side_a: { type: "user", id: "ann" }, side_b: { type: "user", id: "bob" } }], membersOfSide: new Map(), myPlayGroupId: null, meIsParticipant: !!meId });
    expect([mine("ann"), mine(null)]).toEqual([true, false]);
  });

  it("no game screen stands an empty id in for them", () => {
    const files = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes(".test."));
    const EMPTY = /\bme(\?\.id|Id)\s*(\?\?|\|\|)\s*(""|'')/;
    expect(EMPTY.test('userId: me?.id ?? ""')).toBe(true);
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((f) => EMPTY.test(readFileSync(join(__dirname, f), "utf8")))).toEqual([]);
  });
});

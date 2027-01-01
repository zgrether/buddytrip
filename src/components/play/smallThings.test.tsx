import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GamePicker } from "@/components/parts/GamePicker";
import { GameRow } from "@/components/parts/GameRow";
import { PlayerRows } from "@/components/parts/PlayerRows";
import { PLAYERS_WORD } from "@/lib/vocabulary";
import { SheetIcons } from "./GameScreen";

const icons = (more: Partial<Parameters<typeof SheetIcons>[0]>) => renderToStaticMarkup(<SheetIcons gameId="g" manage={false} rules={false} crew={null} {...more} />);
const picker = (crew: { id: string; name: string }[] | null) => renderToStaticMarkup(<GamePicker crew={crew} names={[]} picked={[]} onToggle={() => {}} onAddName={() => {}} />);

describe("Special rules in a game's bar (#1835)", () => {
  it("is there once the game has some, for whoever runs it too (P2-22)", () => {
    expect(icons({ manage: true })).not.toContain("Special rules");
    expect(icons({ manage: true, rules: true })).toContain("Special rules");
    expect(icons({ rules: true })).toContain("Special rules");
    expect(icons({})).not.toContain("Special rules");
  });
});

describe("Crew members (#1836)", () => {
  it("is left out when there's nobody to pick", () => {
    expect(picker([{ id: "a", name: "Ann" }])).toContain(PLAYERS_WORD.crewMembers);
    expect(picker([])).not.toContain(PLAYERS_WORD.crewMembers);
    expect(picker([])).toContain(PLAYERS_WORD.addNames);
  });
});

describe("a game's card on Home (#1838)", () => {
  it("names its crew", () => {
    expect(renderToStaticMarkup(<GameRow href="/g" art={{ glyph: "any-game", tint: "any" } as never} name="Scrabble" crewName="The Porters" />)).toContain("The Porters");
  });
});

describe("a player in a game's Settings (P3-17)", () => {
  it("has the arrow only when the row opens", () => {
    const html = renderToStaticMarkup(<PlayerRows players={[{ id: "a", name: "Ann" }, { id: "b", name: "Bob" }]} onOrder={() => {}} onOpen={(id) => (id === "a" ? () => {} : undefined)} />);
    const [ann, bob] = html.split("<li").slice(1);
    expect(ann).toContain("lucide-chevron-right");
    expect(bob).toContain("Bob");
    expect(bob).not.toContain("lucide-chevron-right");
  });
});

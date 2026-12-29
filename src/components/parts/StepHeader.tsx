import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import type { GameArt } from "@/lib/gameArt";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { GAME_CREW_WORD } from "@/lib/vocabulary";
import { CrewDot, CrewStrip, NoCrewDot } from "./CrewDot";
import { GameTile } from "./GameGlyph";

/** `ds.who_header` and `ds.golf_step_header`: the band of a step after choosing a game. The step, quietly, then the game's tile and name. */
export function StepHeader({ step, crew, art, name, sub, sees = false, onBack }: {
  step: string;
  crew: { name: string; color: CrewColor; mark: CrewMark } | null;
  art: GameArt;
  /** The game's name, or `NameInPlace` where it can be changed. */
  name: ReactNode;
  sub?: ReactNode;
  /** Who's playing says who can see the game, and shows that it has no crew. */
  sees?: boolean;
  /** Undefined once there is no going back. */
  onBack?: () => void;
}) {
  return (
    <>
      {crew && <CrewStrip color={crew.color} />}
      <div className="flex flex-col gap-2.5 px-2 pt-1.5 pb-[18px]">
        <div className="flex h-11 items-center gap-1.5">
          <button type="button" onClick={onBack} disabled={!onBack} aria-label="Back" className="flex h-11 w-10 cursor-pointer items-center justify-center">
            <ChevronLeft aria-hidden="true" size={22} strokeWidth={2.4} />
          </button>
          <h1 className="flex-1 type-row-title text-band-quiet">{step}</h1>
          {crew && <span role="img" aria-label={crew.name} className="flex pr-2"><CrewDot color={crew.color} mark={crew.mark} /></span>}
          {sees && !crew && <span className="flex pr-2"><NoCrewDot plus /></span>}
        </div>
        <div className="flex items-center gap-3 px-2">
          <GameTile art={art} size={56} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {name}
            {sub && <span className="truncate type-sub text-band-quiet">{sub}</span>}
          </div>
        </div>
        {sees && <p className="px-2 type-sub break-words text-band-quiet">{GAME_CREW_WORD.sees(crew?.name ?? null)}</p>}
      </div>
    </>
  );
}

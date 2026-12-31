import { ChevronRight } from "lucide-react";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { NEW_CREW_WORD } from "@/lib/vocabulary";
import { CrewColors, CrewDot } from "./CrewDot";
import { markWords } from "./CrewMarks";
import { SectionLabel } from "./SectionLabel";

/** A crew's color, and the row that opens its icons: in New crew, and behind a crew's gear. */
export function CrewLookFields({ color, mark, onColor, onIcon }: { color: CrewColor; mark: CrewMark; onColor: (color: CrewColor) => void; onIcon: () => void }) {
  return (
    <>
      <section className="flex flex-col gap-1">
        <SectionLabel>{NEW_CREW_WORD.color}</SectionLabel>
        <CrewColors label={NEW_CREW_WORD.color} value={color} onPick={onColor} />
      </section>
      <section className="flex flex-col gap-2">
        <SectionLabel>{NEW_CREW_WORD.icon}</SectionLabel>
        <button type="button" aria-haspopup="dialog" onClick={onIcon} className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-[14px] bg-card px-3 py-2 text-left">
          <CrewDot color={color} mark={mark} size={40} />
          <span className="flex-1 type-row-title">{markWords(mark)}</span>
          <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
        </button>
      </section>
    </>
  );
}

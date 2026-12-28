import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { NEW_CREW_WORD } from "@/lib/vocabulary";
import { CrewDot } from "./CrewDot";
import { SectionLabel } from "./SectionLabel";

/** As `ds.CREW_MARKS` groups them. */
export const MARK_GROUPS = {
  play: ["cards", "spade", "heart", "diamond", "dice-5", "golf", "flag-2", "ball-bowling", "chess-knight", "puzzle", "bike", "barbell"],
  winning: ["trophy", "crown", "star", "bolt", "flame", "sparkles"],
  together: ["home", "beer", "glass-full", "mug", "pizza", "bowl", "campfire", "confetti", "microphone", "caravan", "car", "paw"],
  outdoors: ["mountain", "sun", "moon", "leaf", "flower", "clover", "cactus", "butterfly", "umbrella", "christmas-tree", "compass", "map-pin"],
} as const satisfies Record<string, readonly CrewMark[]>;

/** "Christmas tree"; the brand's own is Default. */
export function markWords(mark: CrewMark): string {
  if (mark === "pmdf") return NEW_CREW_WORD.defaultIcon;
  const words = mark.replace(/-\d+$/, "").replaceAll("-", " ");
  return words[0].toUpperCase() + words.slice(1);
}

/** `ds.mark_picker`: a crew's icon, in its color. */
export function CrewMarks({ color, value, onPick }: { color: CrewColor; value: CrewMark; onPick: (mark: CrewMark) => void }) {
  const row = (marks: readonly CrewMark[]) => (
    <div className="grid grid-cols-6 justify-items-center gap-y-2">
      {marks.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={m === value} aria-label={markWords(m)} onClick={() => onPick(m)} className="flex size-12 cursor-pointer items-center justify-center">
          <span className="flex rounded-full" style={m === value ? { boxShadow: `0 0 0 2px var(--color-float), 0 0 0 4px var(--color-crew-${color})` } : undefined}><CrewDot color={color} mark={m} size={40} /></span>
        </button>
      ))}
    </div>
  );
  return (
    <div role="radiogroup" aria-label={NEW_CREW_WORD.icon} className="flex flex-col gap-3">
      {row(["pmdf"])}
      {Object.entries(MARK_GROUPS).map(([group, marks]) => (
        <section key={group} className="flex flex-col gap-1.5">
          <SectionLabel>{NEW_CREW_WORD.iconGroups[group as keyof typeof MARK_GROUPS]}</SectionLabel>
          {row(marks)}
        </section>
      ))}
    </div>
  );
}

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { ENTER_IS_NEXT } from "@/lib/enterKey";
import type { TeamColorName } from "@/lib/storedNames";
import { Avatar } from "./Avatar";
import type { PickableFace } from "./PersonFace";
import { ScoreMark } from "./ScoreMark";

/** A side's faces and names, one under the other. */
function Faces({ faces }: { faces: readonly PickableFace[] }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      {faces.map((f) => (
        <span key={f.id} className="flex h-[26px] min-w-0 items-center gap-3">
          <Avatar {...f} size={26} />
          <span className="truncate type-row-title">{f.name}</span>
        </span>
      ))}
    </span>
  );
}

/** `ds.outcome_row`: who won a hole. A side or a player, or, with no `faces`, nobody. Tapped again, it's cleared. */
export function OutcomeRow({ faces, nobody, right, team, chosen, dim, unsaved, tall, onPick }: {
  faces?: readonly PickableFace[];
  /** "Halved" or "Tied". */
  nobody?: string;
  /** "2 skins". */
  right?: ReactNode;
  /** In a competition, the side's color. */
  team?: TeamColorName;
  chosen: boolean;
  /** Another one is chosen. */
  dim: boolean;
  unsaved?: boolean;
  /** A match's, which has room for a pair. */
  tall?: boolean;
  /** Undefined where this person can't enter it. */
  onPick?: () => void;
}) {
  const ring = team ? `var(--color-team-${team})` : "var(--color-pen-text)";
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={[faces?.map((f) => f.name).join(" & ") ?? nobody, unsaved && "not saved"].filter(Boolean).join(", ")}
      disabled={!onPick}
      onClick={onPick}
      className={`flex w-full cursor-pointer touch-manipulation items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-2 text-left disabled:cursor-default ${tall ? "min-h-16" : "min-h-[54px]"} ${chosen ? `border-transparent ${team ? "" : "bg-chosen"}` : "border-line bg-card"} ${dim ? "opacity-55" : ""} ${unsaved ? "text-waiting-text" : ""}`}
      style={chosen ? { boxShadow: `inset 0 0 0 2px ${ring}`, ...(team && { background: `var(--color-team-${team}-tint)` }) } : undefined}
    >
      {faces ? <Faces faces={faces} /> : (
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span aria-hidden="true" className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-raised type-score">=</span>
          <span className="type-row-title">{nobody}</span>
        </span>
      )}
      {right && <span className="shrink-0 type-sub text-quiet">{right}</span>}
      <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full ${chosen ? "text-card" : "border-2 border-line"}`} style={chosen ? { background: ring } : undefined}>
        {chosen && <Check size={16} strokeWidth={3} />}
      </span>
    </button>
  );
}

/** `ds.side_score_row`: a side of a match on one hole, with the one score it counts. */
export function SideScoreRow({ faces, about, score, par, on, unsaved, label, onPick }: {
  faces: readonly PickableFace[];
  /** "gets a stroke". */
  about?: string;
  score: number | null;
  par?: number | null;
  /** The keypad is on it. */
  on: boolean;
  unsaved?: boolean;
  label: string;
  onPick?: () => void;
}) {
  const box = `flex h-[46px] w-[52px] shrink-0 items-center justify-center rounded-[10px] ${on ? "bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : "bg-card shadow-[inset_0_0_0_1.5px_var(--color-line)]"} ${unsaved ? "text-waiting-text" : ""}`;
  const mark = score !== null && <ScoreMark score={score} par={par} large />;
  return (
    <li className="flex min-h-[60px] items-center gap-2.5 border-b border-page px-3 py-2 last:border-b-0">
      <Faces faces={faces} />
      {about && <span className="shrink-0 type-meta text-quiet">{about}</span>}
      {onPick ? <button type="button" {...ENTER_IS_NEXT} aria-label={label} aria-pressed={on} onClick={onPick} className={`cursor-pointer touch-manipulation ${box}`}>{mark}</button> : <span role="img" aria-label={label} className={box}>{mark}</span>}
    </li>
  );
}

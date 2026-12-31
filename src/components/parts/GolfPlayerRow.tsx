import { ENTER_IS_NEXT } from "@/lib/enterKey";
import { Avatar, type Face } from "./Avatar";
import { ScoreMark } from "./ScoreMark";

/** `ds.golf_player_row`: a player on one hole. Their round so far, and the box that takes this hole's score. */
export function GolfPlayerRow({ face, plain, about, total, score, par, on, unsaved, label, onPick }: {
  face: Face;
  /** A name with no login. */
  plain?: boolean;
  /** "thru 7". */
  about?: string;
  /** To par, points, or strokes with no course. Null until they have a score. */
  total: string | null;
  score: number | null;
  par?: number | null;
  /** The keypad is on them. */
  on: boolean;
  /** This score hasn't reached the server, and the phone has stopped trying by itself. */
  unsaved?: boolean;
  /** The box, to a screen reader. */
  label: string;
  /** Undefined where this person can't enter it. */
  onPick?: () => void;
}) {
  const box = `flex h-[46px] w-[52px] shrink-0 items-center justify-center rounded-[10px] ${on ? "bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : "bg-card shadow-[inset_0_0_0_1.5px_var(--color-line)]"} ${unsaved ? "text-waiting-text" : ""}`;
  const mark = score !== null && <ScoreMark score={score} par={par} large />;
  return (
    <li className="flex min-h-[60px] items-center gap-2.5 border-b border-page px-3 last:border-b-0">
      <Avatar {...face} plain={plain} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate type-row-title">{face.name}</span>
        {about && <span className="type-meta text-quiet">{about}</span>}
      </span>
      <span data-testid="golf-total" className="min-w-10 text-right type-score">{total}</span>
      {onPick ? <button type="button" {...ENTER_IS_NEXT} aria-label={label} aria-pressed={on} onClick={onPick} className={`cursor-pointer touch-manipulation ${box}`}>{mark}</button> : <span role="img" aria-label={label} className={box}>{mark}</span>}
    </li>
  );
}

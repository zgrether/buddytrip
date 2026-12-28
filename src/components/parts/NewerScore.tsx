import { NEWER_WORD } from "@/lib/vocabulary";

const CHOICE = "flex h-11 min-w-0 flex-1 cursor-pointer touch-manipulation items-center justify-center rounded-full border-[1.5px] border-line bg-card px-3 whitespace-nowrap type-chip text-ink";

/** `ds.newer_score`: under the scores, for someone whose score a newer one replaced. Both answers weigh the same. */
export function NewerScore({ by, whose, unit, was, now, place, of, onUse, onKeep }: {
  /** Who entered the newer one, if it's known. */
  by: string | null;
  /** Null: a hole's winner, which is nobody's score. */
  whose: string | null; unit: string; was: string;
  /** Null: cleared. */
  now: string | null; place: number; of: number; onUse: () => void; onKeep: () => void;
}) {
  return (
    <div role="status" className="flex shrink-0 flex-col gap-2.5 rounded-[14px] border-[1.5px] border-line bg-card px-3.5 py-3">
      <div className="flex items-start gap-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="type-body-strong break-words">{whose === null ? NEWER_WORD.hole(by, unit, now) : NEWER_WORD.title(by, whose, now)}</p>
          <p className="type-sub text-quiet">{NEWER_WORD.was(unit, was)}</p>
        </div>
        {of > 1 && <span className="type-meta whitespace-nowrap text-quiet">{NEWER_WORD.place(place, of)}</span>}
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onUse} className={CHOICE}>{NEWER_WORD.use(was)}</button>
        <button type="button" onClick={onKeep} className={CHOICE}>{NEWER_WORD.keep(now)}</button>
      </div>
    </div>
  );
}

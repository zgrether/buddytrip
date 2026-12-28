import { ChevronLeft, ChevronRight, Table2 } from "lucide-react";
import type { ReactNode } from "react";
import { GOLF_WORD } from "@/lib/vocabulary";

function Arrow({ label, onClick, children }: { label: string; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={!onClick} onClick={onClick} className="flex size-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full border-[1.5px] border-line bg-card disabled:cursor-default disabled:text-faint">
      {children}
    </button>
  );
}

/** `ds.hole_strip`: which hole, with its par, yards and index under it. The middle opens the scorecard; the arrows change the hole. */
export function HoleStrip({ hole, about, onBack, onNext, onCard }: {
  hole: string;
  /** Undefined: no course, so nothing to say. */
  about?: string;
  /** Undefined on the first hole. */
  onBack?: () => void;
  /** Undefined on the last. */
  onNext?: () => void;
  onCard?: () => void;
}) {
  return (
    <div className="flex min-h-14 shrink-0 items-center justify-between px-4 pt-2.5 pb-1.5">
      <Arrow label={GOLF_WORD.lastHole} onClick={onBack}><ChevronLeft aria-hidden="true" size={18} strokeWidth={2.4} /></Arrow>
      <button type="button" onClick={onCard} disabled={!onCard} className="flex min-h-10 flex-1 cursor-pointer touch-manipulation flex-col items-center justify-center gap-0.5 disabled:cursor-default">
        <span className="flex items-center gap-1.5">
          <Table2 role="img" aria-label={GOLF_WORD.scorecard} size={16} />
          <span aria-live="polite" className="type-day">{hole}</span>
        </span>
        {about && <span className="type-meta text-quiet">{about}</span>}
      </button>
      <Arrow label={GOLF_WORD.nextHole} onClick={onNext}><ChevronRight aria-hidden="true" size={18} strokeWidth={2.4} /></Arrow>
    </div>
  );
}

/** `ds.hole_segments`: the round so far, a segment for each hole. */
export function HoleSegments({ done, at }: { done: readonly boolean[]; at: number }) {
  return (
    <div aria-hidden="true" className="flex shrink-0 gap-[3px] px-4">
      {done.map((all, i) => <span key={i} className={`h-1 flex-1 rounded-sm ${i === at ? "bg-pen-text" : all ? "bg-halved" : "bg-line"}`} />)}
    </div>
  );
}

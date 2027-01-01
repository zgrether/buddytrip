import { Check } from "lucide-react";
import type { ReactNode } from "react";

/** `ds.choice_row`: one of several in a sheet, or with `many` any number of them. A step's is a little taller, and so is one with no `lead`. */
export function ChoiceRow({ title, sub, on, lead, tall = !lead, many = false, onPick }: { title: string; sub?: string; on: boolean; lead?: ReactNode; tall?: boolean; many?: boolean; onPick: () => void }) {
  return (
    <button type="button" role={many ? "checkbox" : "radio"} aria-checked={on} onClick={onPick} className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] py-1.5 text-left ${tall ? "min-h-[60px] px-3.5" : "min-h-[54px] pr-3 pl-2.5"} ${on ? "border-pen-text bg-chosen" : "border-line bg-card"}`}>
      {lead}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="type-row-title">{title}</span>
        {sub && <span className="type-sub wrap-anywhere text-quiet">{sub}</span>}
      </span>
      {on && <Check aria-hidden="true" size={18} strokeWidth={3} className="shrink-0 text-pen-text" />}
    </button>
  );
}

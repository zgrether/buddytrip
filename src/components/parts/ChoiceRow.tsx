import { Check } from "lucide-react";
import type { ReactNode } from "react";

/** `ds.choice_row`: one of several in a sheet. With no `lead` it is a step's, a little taller. */
export function ChoiceRow({ title, sub, on, lead, onPick }: { title: string; sub?: string; on: boolean; lead?: ReactNode; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] py-1.5 text-left ${lead ? "min-h-[54px] pr-3 pl-2.5" : "min-h-[60px] px-3.5"} ${on ? "border-pen-text bg-chosen" : "border-line bg-card"}`}>
      {lead}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="type-row-title">{title}</span>
        {sub && <span className="type-sub text-quiet">{sub}</span>}
      </span>
      {on && <Check aria-hidden="true" size={18} strokeWidth={3} className="shrink-0 text-pen-text" />}
    </button>
  );
}

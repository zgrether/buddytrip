import { Check } from "lucide-react";

/** `ds.choice`: a chip, one of a few. */
export function Choice({ label, on, onPick }: { label: string; on: boolean; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} className={`inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border-[1.5px] px-3 type-chip ${on ? "border-pen-text bg-chosen" : "border-line bg-card"}`}>
      {on && <Check aria-hidden="true" size={13} strokeWidth={3} />}
      {label}
    </button>
  );
}

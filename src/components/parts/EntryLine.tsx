import type { ReactNode } from "react";

/** `ds.entry_line` and `ds.ask`: the round, then who, above an entry panel. `right` is the sum while one is typed. */
export function EntryLine({ unit, who, right }: { unit: string; who: string; right?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[30px] w-full max-w-[366px] items-center justify-between gap-2.5 px-1">
      <span aria-live="polite" className="flex min-w-0 items-baseline gap-1.5">
        {unit && <span className="shrink-0 type-sub text-quiet">{unit}:</span>}
        <span className="truncate type-body-strong">{who}</span>
      </span>
      {right}
    </div>
  );
}

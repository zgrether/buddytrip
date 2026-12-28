const KEY = "flex size-10 cursor-pointer touch-manipulation items-center justify-center rounded-[10px] border-[1.5px] border-line bg-raised type-score select-none active:bg-line";

/** `ds.stepper`: − count +. */
export function Stepper({ value, label, less, more }: { value: number; /** What is counted. */ label: string; /** Undefined at its end. */ less?: () => void; more?: () => void }) {
  return (
    <span role="group" aria-label={label} className="flex shrink-0 items-center gap-1">
      <button type="button" aria-label={`${label}: one less`} aria-disabled={!less} onClick={less} className={KEY}>{"\u2212"}</button>
      <output className="w-[30px] text-center type-score tabular-nums">{value}</output>
      <button type="button" aria-label={`${label}: one more`} aria-disabled={!more} onClick={more} className={KEY}>+</button>
    </span>
  );
}

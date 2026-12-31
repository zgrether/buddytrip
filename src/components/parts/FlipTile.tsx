/** `ds.flip_tile`, small and with no team's color: a number on a flip board. */
export const FlipTile = ({ value }: { value: number }) => (
  <span className="relative flex h-10 min-w-14 items-center justify-center overflow-hidden rounded-md bg-raised px-2.5 pt-[3px] type-score tabular-nums text-ink">
    {value}
    <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-ink/28" />
  </span>
);

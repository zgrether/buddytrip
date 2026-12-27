import { HOME_WORD } from "@/lib/vocabulary";

/** `ds.live`: something being played now. */
export const LivePill = () => (
  <span className="inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-full bg-live px-2 type-label text-on-live">
    <span aria-hidden="true" className="size-1.5 rounded-full bg-on-live" />
    {HOME_WORD.live}
  </span>
);

import { CREWS_WORD } from "@/lib/vocabulary";

/** `ds.waiting_pill`: how many people wait for an admin's yes. Nothing for none. `said`: what it's in says it already. */
export const WaitingPill = ({ count, said = false }: { count: number; said?: boolean }) => count > 0 && (
  <span {...(said ? { "aria-hidden": true } : { role: "img", "aria-label": CREWS_WORD.waiting(count) })} className="inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full bg-pen px-1.5 type-chip text-on-pen">{count}</span>
);

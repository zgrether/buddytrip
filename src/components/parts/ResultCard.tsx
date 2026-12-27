import { Trophy } from "lucide-react";

/** `ds.result_card`: who won a finished game, on gold. */
export function ResultCard({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex shrink-0 items-center gap-3 rounded-[14px] border-[1.5px] border-line bg-card p-3.5">
      <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-won text-ink"><Trophy size={26} /></span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="type-headline break-words">{title}</h2>
        <p className="type-sub text-quiet">{sub}</p>
      </div>
    </div>
  );
}

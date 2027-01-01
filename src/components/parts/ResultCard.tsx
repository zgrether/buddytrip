import { Trophy } from "lucide-react";
import type { ReactNode } from "react";

/** What `ResultCard` and `DoneCard` are both made of: a tile, a headline and a quiet line. `children`: what can be done, at the bottom right. */
export function TileCard({ tile, icon, title, sub, says = false, children }: { tile: string; icon: ReactNode; title: string; sub: string; /** Read out when it appears. */ says?: boolean; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 flex-col gap-2.5 rounded-[14px] border-[1.5px] border-line bg-card p-3.5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${tile}`}>{icon}</span>
        <div role={says ? "status" : undefined} className="flex min-w-0 flex-col gap-0.5">
          <h2 className="type-headline break-words">{title}</h2>
          <p className="type-sub break-words text-quiet">{sub}</p>
        </div>
      </div>
      {children && <div className="flex flex-wrap justify-end gap-2">{children}</div>}
    </div>
  );
}

/** `ds.result_card`: who won a finished game, on gold. */
export const ResultCard = ({ title, sub }: { title: string; sub: string }) => <TileCard tile="bg-won text-ink" icon={<Trophy size={26} />} title={title} sub={sub} />;

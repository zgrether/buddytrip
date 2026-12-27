import type { ReactNode } from "react";
import { Avatar, type Face } from "./Avatar";

/** `ds.person_card`: a line about someone, and what can be done about it. */
export function PersonCard({ face, title, sub, action }: { face: Face | null; title: string; sub?: string; action?: ReactNode }) {
  return (
    <section className="shrink-0 overflow-hidden rounded-[14px] bg-card">
      <div className="flex items-center gap-[11px] px-3 pt-2.5 pb-1.5">
        {face && <Avatar {...face} size={44} />}
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="type-row-title break-words">{title}</h2>
          {sub && <p className="type-sub text-quiet">{sub}</p>}
        </div>
      </div>
      <div className="flex justify-end gap-2 px-3 pt-0.5 pb-3 empty:pb-1">{action}</div>
    </section>
  );
}

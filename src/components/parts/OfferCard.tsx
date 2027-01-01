import type { ReactNode } from "react";

/** `ds.offer_card`: something the app offers to do, and its buttons. */
export function OfferCard({ title, line, problem, more, children }: { title: string; line: string; problem?: ReactNode; /** Another way, under the buttons. */ more?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex shrink-0 flex-col gap-2 rounded-[14px] border-[1.5px] border-line bg-card p-3.5">
      <h2 className="type-row-title break-words">{title}</h2>
      <p className="type-sub text-quiet">{line}</p>
      {typeof problem === "string" ? <p role="alert" className="type-sub text-danger-text">{problem}</p> : problem}
      <div className="flex gap-2">{children}</div>
      {more}
    </section>
  );
}

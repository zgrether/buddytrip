import type { ComponentProps } from "react";
import { Button } from "./Button";

type FinishCardProps = { title: string; sub: string; action: string; onFinish: () => void } & Pick<ComponentProps<"section">, "inert">;
const CARD = "shrink-0 border-[1.5px] border-line bg-card";

/** `ds.finish_card`: above a score sheet's keypad between rounds. Finishing is an outline here, beside a keypad whose Next is solid. */
export function FinishCard({ title, sub, action, onFinish, inert }: FinishCardProps) {
  return (
    <section inert={inert} className={`flex items-center gap-2.5 rounded-[14px] py-2.5 pr-2.5 pl-3.5 ${CARD}`}>
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="type-row-title break-words">{title}</h2>
        <p className="type-sub text-quiet">{sub}</p>
      </div>
      {/* Enter on it is its own, and not the keypad's. */}
      <Button kind="pen" size="medium" className="shrink-0 whitespace-nowrap" onClick={onFinish} onKeyDown={(e) => e.key === "Enter" && e.stopPropagation()}>{action}</Button>
    </section>
  );
}

/** `ds.round_in_card`: in the keypad's place once a round of golf is in. */
export function RoundInCard({ title, sub, action, onFinish, inert }: FinishCardProps) {
  return (
    <section inert={inert} className={`mx-3 flex flex-col gap-3.5 rounded-2xl px-4 pt-[18px] pb-4 lg:mx-0 ${CARD}`}>
      <div className="flex flex-col gap-0.5">
        <h2 className="type-headline">{title}</h2>
        <p className="type-sub text-quiet">{sub}</p>
      </div>
      <Button size="full" onClick={onFinish}>{action}</Button>
    </section>
  );
}

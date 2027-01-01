import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CrewMark } from "@/lib/storedNames";
import { CREWS_WORD } from "@/lib/vocabulary";
import { CrewDot, type CrewLook } from "./CrewDot";

const ROW = "flex items-center gap-[11px]";
const CARD = "rounded-[14px] bg-card px-[11px] py-[9px]";

/** `ds.crew_row`: one of my crews, who is in it, when it last played, and how many people wait for my yes. A deleted one opens nothing, and has `actions` under it. */
export function CrewRow({ href, name, color, mark, line, waiting = 0, actions }: { name: string; color: CrewLook; mark: CrewMark; line: string } & ({ href: string; waiting?: number; actions?: undefined } | { href?: undefined; waiting?: undefined; actions: ReactNode })) {
  const crew = (
    <>
      <CrewDot color={color} mark={mark} size={44} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate type-row-title">{name}</span>
        <span className="truncate type-sub text-quiet">{line}</span>
      </span>
    </>
  );
  if (href === undefined) {
    return (
      <div className={`flex flex-col ${CARD}`}>
        <div className={ROW}>{crew}</div>
        <div className="flex items-center justify-end">{actions}</div>
      </div>
    );
  }
  return (
    <Link href={href} className={`${ROW} ${CARD}`}>
      {crew}
      {waiting > 0 && <span role="img" aria-label={CREWS_WORD.waiting(waiting)} className="inline-flex h-[22px] min-w-[22px] shrink-0 items-center justify-center rounded-full bg-pen px-1.5 type-chip text-on-pen">{waiting}</span>}
      <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
    </Link>
  );
}

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { CrewDot } from "./CrewDot";

/** `ds.crew_row`: one of my crews, who is in it and when it last played. */
export function CrewRow({ href, name, color, mark, line }: { href: string; name: string; color: CrewColor; mark: CrewMark; line: string }) {
  return (
    <Link href={href} className="flex items-center gap-[11px] rounded-[14px] bg-card px-[11px] py-[9px]">
      <CrewDot color={color} mark={mark} size={44} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate type-row-title">{name}</span>
        <span className="truncate type-sub text-quiet">{line}</span>
      </span>
      <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
    </Link>
  );
}

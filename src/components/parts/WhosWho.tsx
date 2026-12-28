import { ArrowRight, ChevronDown } from "lucide-react";
import { Avatar } from "./Avatar";
import type { PickableFace } from "./PersonFace";

/** `ds.whos_who`: each typed name, and the person it is. Tap one to change it. */
export function WhosWho({ rows, onOpen }: { rows: readonly { id: string; name: string; face: PickableFace | null; none: string }[]; onOpen: (id: string) => void }) {
  return (
    <ul className="overflow-hidden rounded-[14px] bg-card">
      {rows.map(({ id, name, face, none }) => (
        <li key={id} className="border-b border-page last:border-b-0">
          <button type="button" onClick={() => onOpen(id)} className="flex min-h-13 w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left">
            <span className="w-1/4 min-w-14 shrink-0 truncate type-body">{name}</span>
            <ArrowRight aria-hidden="true" size={16} className="shrink-0 text-quiet" />
            {face ? (
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <Avatar {...face} size={26} />
                <span className="truncate type-row-title">{face.name}</span>
              </span>
            ) : (
              <span className="flex-1 type-body text-quiet">{none}</span>
            )}
            <ChevronDown aria-hidden="true" size={18} className="shrink-0 text-quiet" />
          </button>
        </li>
      ))}
    </ul>
  );
}

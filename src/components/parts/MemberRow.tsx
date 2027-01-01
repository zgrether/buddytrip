import { ChevronRight, Mail } from "lucide-react";
import type { ReactNode } from "react";
import { MEMBERS_WORD } from "@/lib/vocabulary";
import { Avatar } from "./Avatar";
import type { PickableFace } from "./PersonFace";
import { SectionLabel } from "./SectionLabel";

/** A face at 40 or 48, with the mail badge on someone who was invited and hasn't joined. */
export function MemberFace({ face, size = 40 }: { face: PickableFace; size?: number }) {
  return (
    <span aria-hidden="true" className="relative flex shrink-0">
      <Avatar name={face.name} mark={face.mark} photo={face.photo} size={size} />
      {face.pending && <span className="absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-full border-2 border-card bg-waiting-line text-card"><Mail size={8} strokeWidth={3} /></span>}
    </span>
  );
}

/** `ds.member_row`: one person in a crew. Without `onOpen` there is nothing behind it, and no arrow.
 * `mine`: the row of whoever is looking. A long name is cut before "(you)" is. */
export function MemberRow({ face, line, chip, mine = false, onOpen }: { face: PickableFace; line?: ReactNode; chip?: string; mine?: boolean; onOpen?: () => void }) {
  const row = (
    <>
      <MemberFace face={face} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate type-row-title">{face.name}</span>
          {mine && <span className="-ml-0.5 shrink-0 type-sub text-quiet">{MEMBERS_WORD.you}</span>}
          {chip && <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-ink px-2 type-label text-paper">{chip}</span>}
        </span>
        {line && <span className="type-sub wrap-anywhere text-quiet">{line}</span>}
      </span>
    </>
  );
  const look = `flex min-h-15 w-full items-center gap-3 px-3 py-2 text-left ${mine ? "bg-mine" : ""}`;
  if (!onOpen) return <div className={look}>{row}</div>;
  return (
    <button type="button" onClick={onOpen} aria-haspopup="dialog" className={`${look} cursor-pointer`}>
      {row}
      <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-quiet" />
    </button>
  );
}

/** `ds.member_list`. */
export function MemberList({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      {label && <SectionLabel>{label}</SectionLabel>}
      <ul className="overflow-hidden rounded-[14px] bg-card [&>li+li]:border-t [&>li+li]:border-page">{children}</ul>
    </section>
  );
}

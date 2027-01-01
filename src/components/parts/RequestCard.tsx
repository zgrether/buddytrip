import type { ReactNode } from "react";
import { MEMBERS_WORD } from "@/lib/vocabulary";
import { Button } from "./Button";
import { MemberFace } from "./MemberRow";

/** `ds.request_card`: someone who waits for an admin's yes, who or what brought them, and the two answers. */
export function RequestCard({ id, name, line, note, problem, yes, busy, onDismiss, onLet }: { id: string; name: string; line: string; /** What a yes does, when it isn't only that. */ note?: string; problem?: ReactNode; /** What a yes is called. Nothing: it can't be said, and `problem` has why. */ yes?: string; busy: boolean; onDismiss: () => void; onLet: () => void }) {
  return (
    <div role="group" aria-label={name} className="flex flex-col gap-2 rounded-[14px] bg-card px-3 pt-2.5 pb-3">
      <div className="flex items-center gap-3">
        <MemberFace face={{ id, name }} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="type-row-title break-words">{name}</span>
          <span className="type-sub wrap-anywhere text-quiet">{line}</span>
          {note && <span className="type-sub break-words text-quiet">{note}</span>}
        </span>
      </div>
      {typeof problem === "string" ? <p role="alert" className="type-sub text-danger-text">{problem}</p> : problem}
      <div className="flex justify-end gap-2">
        <Button kind="outline" disabled={busy} onClick={onDismiss}>{MEMBERS_WORD.dismiss}</Button>
        {yes && <Button disabled={busy} onClick={onLet}>{yes}</Button>}
      </div>
    </div>
  );
}

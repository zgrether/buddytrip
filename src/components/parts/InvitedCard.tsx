import type { CrewColor, CrewMark } from "@/lib/storedNames";
import { INVITE_PAGE_WORD, INVITED_WORD } from "@/lib/vocabulary";
import { Button } from "./Button";
import { CrewDot, crewVar } from "./CrewDot";

/** A crew that asked for them (p3-CrewsInvited): a crew's row in its own color, with its two answers. */
export function InvitedCard({ name, color, mark, by, problem, busy, onJoin, onDismiss }: { name: string; color: CrewColor; mark: CrewMark; by: string | null; problem?: string | null; busy: boolean; onJoin: () => void; onDismiss: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-[14px] px-[11px] py-[9px]" style={{ backgroundColor: `color-mix(in srgb, ${crewVar(color)} 26%, var(--color-card))` }}>
      <div className="flex items-center gap-[11px]">
        <CrewDot color={color} mark={mark} size={44} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="type-row-title break-words">{name}</span>
          <span className="type-sub break-words">{INVITE_PAGE_WORD.invited(by)}</span>
        </span>
      </div>
      {problem && <p role="alert" className="type-sub text-danger-text">{problem}</p>}
      <div className="flex justify-end gap-2">
        <Button kind="outline" disabled={busy} onClick={onDismiss}>{INVITED_WORD.dismiss}</Button>
        <Button disabled={busy} onClick={onJoin}>{INVITED_WORD.join}</Button>
      </div>
    </div>
  );
}

import { Mail } from "lucide-react";
import { Avatar, type Face } from "./Avatar";

export interface PickableFace extends Face {
  id: string;
  /** Invited, and not signed up yet. */
  pending?: boolean;
  /** A name for this game only: a white face. */
  plain?: boolean;
}

const CELL = "flex min-w-0 cursor-pointer touch-manipulation flex-col items-center gap-[3px]";
const NAME = "line-clamp-2 max-w-full text-center break-words type-chip";

/** `ds.person_face`: who they are in the circle, and a ring once they're picked. */
export function PersonFace({ face, on, chip, onToggle }: { face: PickableFace; /** Undefined where faces are opened, not picked. */ on?: boolean; /** Their role. */ chip?: string; /** None: a face that only shows who. */ onToggle?: () => void }) {
  return (
    <button type="button" aria-pressed={on} disabled={!onToggle} onClick={onToggle} className={`${CELL} disabled:cursor-default`}>
      <span className={`relative flex rounded-full border-[5px] p-0.5 ${on ? "border-pen shadow-[0_0_0_5px_color-mix(in_srgb,var(--color-pen)_28%,transparent)]" : "border-transparent"}`}>
        <Avatar {...face} size={52} />
        {face.pending && (
          <span aria-hidden="true" className="absolute -top-px -right-px flex size-[18px] items-center justify-center rounded-full border-2 border-page bg-waiting-line text-card">
            <Mail size={9} strokeWidth={2.6} />
          </span>
        )}
      </span>
      <span className={NAME}>{face.name}</span>
      {chip && <span className="inline-flex h-5 items-center rounded-full bg-ink px-2 type-label text-paper">{chip}</span>}
    </button>
  );
}

/** `ds.add_tile`: one more seat, the size of a face. */
export function AddTile({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={CELL}>
      <span aria-hidden="true" className="m-[7px] flex size-13 items-center justify-center rounded-full border-2 border-dashed border-faint">
        {/* art: the + is drawn, and sized to its circle */}
        <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="2"><path d="M8 1v14M1 8h14" /></svg>
      </span>
      <span className={NAME}>{label}</span>
    </button>
  );
}

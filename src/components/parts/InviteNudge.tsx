import { Button } from "./Button";

/** `ds.invite_nudge`: people an admin may want to email now, and the button for it. */
export function InviteNudge({ says, action, onAction }: { says: string; action: string; onAction: () => void }) {
  return (
    <div className="flex min-h-13 items-center gap-2.5 rounded-xl bg-waiting-wash py-1.5 pr-2 pl-3 text-waiting-text shadow-[inset_0_0_0_1px_var(--color-waiting-line)]">
      <p className="min-w-0 flex-1 type-body-strong">{says}</p>
      <Button kind="outline" className="shrink-0" aria-haspopup="dialog" onClick={onAction}>{action}</Button>
    </div>
  );
}

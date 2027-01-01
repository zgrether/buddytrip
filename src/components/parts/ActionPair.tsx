import { GEAR_WORD } from "@/lib/vocabulary";
import { Button, buttonLook } from "./Button";

/** `ds.action_pair`: a small Cancel and a big main button, wherever the two sit along the bottom. A long one takes two lines on the narrowest phones. `off`: there is nothing to do yet. */
export function ActionPair({ action, cancel = GEAR_WORD.cancel, off = false, busy = false, onAction, onCancel }: { action: string; /** "Done", once there is nothing to drop. */ cancel?: string; off?: boolean; /** It's being done. */ busy?: boolean; onAction?: () => void; /** Without it, Cancel is off. */ onCancel?: () => void }) {
  return (
    <div className="flex w-full gap-2.5">
      <Button kind="outline" size="full" className="shrink-0" disabled={busy || !onCancel} onClick={onCancel}>{cancel}</Button>
      <button type="button" disabled={off || busy} onClick={onAction} className={`${buttonLook("settle", "full")} min-w-0 flex-1 px-3! text-balance disabled:opacity-45`}>{action}</button>
    </div>
  );
}

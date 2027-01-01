import { GEAR_WORD } from "@/lib/vocabulary";
import { Button, buttonLook } from "./Button";

/** `ds.action_pair`: a small Cancel and a big main button, wherever the two sit along the bottom. `off`: there is nothing to do yet. */
export function ActionPair({ action, off = false, busy = false, onAction, onCancel }: { action: string; off?: boolean; /** It's being done. */ busy?: boolean; onAction: () => void; onCancel: () => void }) {
  return (
    <div className="flex gap-2.5">
      <Button kind="outline" size="full" className="shrink-0" disabled={busy} onClick={onCancel}>{GEAR_WORD.cancel}</Button>
      <button type="button" disabled={off || busy} onClick={onAction} className={`${buttonLook("settle", "full")} min-w-0 flex-1 disabled:opacity-45`}>{action}</button>
    </div>
  );
}

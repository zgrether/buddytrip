import { Button } from "@/components/parts/Button";
import { DialogCard } from "@/components/parts/Overlay";
import { FREE_SHEET_WORD, GEAR_WORD } from "@/lib/vocabulary";

/** Asked before the free sheet goes for good: Start over, and not saving it. */
export function DeleteSheetAsk({ title, action, onYes, onClose }: { title: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <DialogCard title={title} onClose={onClose}>
      <p className="type-body text-quiet">{FREE_SHEET_WORD.startOverLine}</p>
      <div className="grid grid-cols-2 gap-2.5">
        <Button kind="outline" size="full" onClick={onClose}>{GEAR_WORD.cancel}</Button>
        <Button kind="danger" size="full" className="whitespace-nowrap" onClick={onYes}>{action}</Button>
      </div>
    </DialogCard>
  );
}

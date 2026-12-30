import { Button } from "@/components/parts/Button";
import { CREWS_WORD, SHEET_WORD } from "@/lib/vocabulary";

/** Something on a crew's page couldn't be read. */
export const Failed = ({ onRetry }: { onRetry: () => void }) => (
  <div className="flex flex-col items-start gap-3 px-1">
    <p className="type-body">{CREWS_WORD.pageFailed}</p>
    <Button kind="outline" onClick={onRetry}>{SHEET_WORD.tryAgain}</Button>
  </div>
);

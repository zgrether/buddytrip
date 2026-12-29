"use client";

import { useEffect } from "react";
import { Button } from "@/components/parts/Button";
import { BottomSheet } from "@/components/parts/Overlay";
import { closeOverlay } from "@/hooks/useOverlay";
import { FINISH_ASK_WORD, SHEET_WORD, unsavedWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { useFinish } from "./useFinish";

/** Finish on the sheet asks first, and says who would win (Zach, 29 Dec). The gear's Finish doesn't: it shows that on its row. */
export function FinishAsk() {
  const { title, manage, locked, correcting } = useThisGame();
  const { words, ready, failed, run } = useFinish();
  // Finished, from here or by someone else.
  const over = !manage || locked || correcting;
  useEffect(() => {
    if (over) closeOverlay();
  }, [over]);
  if (over) return null;
  return (
    <BottomSheet
      title={FINISH_ASK_WORD.ask(title)}
      onClose={() => closeOverlay()}
      action={
        <div className="flex gap-2.5">
          <Button kind="outline" size="full" className="flex-1 whitespace-nowrap" onClick={() => closeOverlay()}>{FINISH_ASK_WORD.keepPlaying}</Button>
          <Button size="full" className="flex-1" disabled={!ready} onClick={run}>{failed ? SHEET_WORD.tryAgain : FINISH_ASK_WORD.finish}</Button>
        </div>
      }
    >
      {failed ? <p className="type-body text-waiting-text">{unsavedWords(failed)}</p> : <p className="type-body text-quiet">{words.replace(/\.?$/, ".")}</p>}
    </BottomSheet>
  );
}

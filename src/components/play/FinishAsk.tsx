"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/parts/Button";
import { BottomSheet } from "@/components/parts/Overlay";
import { goUp } from "@/hooks/goUp";
import { closeOverlay } from "@/hooks/useOverlay";
import { isGolf } from "@/lib/golf";
import { FINISH_ASK_WORD, finishWord, SHEET_WORD, unsavedWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { useFinish } from "./useFinish";

/** Finish asks first, and says who would win: from the sheet, the gear and the card that someone wants it finished, golf too. Only Finish round at the end of a round doesn't (Zach, 29 Dec). `to`: where a finished game is shown, when it isn't here. */
export function FinishAsk({ to }: { to?: string }) {
  const router = useRouter();
  const { game, title, manage, locked, correcting } = useThisGame();
  const { asked, ready, failed, run } = useFinish();
  // Finished, from here or by someone else.
  const over = !manage || locked || correcting;
  useEffect(() => {
    if (over) closeOverlay(to ? () => goUp(router, to) : undefined);
  }, [over, to, router]);
  if (over) return null;
  return (
    <BottomSheet
      title={FINISH_ASK_WORD.ask(title)}
      onClose={() => closeOverlay()}
      action={
        <div className="flex gap-2.5">
          <Button kind="outline" size="full" className="flex-1 whitespace-nowrap" onClick={() => closeOverlay()}>{FINISH_ASK_WORD.keepPlaying}</Button>
          <Button size="full" className="flex-1" disabled={!ready} onClick={run}>{failed ? SHEET_WORD.tryAgain : finishWord(isGolf(game))}</Button>
        </div>
      }
    >
      {failed ? <p className="type-body text-waiting-text">{unsavedWords(failed)}</p> : <p className="type-body text-quiet">{asked.replace(/\.?$/, ".")}</p>}
    </BottomSheet>
  );
}

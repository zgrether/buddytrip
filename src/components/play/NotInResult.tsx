"use client";

import { scoreText } from "@/components/parts/scoreText";
import { StatusChip } from "@/components/parts/StatusChip";
import type { TooLate } from "@/lib/entrySaver";
import type { PlayedGame } from "@/lib/playedGame";
import { unitName } from "@/lib/sheets/result";
import { GOLF_WORD, tooLateWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

/** On a finished game: what this person entered that isn't in its result, because it finished first (P3-19). */
export function NotInResult() {
  const { game, manage, tooLate } = useThisGame();
  if (!tooLate.length) return null;
  return (
    <div role="status" className="flex shrink-0 px-1">
      <StatusChip kind="danger">{tooLateWords(tooLate.map((entry) => entryName(game, entry)), manage)}</StatusChip>
    </div>
  );
}

/** "Dad's 14", and for who won a hole, which is nobody's score, "Hole 7's winner". */
function entryName(game: PlayedGame, { kind, unitId, label, value }: TooLate): string {
  if (kind !== "score") return tooLateWords.winner(GOLF_WORD.hole(label));
  return tooLateWords.score(unitName(game, unitId), value === null ? null : scoreText(value as number));
}

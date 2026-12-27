"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { ChangesCard } from "@/components/parts/ChangesCard";
import { ResultCard } from "@/components/parts/ResultCard";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import type { PlayedGame } from "@/lib/playedGame";
import { rematchOf } from "@/lib/playSetup";
import { rulesOf } from "@/lib/sheets/library";
import { sheetState, sheetUnits, unitName } from "@/lib/sheets/result";
import { trpc } from "@/lib/trpc-client";
import { FINISHED_WORD, resultLine, wonWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { gamePath } from "./paths";
import { useFinish } from "./useFinish";

/** Who won, above a finished sheet. */
export function Result({ game }: { game: PlayedGame & { finishedAt: string | null } }) {
  const rules = rulesOf(game.config);
  const { places, rounds } = sheetState(rules, sheetUnits(rules, game), game.scores);
  const winners = places.filter((p) => p.place === 1).map((p) => unitName(game, p.unitId));
  return <ResultCard title={wonWords(winners)} sub={resultLine({ rounds, roundWord: rules.roundWord, wins: rules.wins, finishedAt: game.finishedAt })} />;
}

/** Beneath it: the same again, and a way to put a score right. */
export function AfterFinish() {
  const { game, manage, reopen, reopening } = useThisGame();
  const router = useRouter();
  const [gameId] = useState(() => crypto.randomUUID());
  // Someone who has left the crew since can't be in its next game.
  const crew = useCrewFaces(game.crewId);
  const start = trpc.play.start.useMutation({ onSuccess: ({ id }) => router.push(gamePath(id)) });
  const rematch = !game.crewId || crew ? rematchOf(game, game.meId, crew?.map((f) => f.id), () => crypto.randomUUID()) : null;
  return (
    <AfterButtons
      onAgain={rematch?.setup.players.length && !start.isPending && !start.isSuccess ? () => start.mutate({ gameId, ...rematch }) : undefined}
      correct={manage}
      onCorrect={reopening ? undefined : reopen}
    />
  );
}
/** Without what they do, they're off. */
export function AfterButtons({ onAgain, correct, onCorrect }: { onAgain?: () => void; correct: boolean; onCorrect?: () => void }) {
  return (
    <div className="mt-auto flex shrink-0 flex-col lg:mt-1">
      <Button size="full" disabled={!onAgain} onClick={onAgain}>{FINISHED_WORD.again}</Button>
      {correct && (
        <button type="button" disabled={!onCorrect} onClick={onCorrect} className="min-h-11 cursor-pointer self-center px-4 type-chip text-pen-text">
          {FINISHED_WORD.correct}
        </button>
      )}
    </div>
  );
}

/** Above a finished sheet whose scores are open. */
export const Correcting = () => <ChangesCard title={FINISHED_WORD.open} sub={FINISHED_WORD.openHint} />;

export function SaveChanges() {
  const { ready, run } = useFinish();
  return <SaveButton onSave={ready ? run : undefined} />;
}
export const SaveButton = ({ onSave }: { onSave?: () => void }) => (
  <Button size="full" disabled={!onSave} onClick={onSave} className="mt-auto shrink-0 lg:mt-1">{FINISHED_WORD.save}</Button>
);

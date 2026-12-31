"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { ChangesCard } from "@/components/parts/ChangesCard";
import { ResultCard } from "@/components/parts/ResultCard";
import { SignedOutSlot } from "@/components/parts/SignedOutCard";
import { useCrewFaces } from "@/hooks/useCrewFaces";
import { isGolf, type GolfFormat } from "@/lib/golf";
import { golfRematch } from "@/lib/golfDraft";
import type { PlayedGame } from "@/lib/playedGame";
import { rematchOf } from "@/lib/playSetup";
import { rulesOf } from "@/lib/sheets/library";
import { sheetState, sheetUnits, unitName } from "@/lib/sheets/result";
import { trpc } from "@/lib/trpc-client";
import { FINISHED_WORD, GOLF_WORD, resultLine, wonWords } from "@/lib/vocabulary";
import { CrewOffer } from "./GameCrew";
import { useThisGame } from "./GameProvider";
import { rememberGolf } from "./golfSeen";
import { gamePath } from "./paths";
import type { Canceling } from "./useCancel";
import { useFinish } from "./useFinish";

/** Who won, above a finished sheet. */
export function Result({ game }: { game: PlayedGame & { finishedAt: string | null } }) {
  const rules = rulesOf(game.config);
  const { places, rounds } = sheetState(rules, sheetUnits(rules, game), game.scores);
  const winners = places.filter((p) => p.place === 1).map((p) => unitName(game, p.unitId));
  return <ResultCard title={wonWords(winners)} sub={resultLine({ rounds, roundWord: rules.roundWord, wins: rules.wins, finishedAt: game.finishedAt })} />;
}

/** Beneath it: the same again, and a way to put a score right. */
export function AfterFinish({ onCard }: { onCard?: () => void }) {
  const { game, manage, reopen, reopening } = useThisGame();
  const router = useRouter();
  const [gameId] = useState(() => crypto.randomUUID());
  // Someone who has left the crew since can't be in its next game.
  const crew = useCrewFaces(game.crewId);
  const start = trpc.play.start.useMutation({
    onSuccess: ({ id }) => {
      if (isGolf(game)) rememberGolf({ gameId: id, format: game.gameTypeId as GolfFormat, finished: false });
      router.push(gamePath(id));
    },
  });
  const again = isGolf(game) ? golfRematch : rematchOf;
  const rematch = !game.crewId || crew ? again(game, game.meId, crew?.map((f) => f.id), () => crypto.randomUUID()) : null;
  return (
    <>
      <CrewOffer />
      <AfterButtons
        card={!!onCard}
        onCard={onCard}
        // An archived crew starts nothing new.
        again={!game.crew?.archived_at}
        onAgain={rematch?.setup.players.length && !start.isPending && !start.isSuccess ? () => start.mutate({ gameId, ...rematch }) : undefined}
        correct={manage}
        onCorrect={reopening ? undefined : reopen}
      />
    </>
  );
}
/** Without what they do, they're off. `card`: golf's, which has its scorecard beside them. `again`: false for no Play again. */
export function AfterButtons({ card, onCard, again = true, onAgain, correct, onCorrect }: { card?: boolean; onCard?: () => void; again?: boolean; onAgain?: () => void; correct: boolean; onCorrect?: () => void }) {
  return (
    <div className="mt-auto flex shrink-0 flex-col lg:mt-1">
      <SignedOutSlot className="pb-2" />
      <div className="flex gap-2 *:flex-1">
        {card && <Button kind="outline" size="full" disabled={!onCard} onClick={onCard}>{GOLF_WORD.scorecard}</Button>}
        {again && <Button size="full" disabled={!onAgain} onClick={onAgain}>{FINISHED_WORD.again}</Button>}
      </div>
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

/** The ways out of a correction: keep what was changed, or put it all back. */
export function SaveChanges({ cancel }: { cancel?: Canceling }) {
  const { save } = useFinish();
  return <SaveButtons onSave={save} cancel={cancel} />;
}
/** Without what they do, they're off. Without `cancel`, there is nothing to go back to and no Cancel. */
export const SaveButtons = ({ onSave, cancel }: { onSave?: () => void; cancel?: Canceling }) => (
  <div className="mt-auto flex shrink-0 flex-col gap-2 lg:mt-1">
    {typeof cancel?.problem === "string" ? <p role="alert" className="text-center type-sub text-danger-text">{cancel.problem}</p> : <SignedOutSlot />}
    <div className="flex gap-2">
      {cancel && <Button kind="outline" size="full" disabled={!cancel.onCancel} onClick={cancel.onCancel}>{FINISHED_WORD.cancel}</Button>}
      <Button size="full" disabled={!onSave || cancel?.busy} onClick={onSave} className="flex-1 whitespace-nowrap">{FINISHED_WORD.save}</Button>
    </div>
  </div>
);

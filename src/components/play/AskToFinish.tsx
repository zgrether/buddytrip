"use client";

import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { PersonCard } from "@/components/parts/PersonCard";
import { useOverlay } from "@/hooks/useOverlay";
import { askedCard, askState } from "@/lib/askToFinish";
import { isGolf } from "@/lib/golf";
import { trpc } from "@/lib/trpc-client";
import { ASK_WORD, dayWords, finishWord } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
import { FINISH } from "./paths";
import { useFinish } from "./useFinish";

/**
 * Above a live sheet nobody has scored on for three days: a player who can't finish it can ask, and everyone sees
 * that someone has and when it finishes by itself. While it can't be finished it says why, with nothing to tap.
 */
export function AskToFinish() {
  const { game, manage, reload } = useThisGame();
  const [openedAt] = useState(() => Date.now());
  const ask = trpc.play.askToFinish.useMutation({ onSettled: reload });
  const { organizer } = game.finishing;
  const state = askState(game, openedAt);
  if (!state) return null;
  if (state.kind === "asked") return <PersonCard {...askedCard(game.finishing, state)} action={manage && !state.refusal && <FinishIt />} />;
  if (manage || !game.meId) return null;
  return (
    <PersonCard
      face={organizer}
      title={ASK_WORD.quiet(dayWords(state.since))}
      sub={state.refusal ?? (organizer ? ASK_WORD.organizer(organizer.name) : undefined)}
      action={!state.refusal && <Button kind="outline" disabled={ask.isPending || ask.isSuccess} onClick={() => ask.mutate({ gameId: game.id })}>{ASK_WORD.ask(organizer?.name)}</Button>}
    />
  );
}

/** Asks first, golf included. */
function FinishIt() {
  const { game } = useThisGame();
  const { ready } = useFinish();
  const { show } = useOverlay();
  return <Button disabled={!ready} onClick={() => show(FINISH)}>{finishWord(isGolf(game))}</Button>;
}

"use client";

import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { PersonCard } from "@/components/parts/PersonCard";
import { askedCard, askState } from "@/lib/askToFinish";
import { trpc } from "@/lib/trpc-client";
import { ASK_WORD, dayWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";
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
  if (state.kind === "asked") return <PersonCard {...askedCard(game.finishing, state)} action={manage && !state.refusal && <FinishNow />} />;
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

function FinishNow() {
  const { ready, run } = useFinish();
  return <Button disabled={!ready} onClick={run}>{ASK_WORD.finish}</Button>;
}

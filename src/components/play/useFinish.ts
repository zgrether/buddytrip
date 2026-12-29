import { golfFinish, isGolf } from "@/lib/golf";
import { sheetState, sheetUnits, unitName } from "@/lib/sheets/result";
import { rulesOf } from "@/lib/sheets/library";
import type { PlayedGame } from "@/lib/playedGame";
import { trpc } from "@/lib/trpc-client";
import { FINISH_REFUSAL_WORD, winWords } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

/** A score sheet's: who's ahead, or that nobody is. */
function sheetFinish(game: PlayedGame) {
  const rules = rulesOf(game.config);
  const leaders = sheetState(rules, sheetUnits(rules, game), game.scores).places.filter((p) => p.place === 1);
  return leaders.length ? { ready: true, words: winWords(leaders.map((p) => unitName(game, p.unitId)), leaders[0].total) } : { ready: false, words: FINISH_REFUSAL_WORD.noScores };
}

/** Finishing this game, the first time or after its scores were corrected. */
export function useFinish() {
  const { game, unsaved, retryAll, savingSetup, reload } = useThisGame();
  // Here and not on the call: the finish's own live message can take this away before the answer is in, and what
  // was given with the call would go with it.
  const finish = trpc.play.finish.useMutation({ onSuccess: () => reload(), onError: () => void reload() });
  const { ready, words } = isGolf(game) ? golfFinish(game, game.finishing.lastScoredAt) : sheetFinish(game);
  const states = Object.values(unsaved.status);
  const failed = states.filter((s) => s === "error").length;
  return {
    /** What finishing now would say, or why it can't be. */
    words,
    /** The same, once it's being asked. When a round would finish by itself no longer matters. */
    asked: isGolf(game) ? golfFinish(game, null).words : words,
    /** Scores that aren't saved. */
    failed,
    /** Something is on its way to the server. */
    busy: savingSetup || states.length > failed,
    ready: ready && !savingSetup && states.length === failed && !finish.isPending && !finish.isSuccess,
    // A score still on this phone isn't in the result: it goes first.
    run: () => (failed ? retryAll() : finish.mutate({ gameId: game.id })),
  };
}

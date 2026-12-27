import { sheetState, sheetUnits } from "@/lib/sheets/result";
import { rulesOf } from "@/lib/sheets/library";
import { trpc } from "@/lib/trpc-client";
import { useThisGame } from "./GameProvider";

/** Finishing this game, the first time or after its scores were corrected. */
export function useFinish(onDone?: () => void) {
  const { game, unsaved, retryAll, savingSetup, reload } = useThisGame();
  // Here and not on the call: the finish's own live message can take this away before the answer is in, and what
  // was given with the call would go with it.
  const finish = trpc.play.finish.useMutation({ onSuccess: () => reload().then(onDone), onError: () => void reload() });
  const rules = rulesOf(game.config);
  const leaders = sheetState(rules, sheetUnits(rules, game), game.scores).places.filter((p) => p.place === 1);
  const states = Object.values(unsaved.status);
  const failed = states.filter((s) => s === "error").length;
  return {
    leaders,
    /** Scores that aren't saved. */
    failed,
    ready: leaders.length > 0 && !savingSetup && states.length === failed && !finish.isPending && !finish.isSuccess,
    // A score still on this phone isn't in the result: it goes first.
    run: () => (failed ? retryAll() : finish.mutate({ gameId: game.id })),
  };
}

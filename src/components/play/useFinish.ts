import { sheetState, sheetUnits } from "@/lib/sheets/result";
import { rulesOf } from "@/lib/sheets/library";
import { trpc } from "@/lib/trpc-client";
import { useThisGame } from "./GameProvider";

/** Finishing this game, the first time or after its scores were corrected. */
export function useFinish(onDone?: () => void) {
  const { game, unsaved, retryAll, savingSetup, reload } = useThisGame();
  const finish = trpc.play.finish.useMutation();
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
    run: () => (failed ? retryAll() : finish.mutate({ gameId: game.id }, { onSuccess: () => reload().then(onDone), onError: () => void reload() })),
  };
}

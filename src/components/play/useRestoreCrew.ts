import { useMutation } from "@tanstack/react-query";
import { isUnauthorizedError } from "@/lib/authExpiry";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { CREW_REFUSAL_WORD, SHEET_WORD } from "@/lib/vocabulary";

/** Bring a deleted crew back, from Archived crews or from its own page. */
export function useRestoreCrew(crewId: string, onRestored: () => void) {
  const utils = trpc.useUtils();
  return useMutation({
    mutationFn: () => utils.client.crews.restore.mutate({ crewId }),
    // Said here: another admin may have deleted everything a moment ago, and then it goes from the screen too.
    meta: { suppressErrorToast: true },
    onSuccess: onRestored,
    onError: (e) => void (!isUnauthorizedError(e) && showToast((e as { data?: { code?: string } }).data?.code === "FORBIDDEN" ? CREW_REFUSAL_WORD.crew_gone : e.message || SHEET_WORD.tryAgain)),
    onSettled: () => Promise.all([utils.crews.get.invalidate({ crewId }), utils.crewPage.archived.invalidate(), utils.crewPage.list.invalidate(), utils.crews.mine.invalidate()]),
  });
}

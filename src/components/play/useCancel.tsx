"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { problemOf } from "@/components/parts/SignedOutCard";
import { isUnauthorizedError } from "@/lib/authExpiry";
import { trpc } from "@/lib/trpc-client";
import { FINISHED_WORD } from "@/lib/vocabulary";
import { useThisGame } from "./GameProvider";

/** Cancel, as a correction's screen draws it. */
export interface Canceling {
  /** Without it, Cancel is off. */
  onCancel?: () => void;
  busy?: boolean;
  /** Why it didn't happen. */
  problem?: ReactNode;
  /** The question, in place of the keypad and the buttons. */
  asking?: ReactNode;
}

/** The server's own words when it said no, and otherwise that it couldn't be done. */
export function undoProblem(error: unknown): ReactNode {
  if (!error) return null;
  if (isUnauthorizedError(error)) return problemOf(error as Error);
  const { data, message } = error as { data?: { code?: string } | null; message: string };
  return data?.code === "CONFLICT" || data?.code === "FORBIDDEN" ? message : FINISHED_WORD.undoFailed;
}

/**
 * Cancel while correcting scores (P3-16): they go back to how the game finished, whoever changed them. It asks only when
 * something is different. The database says whether it is, because a fix may be another phone's.
 *
 * `covered` is for the sheet: what was being typed is entered first, so it counts as a change.
 */
export function useCancel(): { cancel?: Canceling; covered: boolean } {
  const { game, manage, correcting, closing, anyUnsaved, forgetUnsaved, reload } = useThisGame();
  const { client } = trpc.useUtils();
  const [stage, go] = useState<"correcting" | "checking" | "asking">("correcting");
  const { id: gameId, correctionId } = game;
  const { mutate, isPending, error, reset } = useMutation({
    // Never held back until the phone is online again: by then someone may want the changes.
    networkMode: "always",
    meta: { suppressErrorToast: true },
    // A score that isn't saved yet is a change the database can't see.
    mutationFn: async (sure: boolean) => (!sure && anyUnsaved() ? { closed: false } : client.play.cancelCorrection.mutate({ gameId, correctionId: correctionId!, sure })),
    onSuccess: async ({ closed }) => {
      if (!closed) return go("asking");
      forgetUnsaved();
      await reload(); // and the finished game takes this screen's place
      go("correcting");
    },
    onError: (_, sure) => {
      if (!sure) go("correcting");
      void reload(); // it may have been done all the same
    },
  });
  // After the sheet has entered what was being typed, which it does once it's covered.
  useEffect(() => {
    if (stage === "checking") mutate(false);
  }, [stage, mutate]);

  if (!manage || !correcting || !correctionId) return { covered: false };
  const problem = undoProblem(error);
  return {
    covered: stage !== "correcting",
    cancel: {
      onCancel: stage === "correcting" && !isPending && !closing ? () => go("checking") : undefined,
      busy: stage !== "correcting",
      problem: stage === "correcting" ? problem : null,
      asking: stage === "asking" && (
        <ConfirmCard
          question={FINISHED_WORD.undoAsk}
          line={FINISHED_WORD.undoLine}
          keep={FINISHED_WORD.keepCorrecting}
          action={FINISHED_WORD.undo}
          problem={problem}
          busy={isPending}
          onConfirm={() => mutate(true)}
          onCancel={() => {
            reset();
            go("correcting");
          }}
        />
      ),
    },
  };
}

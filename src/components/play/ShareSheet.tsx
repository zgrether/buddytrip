"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, TextButton } from "@/components/parts/Button";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { BottomSheet, UNDER_SAVE } from "@/components/parts/Overlay";
import { problemOf } from "@/components/parts/SignedOutCard";
import { trpc } from "@/lib/trpc-client";
import { MEMBERS_WORD } from "@/lib/vocabulary";
import { CopyLink } from "./CopyLink";
import { invitePath } from "./paths";

/** The crew's link to ask to join: shared, copied, or ended for a new one. */
export function ShareSheet({ crewId, onClose }: { crewId: string; onClose: () => void }) {
  const { client } = trpc.useUtils();
  const queries = useQueryClient();
  const key = ["crewLink", crewId];
  // Ready before the tap: Safari opens the share menu only during one. Made once, the same link is the answer every time.
  const link = useQuery({
    queryKey: key,
    queryFn: async () => (await client.crewInvites.crewLink.mutate({ crewId })).token,
    staleTime: Infinity, gcTime: 0, retry: false, meta: { suppressErrorToast: true },
  });
  const [asking, ask] = useState(false);
  const [unshared, setUnshared] = useState(false);
  const canShare = typeof navigator.share === "function";
  const get = async () => link.data ?? (await link.refetch({ throwOnError: true })).data!;
  const share = async () => {
    setUnshared(false);
    if (!link.data) return void link.refetch();
    try {
      await navigator.share({ url: window.location.origin + invitePath(link.data) });
    } catch (e) {
      // Closing the menu isn't a mistake.
      if ((e as Error).name !== "AbortError") setUnshared(true);
    }
  };
  const reset = useMutation({
    meta: { suppressErrorToast: true },
    // It names the one it ends, so a second try never ends the new one.
    mutationFn: async () => (await client.crewInvites.crewLink.mutate({ crewId, replaces: await get() })).token,
    onSuccess: (now) => {
      queries.setQueryData(key, now);
      setUnshared(false);
      ask(false);
    },
  });
  const problem = problemOf(canShare ? link.error : null, MEMBERS_WORD.noLink) ?? (unshared ? MEMBERS_WORD.notShared : null);
  return (
    <BottomSheet
      title={MEMBERS_WORD.shareTitle} onClose={onClose}
      action={asking ? null : (
        <div className="flex flex-col gap-2">
          {canShare && <Button size="full" disabled={link.isFetching} onClick={() => void share()}>{MEMBERS_WORD.shareLink}</Button>}
          <CopyLink key={reset.data} kind={canShare ? "outline" : "settle"} size="full" label={MEMBERS_WORD.copyLink} token={get} />
          <TextButton className={UNDER_SAVE} onClick={() => ask(true)}>{MEMBERS_WORD.resetLink}</TextButton>
        </div>
      )}
    >
      <p className="type-sub text-quiet">{MEMBERS_WORD.linkLine}</p>
      {asking ? (
        <ConfirmCard tone="neutral" question={MEMBERS_WORD.resetAsk} line={MEMBERS_WORD.resetLine} action={MEMBERS_WORD.reset} problem={problemOf(reset.error, MEMBERS_WORD.notReset)} busy={reset.isPending} onConfirm={() => reset.mutate()} onCancel={() => ask(false)} />
      ) : (
        <>
          {reset.isSuccess && <p role="status" className="type-sub text-quiet">{MEMBERS_WORD.resetDone}</p>}
          {problem && (typeof problem === "string" ? <p role="alert" className="type-sub text-danger-text">{problem}</p> : problem)}
        </>
      )}
    </BottomSheet>
  );
}

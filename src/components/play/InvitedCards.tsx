"use client";

import type { inferRouterOutputs } from "@trpc/server";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { InvitedCard } from "@/components/parts/InvitedCard";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { INVITED_WORD, SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { crewJoinedPath } from "./paths";

type Waiting = inferRouterOutputs<AppRouter>["crewInvites"]["waiting"][number];

/** At the top of Crews: the crews that have invited them. */
export function InvitedCards({ invites }: { invites: Waiting[] }) {
  return (
    <section className="flex w-full max-w-[680px] flex-col gap-1.5 max-xl:mx-auto">
      <div className="px-1"><SectionLabel>{INVITED_WORD.count(invites.length)}</SectionLabel></div>
      <ul className="grid gap-2 xl:grid-cols-2">
        {invites.map((i) => <li key={i.personId} className="min-w-0"><Invited invite={i} /></li>)}
      </ul>
    </section>
  );
}

function Invited({ invite }: { invite: Waiting }) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [asking, ask] = useState(false);
  const drop = () => utils.crewInvites.waiting.setData(undefined, (all) => all?.filter((i) => i.personId !== invite.personId));
  // Refused: an admin has corrected it or taken it back since this was read, or it was used on another phone.
  const options = {
    meta: { suppressErrorToast: true },
    onError: (e: { data?: { code?: string } | null }) => {
      if (e.data?.code !== "FORBIDDEN") return;
      showToast(INVITED_WORD.over, "info");
      drop();
    },
  };
  const join = trpc.crewInvites.joinWaiting.useMutation({
    ...options,
    onSuccess: ({ crewId }) => {
      router.push(crewJoinedPath(crewId));
      void utils.crewInvites.waiting.invalidate();
      void utils.crewPage.list.invalidate();
      void utils.crews.mine.invalidate();
    },
  });
  const dismiss = trpc.crewInvites.dismiss.useMutation({ ...options, onSuccess: drop });
  if (asking) {
    return (
      <ConfirmCard
        question={INVITED_WORD.dismissAsk(invite.name)} line={INVITED_WORD.dismissLine(invite.by)} action={INVITED_WORD.dismiss}
        problem={dismiss.error && SHEET_WORD.notSaved} busy={dismiss.isPending} onConfirm={() => dismiss.mutate({ personId: invite.personId })} onCancel={() => ask(false)}
      />
    );
  }
  return (
    <InvitedCard
      {...invite} problem={join.error && SHEET_WORD.notSaved} busy={join.isPending || join.isSuccess}
      onJoin={() => join.mutate({ personId: invite.personId })} onDismiss={() => ask(true)}
    />
  );
}

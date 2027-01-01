"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/parts/Button";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { problemOf } from "@/components/parts/SignedOutCard";
import { StatusChip } from "@/components/parts/StatusChip";
import { leaveForGood } from "@/hooks/goUp";
import { crewChanged, type CrewLooks } from "@/lib/crewChange";
import { trpc } from "@/lib/trpc-client";
import { ARCHIVED_CREWS_WORD, CREW_SETTINGS_WORD, dayWords } from "@/lib/vocabulary";
import { crewPath, CREWS_ARCHIVED } from "./paths";

/** On an archived crew's page: since when, and for an admin the ways out of it. */
export function ArchivedCard({ crew, manage, onLeaving }: { crew: CrewLooks & { id: string; archived_at: string }; manage: boolean; onLeaving: (leaving: boolean) => void }) {
  const router = useRouter();
  const queries = useQueryClient();
  const { client } = trpc.useUtils();
  const [asking, ask] = useState(false);
  const has = trpc.crewPage.ending.useQuery({ crewId: crew.id }, { enabled: asking, staleTime: 0 });
  const changed = (archivedAt: string | null, deletedAt: string | null) => crewChanged(queries, { crewId: crew.id, name: crew.name, color: crew.color, mark: crew.mark, archivedAt, deletedAt });
  const back = useMutation({ mutationFn: () => client.crews.bringBack.mutate({ crewId: crew.id }), onSuccess: () => changed(null, null) });
  const remove = useMutation({
    mutationFn: () => client.crews.delete.mutate({ crewId: crew.id }),
    meta: { suppressErrorToast: true },
    onMutate: () => onLeaving(true),
    onSuccess: () => {
      leaveForGood(router, crewPath(crew.id), CREWS_ARCHIVED);
      changed(crew.archived_at, new Date().toISOString());
    },
    onError: () => onLeaving(false),
  });
  const busy = back.isPending || remove.isPending || remove.isSuccess;
  return (
    <div className="flex w-full max-w-[680px] flex-col gap-2 max-xl:mx-auto">
      <div className="flex flex-col gap-2.5 rounded-[14px] bg-card px-3.5 py-3">
        <p className="flex items-center gap-2">
          <StatusChip kind="waiting">{ARCHIVED_CREWS_WORD.on(dayWords(new Date(crew.archived_at)))}</StatusChip>
          <span className="type-sub text-quiet">{ARCHIVED_CREWS_WORD.readOnly}</span>
        </p>
        {manage && (
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => back.mutate()}>{ARCHIVED_CREWS_WORD.bringBack}</Button>
            <Button kind="danger" disabled={busy} onClick={() => ask(true)}>{ARCHIVED_CREWS_WORD.delete}</Button>
          </div>
        )}
      </div>
      {manage && asking && (has.data || has.error) && (
        <ConfirmCard question={ARCHIVED_CREWS_WORD.deleteAsk(crew.name)} line={CREW_SETTINGS_WORD.deleteLine(has.data?.games ?? 0, has.data?.on ?? 0)} action={CREW_SETTINGS_WORD.deleteDo} problem={problemOf(remove.error, CREW_SETTINGS_WORD.notDeleted)} busy={busy} onConfirm={() => remove.mutate()} onCancel={() => ask(false)} />
      )}
    </div>
  );
}

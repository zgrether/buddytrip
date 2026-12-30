"use client";

import { useMutation } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";
import { Button, TextButton } from "@/components/parts/Button";
import { ConfirmCard } from "@/components/parts/ConfirmCard";
import { CrewRow } from "@/components/parts/CrewRow";
import { HeaderBand } from "@/components/parts/HeaderBand";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { useAuthUser } from "@/lib/auth-context";
import { showToast } from "@/lib/toast";
import { trpc } from "@/lib/trpc-client";
import { ARCHIVED_CREWS_WORD, CREW_REFUSAL_WORD, dayWords, SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { crewPath, CREWS } from "./paths";
import { TabScreen } from "./TabScreen";

/** How long a deleted crew can be restored (`private.crew_is_gone`). */
const RESTORE_DAYS = 30;
function restoreUntil(deletedAt: string): Date {
  const day = new Date(deletedAt);
  day.setDate(day.getDate() + RESTORE_DAYS);
  return day;
}

/** Archived crews, at /crews/archived: the archived ones, and for an admin the deleted ones they can restore. */
export function ArchivedCrews() {
  const user = useAuthUser();
  const { data, error, refetch } = trpc.crewPage.archived.useQuery(undefined, { enabled: !!user, staleTime: 0 });
  return (
    <TabScreen tab="crews" band={<HeaderBand title={ARCHIVED_CREWS_WORD.title} back={CREWS} />}>
      <div className="flex w-full max-w-[576px] flex-col gap-4 max-xl:mx-auto">
        {error && !data && (
          <div className="flex flex-col items-start gap-3 px-1">
            <p className="type-body">{ARCHIVED_CREWS_WORD.failed}</p>
            <Button kind="outline" onClick={() => void refetch()}>{SHEET_WORD.tryAgain}</Button>
          </div>
        )}
        {data && !data.archived.length && !data.deleted.length && <p className="px-1 type-sub text-quiet">{ARCHIVED_CREWS_WORD.none}</p>}
        {!!data?.archived.length && (
          <section className="flex flex-col gap-1.5">
            <SectionLabel>{ARCHIVED_CREWS_WORD.archived(data.archived.length)}</SectionLabel>
            <ul className="flex flex-col gap-2">
              {data.archived.map((c) => <li key={c.id}><CrewRow href={crewPath(c.id)} name={c.name} color="ended" mark={c.mark} line={ARCHIVED_CREWS_WORD.line(dayWords(new Date(c.at)), c.games)} /></li>)}
            </ul>
          </section>
        )}
        {!!data?.deleted.length && (
          <section className="flex flex-col gap-1.5">
            <SectionLabel>{ARCHIVED_CREWS_WORD.deleted(data.deleted.length)}</SectionLabel>
            <ul className="flex flex-col gap-2">
              {data.deleted.map((c) => <Deleted key={c.id} crew={c} />)}
            </ul>
          </section>
        )}
      </div>
    </TabScreen>
  );
}

function Deleted({ crew }: { crew: inferRouterOutputs<AppRouter>["crewPage"]["archived"]["deleted"][number] }) {
  const utils = trpc.useUtils();
  const [asking, ask] = useState(false);
  const read = () => Promise.all([utils.crewPage.archived.invalidate(), utils.crewPage.list.invalidate(), utils.crews.mine.invalidate()]);
  const restore = useMutation({
    mutationFn: () => utils.client.crews.restore.mutate({ crewId: crew.id }),
    // Said here: another admin may have deleted everything a moment ago, and then the row goes too.
    meta: { suppressErrorToast: true },
    onSuccess: () => showToast(ARCHIVED_CREWS_WORD.restored(crew.name), "info"),
    onError: (e) => showToast((e as { data?: { code?: string } }).data?.code === "FORBIDDEN" ? CREW_REFUSAL_WORD.crew_gone : e.message || SHEET_WORD.tryAgain),
    onSettled: read,
  });
  const deleteNow = useMutation({ mutationFn: () => utils.client.crews.deleteNow.mutate({ crewId: crew.id }), meta: { suppressErrorToast: true }, onSuccess: read });
  const busy = restore.isPending || deleteNow.isPending;
  return (
    <li className="flex flex-col gap-2">
      <CrewRow
        name={crew.name} color="ended" mark={crew.mark} line={ARCHIVED_CREWS_WORD.deletedLine(dayWords(new Date(crew.at)), dayWords(restoreUntil(crew.at)))}
        actions={
          <>
            <TextButton danger disabled={busy} aria-expanded={asking} onClick={() => ask(true)}>{ARCHIVED_CREWS_WORD.deleteNow}</TextButton>
            <Button kind="outline" disabled={busy} onClick={() => restore.mutate()}>{ARCHIVED_CREWS_WORD.restore}</Button>
          </>
        }
      />
      {asking && <ConfirmCard question={ARCHIVED_CREWS_WORD.deleteNowAsk(crew.name)} line={ARCHIVED_CREWS_WORD.deleteNowLine} action={ARCHIVED_CREWS_WORD.deleteNowDo} problem={deleteNow.error?.message} busy={busy || deleteNow.isSuccess} onConfirm={() => deleteNow.mutate()} onCancel={() => ask(false)} />}
    </li>
  );
}

"use client";

import Link from "next/link";
import { Button } from "@/components/parts/Button";
import { CrewRow } from "@/components/parts/CrewRow";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { showOverlay, useOverlay } from "@/hooks/useOverlay";
import { useWaitingInvites } from "@/hooks/useWaitingInvites";
import { useAuthUser } from "@/lib/auth-context";
import { trpc } from "@/lib/trpc-client";
import { ARCHIVED_CREWS_WORD, CREWS_WORD, SHEET_WORD } from "@/lib/vocabulary";
import { InvitedCards } from "./InvitedCards";
import { NewCrew } from "./NewCrew";
import { CREW_NEW, crewPath, CREWS_ARCHIVED } from "./paths";
import { TabScreen } from "./TabScreen";

/** The Crews tab, at /crews: mine, the one last played in first. */
export function CrewsScreen() {
  const user = useAuthUser();
  const { open } = useOverlay();
  // Read whenever it's opened. After that, only a crew that's ended or comes back reads it again.
  const { data, error, refetch } = trpc.crewPage.list.useQuery(undefined, { enabled: !!user, staleTime: 0 });
  const invites = useWaitingInvites(true).data;
  const add = <Button kind="add" size="full" aria-haspopup="dialog" onClick={() => showOverlay(CREW_NEW)}>+ {CREWS_WORD.newCrew}</Button>;
  const crews = data?.crews;
  const archived = !!data?.archived && <Link href={CREWS_ARCHIVED} className="flex min-h-11 items-center self-center px-4 type-chip text-pen-text">{ARCHIVED_CREWS_WORD.link(data.archived)}</Link>;
  return (
    <TabScreen tab="crews">
      {!!invites?.length && <InvitedCards invites={invites} />}
      {error && !crews && (
        <div className="flex flex-col items-start gap-3 px-1 pt-2">
          <p className="type-body">{CREWS_WORD.failed}</p>
          <Button kind="outline" onClick={() => void refetch()}>{SHEET_WORD.tryAgain}</Button>
        </div>
      )}
      {crews?.length === 0 && (
        <div className="flex w-full max-w-[680px] flex-col gap-4 px-1 pt-2.5 max-xl:mx-auto">
          <div className="flex flex-col gap-1">
            <h1 className="type-sheet-title">{data?.archived ? CREWS_WORD.noneNow : CREWS_WORD.none}</h1>
            <p className="type-body text-quiet">{CREWS_WORD.noneLine}</p>
          </div>
          {add}
          {archived}
        </div>
      )}
      {!!crews?.length && (
        <section className="flex w-full max-w-[680px] flex-col gap-1.5 max-xl:mx-auto">
          <div className="px-1"><SectionLabel>{CREWS_WORD.yours(crews.length)}</SectionLabel></div>
          <ul className="grid gap-2 xl:grid-cols-2">
            {crews.map((c) => (
              <li key={c.id} className="min-w-0"><CrewRow href={crewPath(c.id)} name={c.name} color={c.color} mark={c.mark} waiting={c.waiting} line={CREWS_WORD.line(c.others, c.people, c.playedAt ? new Date(c.playedAt) : null)} /></li>
            ))}
          </ul>
          <div className="grid pt-2.5 xl:grid-cols-2 xl:gap-2">{add}</div>
          {archived}
        </section>
      )}
      {open?.startsWith(CREW_NEW) && <NewCrew open={open} />}
    </TabScreen>
  );
}

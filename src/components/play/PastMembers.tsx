"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CrewPageHeader } from "@/components/parts/CrewHeader";
import { MemberList, MemberRow } from "@/components/parts/MemberRow";
import { goUp } from "@/hooks/goUp";
import { useLiveCrew } from "@/hooks/useLive";
import { useOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD, MEMBERS_WORD } from "@/lib/vocabulary";
import { BackSheet, pastLine, type Past } from "./AddSheets";
import { Failed } from "./Failed";
import { Column, More, type Crew } from "./Members";
import { isGone, NoCrew } from "./NoCrew";
import { crewMembersPath } from "./paths";
import { TabScreen } from "./TabScreen";

const NO_GAMES: readonly string[] = [];

/** From the end of Members, for its admins, at /crews/[crewId]/members/past. */
export function PastMembers({ crewId }: { crewId: string }) {
  const user = useAuthUser();
  const router = useRouter();
  const back = crewMembersPath(crewId);
  const crew = trpc.crews.get.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, retry: (n, e) => !isTerminalRefusal(e) && n < 2 });
  useLiveCrew(crew.data?.id, NO_GAMES);
  const gone = isGone(crew);
  // Only an admin has it, and nobody is invited back to an archived crew.
  const shut = !gone && !!crew.data && (crew.data.access !== "manage" || !!crew.data.archived_at);
  useEffect(() => {
    if (shut) goUp(router, back);
  }, [shut, router, back]);

  if (gone) return <NoCrew crew={crew} />;
  if (!crew.data || shut) return <TabScreen tab="crews" band={<div className="h-[72px] shrink-0 xl:h-[68px] bg-raised" />}>{null}</TabScreen>;
  return (
    <TabScreen tab="crews" band={<CrewPageHeader crew={crew.data} page={MEMBERS_WORD.past} back={back} />}>
      <PastList crew={crew.data} />
    </TabScreen>
  );
}

/** It counts games, so it isn't live: read when it's opened, and after a change made here. */
function PastList({ crew }: { crew: Crew }) {
  const { open, show, close } = useOverlay();
  const list = trpc.people.past.useInfiniteQuery({ crewId: crew.id }, { staleTime: 0, getNextPageParam: (last) => last.nextCursor });
  /** Whoever was tapped. Once they're invited they aren't in the list, and their sheet still has their link. */
  const [tapped, tap] = useState<Past | null>(null);
  if (!list.data) return <Column>{list.error ? <Failed onRetry={() => void list.refetch()} /> : <p className="px-1 type-sub text-quiet">{CREWS_WORD.loading}</p>}</Column>;
  const people = list.data.pages.flatMap((p) => p.people);
  const opened = open && (tapped?.id === open ? tapped : people.find((p) => p.id === open));
  return (
    <Column>
      {people.length ? (
        <MemberList>
          {people.map((p) => (
            <li key={p.id}>
              <MemberRow face={{ id: p.id, name: p.name }} line={pastLine(p)} onOpen={() => {
                tap(p);
                show(p.id);
              }} />
            </li>
          ))}
        </MemberList>
      ) : <p className="px-1 type-sub text-quiet">{MEMBERS_WORD.noPast}</p>}
      <More list={list} />
      {opened && <BackSheet key={opened.id} crew={crew} person={opened} onClose={close} />}
    </Column>
  );
}

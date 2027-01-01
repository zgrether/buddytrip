"use client";

import { useState } from "react";
import { CrewPageHeader } from "@/components/parts/CrewHeader";
import { useLiveCrew } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { isTerminalRefusal } from "@/lib/terminalRefusal";
import { trpc } from "@/lib/trpc-client";
import { MEMBERS_WORD } from "@/lib/vocabulary";
import { Members } from "./Members";
import { isGone, NoCrew } from "./NoCrew";
import { crewTabLeft } from "./openedFrom";
import { crewPath } from "./paths";
import { TabScreen } from "./TabScreen";

const NO_GAMES: readonly string[] = [];

/** Behind the faces on a crew's page, at /crews/[crewId]/members. What is on it is `Members`, which P4-06 can put in a panel. */
export function CrewMembers({ crewId }: { crewId: string }) {
  const user = useAuthUser();
  const crew = trpc.crews.get.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, retry: (n, e) => !isTerminalRefusal(e) && n < 2 });
  useLiveCrew(crew.data?.id, NO_GAMES);
  /** I've just left, and am on the way to Crews. */
  const [leaving, leave] = useState(false);
  const [back] = useState(() => crewPath(crewId, crewTabLeft(crewId)));

  if (!leaving && isGone(crew)) return <NoCrew crew={crew} />;
  if (!crew.data) return <TabScreen tab="crews" band={<div className="h-[72px] shrink-0 xl:h-[68px] bg-raised" />}>{null}</TabScreen>;
  return (
    <TabScreen tab="crews" band={<CrewPageHeader crew={crew.data.archived_at ? { ...crew.data, color: "ended" } : crew.data} page={MEMBERS_WORD.title} back={back} />}>
      <Members crew={crew.data} onLeaving={leave} />
    </TabScreen>
  );
}

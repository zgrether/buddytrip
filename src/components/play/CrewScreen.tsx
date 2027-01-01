"use client";

import { usePathname } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { BottomBar } from "@/components/parts/NavBars";
import { Button } from "@/components/parts/Button";
import { CrewHeader } from "@/components/parts/CrewHeader";
import { FolderTabs } from "@/components/parts/FolderTabs";
import { QuietCard } from "@/components/parts/QuietCard";
import { useOverlay } from "@/hooks/useOverlay";
import { useLiveCrew } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { phoneChanges, watchPhone } from "@/lib/entrySaver";
import { withPhone } from "@/lib/home";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD } from "@/lib/vocabulary";
import { ArchivedCard } from "./ArchivedCard";
import { CurrentGame, playable, useOpenGame } from "./CurrentGame";
import { CrewHistory } from "./CrewHistory";
import { CrewWelcome } from "./CrewWelcome";
import { CrewStats } from "./CrewStats";
import { Failed } from "./Failed";
import { openStart } from "./lastCrew";
import { isGone, NoCrew } from "./NoCrew";
import { leaveCrewTab, openedFrom } from "./openedFrom";
import { CREW_TABS, crewAt, crewPath, CREW_WELCOME, CREWS, CREWS_ARCHIVED, crewMembersPath, crewSettingsPath, type CrewTab } from "./paths";

const PANEL = "crew-panel";

/** A crew's page, at /crews/[crewId] and a tab of it further in. */
export function CrewScreen({ crewId }: { crewId: string }) {
  const user = useAuthUser();
  const asked = crewAt(usePathname())?.tab ?? "current";
  /** Deleted from here, and on the way to Archived crews. */
  const [leaving, leave] = useState(false);
  const { open } = useOverlay();
  const page = useRef<HTMLElement>(null);
  const crew = trpc.crews.get.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, retry: (n, e) => e.data?.code !== "FORBIDDEN" && n < 2 });
  // Never an old copy: a game just finished has moved.
  const current = trpc.crewPage.current.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, staleTime: 0 });
  // This phone's own scores show at once, saved yet or not.
  useSyncExternalStore(watchPhone, phoneChanges, () => 0);
  const games = current.data?.current.filter(playable).map((g) => (user ? withPhone(g, user.id) : g));
  useLiveCrew(crew.data?.id, games?.map((g) => g.id) ?? []);

  if (!leaving && isGone(crew)) return <NoCrew crew={crew} />;
  const archivedAt = crew.data?.archived_at;
  // An archived crew has nothing on, unless a game was when it was archived.
  const tabs = CREW_TABS.filter((t) => t !== "current" || !archivedAt || !!games?.length);
  const tab = tabs.includes(asked) || (archivedAt && !games && !current.error) ? asked : tabs[0];
  // The address changes and nothing is asked of the server for it: every tab is this same page.
  const pick = (to: CrewTab) => {
    window.history.replaceState(null, "", crewPath(crewId, to));
    page.current?.scrollTo(0, 0);
  };
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      {crew.data ? (
        <CrewHeader
          crew={archivedAt ? { ...crew.data, color: "ended" } : crew.data} people={{ ...crew.data.people, waiting: archivedAt ? 0 : crew.data.people.waiting }} members={crewMembersPath(crewId)} back={archivedAt ? CREWS_ARCHIVED : CREWS}
          settings={crew.data.access === "manage" && !archivedAt ? crewSettingsPath(crewId) : undefined} onLeave={() => leaveCrewTab(crewId, tab)}
          tabs={<FolderTabs label={crew.data.name} idFor={PANEL} tabs={tabs.map((id) => ({ id, name: CREWS_WORD.tabs[id] }))} on={tab} onPick={pick} />}
        />
      ) : <div className="h-[117px] shrink-0 xl:h-[125px] bg-raised" />}
      <main ref={page} className="min-h-0 flex-1 overflow-y-auto p-3 pb-12 xl:px-10 xl:pt-7">
        {crew.data && archivedAt && <div className="mb-4"><ArchivedCard crew={{ ...crew.data, archived_at: archivedAt }} manage={crew.data.access === "manage"} onLeaving={leave} /></div>}
        <div id={PANEL} role="tabpanel" aria-label={CREWS_WORD.tabs[tab]} className="flex flex-col gap-4">
          {tab === "current" && <Current crewId={crewId} games={games} failed={!!current.error} onRetry={() => void current.refetch()} page={page} />}
          {tab === "stats" && crew.data && <CrewStats crewId={crewId} />}
          {tab === "history" && crew.data && <CrewHistory crewId={crewId} people={crew.data.people} page={page} />}
        </div>
      </main>
      <BottomBar on="crews" starts={!archivedAt} />
      {open === CREW_WELCOME && crew.data && !archivedAt && <CrewWelcome crew={crew.data} faces={crew.data.people.faces} />}
    </div>
  );
}

function Current({ crewId, games, failed, onRetry, page }: { crewId: string; games?: Parameters<typeof CurrentGame>[0]["game"][]; failed: boolean; onRetry: () => void; page: RefObject<HTMLElement | null> }) {
  const opens = useOpenGame((id) => openedFrom(id, { page: crewPath(crewId), choice: null, top: page.current?.scrollTop ?? 0 }));
  if (!games) return failed ? <Failed onRetry={onRetry} /> : null;
  if (games.length) {
    return (
      <div className="grid w-full max-w-[852px] gap-2.5 max-xl:mx-auto max-xl:max-w-[680px] xl:grid-cols-2 xl:gap-3">
        {games.map((g) => <CurrentGame key={g.id} inCrew game={g} {...opens(g)} />)}
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-[680px] flex-col gap-3 max-xl:mx-auto">
      <QuietCard title={CREWS_WORD.quiet} line={CREWS_WORD.quietLine} />
      <Button kind="add" size="full" aria-haspopup="dialog" onClick={openStart}>+ {CREWS_WORD.keepScore}</Button>
    </div>
  );
}

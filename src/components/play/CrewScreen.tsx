"use client";

import { usePathname } from "next/navigation";
import { useRef, useSyncExternalStore, type RefObject } from "react";
import { BottomBar } from "@/components/parts/NavBars";
import { Button, buttonLook } from "@/components/parts/Button";
import { CrewHeader } from "@/components/parts/CrewHeader";
import { FolderTabs } from "@/components/parts/FolderTabs";
import { QuietCard } from "@/components/parts/QuietCard";
import Link from "next/link";
import { useLiveCrew } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { phoneChanges, watchPhone } from "@/lib/entrySaver";
import { withPhone } from "@/lib/home";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD } from "@/lib/vocabulary";
import { CurrentGame, playable, useOpenGame } from "./CurrentGame";
import { CrewHistory } from "./CrewHistory";
import { CrewStats } from "./CrewStats";
import { Failed } from "./Failed";
import { openStart } from "./lastCrew";
import { openedFrom } from "./openedFrom";
import { CREW_TABS, crewAt, crewPath, CREWS, type CrewTab } from "./paths";
import { TabScreen } from "./TabScreen";

const PANEL = "crew-panel";

/** A crew's page, at /crews/[crewId] and a tab of it further in. */
export function CrewScreen({ crewId }: { crewId: string }) {
  const user = useAuthUser();
  const tab = crewAt(usePathname())?.tab ?? "current";
  const page = useRef<HTMLElement>(null);
  const crew = trpc.crews.get.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, retry: (n, e) => e.data?.code !== "FORBIDDEN" && n < 2 });
  // Never an old copy: a game just finished has moved.
  const current = trpc.crewPage.current.useQuery({ crewId }, { ...LIVE_QUERY, enabled: !!user, staleTime: 0 });
  // This phone's own scores show at once, saved yet or not.
  useSyncExternalStore(watchPhone, phoneChanges, () => 0);
  const games = current.data?.current.filter(playable).map((g) => (user ? withPhone(g, user.id) : g));
  useLiveCrew(crew.data?.id, games?.map((g) => g.id) ?? []);

  if (crew.error && (!crew.data || crew.error.data?.code === "FORBIDDEN")) return <NoCrew gone={crew.error.data?.code === "FORBIDDEN"} onRetry={() => void crew.refetch()} />;
  // The address changes and nothing is asked of the server for it: every tab is this same page.
  const pick = (to: CrewTab) => {
    window.history.replaceState(null, "", crewPath(crewId, to));
    page.current?.scrollTo(0, 0);
  };
  return (
    <div className="flex h-dvh flex-col bg-page text-ink">
      {crew.data ? (
        <CrewHeader
          crew={crew.data} people={crew.data.people} back={CREWS}
          tabs={<FolderTabs label={crew.data.name} idFor={PANEL} tabs={CREW_TABS.map((id) => ({ id, name: CREWS_WORD.tabs[id] }))} on={tab} onPick={pick} />}
        />
      ) : <div className="h-[125px] shrink-0 bg-raised" />}
      <main ref={page} className="min-h-0 flex-1 overflow-y-auto p-3 pb-12 xl:px-10 xl:pt-7">
        <div id={PANEL} role="tabpanel" aria-label={CREWS_WORD.tabs[tab]} className="flex flex-col gap-4">
          {tab === "current" && <Current crewId={crewId} games={games} failed={!!current.error} onRetry={() => void current.refetch()} page={page} />}
          {tab === "stats" && crew.data && <CrewStats crewId={crewId} />}
          {tab === "history" && crew.data && <CrewHistory crewId={crewId} people={crew.data.people} page={page} />}
        </div>
      </main>
      <BottomBar on="crews" />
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

/** Not one of theirs, or it couldn't be read. */
const NoCrew = ({ gone, onRetry }: { gone: boolean; onRetry: () => void }) => (
  <TabScreen tab="crews">
    {gone ? (
      <div className="flex flex-col items-start gap-3 px-1 pt-2">
        <div className="flex flex-col gap-1">
          <h1 className="type-sheet-title">{CREWS_WORD.gone}</h1>
          <p className="type-body text-quiet">{CREWS_WORD.goneLine}</p>
        </div>
        <Link replace href={CREWS} className={buttonLook("outline")}>{CREWS_WORD.toCrews}</Link>
      </div>
    ) : <Failed onRetry={onRetry} />}
  </TabScreen>
);

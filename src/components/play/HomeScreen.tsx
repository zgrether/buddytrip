"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/parts/Button";
import { GameRow, RecentRow } from "@/components/parts/GameRow";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { StandingsLine } from "@/components/parts/StandingsLine";
import { showOverlay } from "@/hooks/useOverlay";
import { useLiveHome } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { phoneChanges, watchPhone } from "@/lib/entrySaver";
import { artOf, titleOf } from "@/lib/gameArt";
import { isGolf } from "@/lib/golf";
import { standingsOf, withPhone, type HomeItem } from "@/lib/home";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { trpc } from "@/lib/trpc-client";
import { dayWords, HOME_WORD, nameList, SHEET_WORD } from "@/lib/vocabulary";
import { GameFrame } from "./GameFrame";
import { openedFromHome } from "./openedFrom";
import { gamePath, START, YOUR_GAMES } from "./paths";
import { TabScreen } from "./TabScreen";

/** How long a game read on a press waits to be opened. */
const PRESS_MS = 3000;
const COLUMN = "flex w-full max-w-[680px] flex-col gap-1.5 max-xl:mx-auto";
/** Today where the reader is, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA");
/** What has a screen so far. */
const playable = (i: HomeItem) => i.kind === "game" && (!!i.sheet || isGolf(i));
const nameOf = (i: HomeItem) => titleOf({ ...i, name: i.title });

/** A live game's standings, and who's in it until there are any. */
function lineOf(item: HomeItem) {
  const standings = item.state === "active" && item.game && standingsOf(item);
  return standings ? <StandingsLine {...standings} /> : nameList(item.game?.players.map((p) => p.name) ?? []);
}

/** Home, at /: what's on, and the last few games. */
export function HomeScreen() {
  const user = useAuthUser();
  // Never an old copy: a game just finished has moved.
  const { data, error, refetch } = trpc.home.get.useQuery({ today: today() }, { ...LIVE_QUERY, enabled: !!user, staleTime: 0 });
  // This phone's own scores show at once, saved yet or not.
  useSyncExternalStore(watchPhone, phoneChanges, () => 0);
  const current = (data?.current.filter(playable) ?? []).map((g) => (user ? withPhone(g, user.id) : g));
  useLiveHome(user?.id, current.map((g) => g.id));
  const recent = data?.recent.filter(playable) ?? [];
  const utils = trpc.useUtils();
  // The game starts loading as the finger goes down, and is asked for once however often that happens.
  const opens = (gameId: string) => ({
    onPress: () => void utils.play.get.prefetch({ gameId }, { staleTime: PRESS_MS, gcTime: PRESS_MS }),
    onOpen: () => {
      openedFromHome();
      open(gameId);
    },
  });
  const [opening, open] = useState<string | null>(null);
  const game = opening && [...current, ...recent].find((g) => g.id === opening);
  if (game) return <GameFrame gameId={game.id} known={game} onBack={() => open(null)} />;
  return (
    <TabScreen tab="home">
      {error && !data && (
        <div className="flex flex-col items-start gap-3 px-1 pt-2">
          <p className="type-body">{HOME_WORD.failed}</p>
          <Button kind="outline" onClick={() => void refetch()}>{SHEET_WORD.tryAgain}</Button>
        </div>
      )}
      {data && (
        <section className={COLUMN}>
          <div className="px-1"><SectionLabel>{HOME_WORD.current}</SectionLabel></div>
          {current.map((g) => (
            <GameRow key={g.id} href={gamePath(g.id)} art={artOf(g)} name={nameOf(g)} live={g.state === "active"} line={lineOf(g)} crew={g.crew?.color} crewName={g.crew?.name} {...opens(g.id)} />
          ))}
          {!current.length && (
            <>
              <p className="px-1 type-sub text-quiet">{HOME_WORD.quiet}</p>
              <Button kind="add" size="full" aria-haspopup="dialog" className="mt-2.5" onClick={() => showOverlay(START)}>+ {HOME_WORD.keepScore}</Button>
            </>
          )}
        </section>
      )}
      {recent.length > 0 && (
        <section className={COLUMN}>
          <div className="flex items-end justify-between px-1">
            <SectionLabel>{HOME_WORD.recent}</SectionLabel>
            {data?.more && <Link href={YOUR_GAMES} className="-my-3 flex min-h-11 items-center type-chip text-pen-text">{HOME_WORD.all}</Link>}
          </div>
          <ul>
            {recent.map((g) => (
              <li key={g.id} className="group"><RecentRow href={gamePath(g.id)} art={artOf(g)} name={nameOf(g)} crew={g.crew?.name} day={dayWords(new Date(g.at))} {...opens(g.id)} /></li>
            ))}
          </ul>
        </section>
      )}
    </TabScreen>
  );
}

"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/parts/Button";
import { RecentRow } from "@/components/parts/GameRow";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { useLiveHome } from "@/hooks/useLive";
import { useAuthUser } from "@/lib/auth-context";
import { phoneChanges, watchPhone } from "@/lib/entrySaver";
import { artOf } from "@/lib/gameArt";
import { withPhone } from "@/lib/home";
import { LIVE_QUERY } from "@/lib/queryConfig";
import { trpc } from "@/lib/trpc-client";
import { dayWords, HOME_WORD, SHEET_WORD } from "@/lib/vocabulary";
import { CurrentGame, nameOf, playable, useOpenGame } from "./CurrentGame";
import { openedFromHome } from "./openedFrom";
import { openStart } from "./lastCrew";
import { gamePath, YOUR_GAMES } from "./paths";
import { TabScreen } from "./TabScreen";

const COLUMN = "flex w-full max-w-[680px] flex-col gap-1.5 max-xl:mx-auto";
/** Today where the reader is, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA");
/** Home, at /: what's on, and the last few games. */
export function HomeScreen() {
  const user = useAuthUser();
  // Never an old copy: a game just finished has moved.
  const { data, error, refetch } = trpc.home.get.useQuery({ today: today() }, { ...LIVE_QUERY, enabled: !!user, staleTime: 0 });
  // This phone's own scores show at once, saved yet or not.
  useSyncExternalStore(watchPhone, phoneChanges, () => 0);
  const current = (data?.current.filter(playable) ?? []).map((g) => (user ? withPhone(g, user.id) : g));
  const recent = data?.recent.filter(playable) ?? [];
  useLiveHome(user?.id, current.map((g) => g.id), recent.map((g) => g.id));
  const opens = useOpenGame(openedFromHome);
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
            <CurrentGame key={g.id} game={g} {...opens(g)} />
          ))}
          {!current.length && (
            <>
              <p className="px-1 type-sub text-quiet">{HOME_WORD.quiet}</p>
              <Button kind="add" size="full" aria-haspopup="dialog" className="mt-2.5" onClick={openStart}>+ {HOME_WORD.keepScore}</Button>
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
              <li key={g.id} className="group"><RecentRow href={gamePath(g.id)} art={artOf(g)} name={nameOf(g)} crew={g.crew?.name} day={dayWords(new Date(g.at))} inReview={!!g.game?.correctionsOpen} {...opens(g)} /></li>
            ))}
          </ul>
        </section>
      )}
    </TabScreen>
  );
}

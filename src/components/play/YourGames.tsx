"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { FinishedRow } from "@/components/parts/GameRow";
import { HeaderBand } from "@/components/parts/HeaderBand";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { useAuthUser } from "@/lib/auth-context";
import { artOf, titleOf } from "@/lib/gameArt";
import { isGolf, type GolfFormat } from "@/lib/golf";
import { byMonth, NO_CREW, type FinishedGame } from "@/lib/home";
import { trpc } from "@/lib/trpc-client";
import { dayWords, HOME_WORD, SHEET_WORD, YOUR_GAMES_WORD } from "@/lib/vocabulary";
import { rememberGolf } from "./golfSeen";
import { PRESS_MS } from "./CurrentGame";
import { forgetPlace, openedFrom, placeLeft } from "./openedFrom";
import { gamePath, YOU, YOUR_GAMES } from "./paths";
import { TabScreen } from "./TabScreen";

/** Your games, at /you/games: every finished one, the newest first. */
export function YourGames() {
  const user = useAuthUser();
  const utils = trpc.useUtils();
  const [crew, setCrew] = useState(() => placeLeft(YOUR_GAMES)?.choice ?? null);
  const page = useRef<HTMLElement>(null);
  const filters = trpc.home.finishedIn.useQuery(undefined, { enabled: !!user });
  const list = trpc.home.finished.useInfiniteQuery({ crew }, { enabled: !!user, staleTime: 0, getNextPageParam: (last) => last.nextCursor });
  // Never an old copy: a game just finished belongs at the top.
  const games = list.data?.pages.flatMap((p) => p.games);
  const ready = !!games;
  useLayoutEffect(() => {
    if (!ready) return;
    page.current?.scrollTo(0, placeLeft(YOUR_GAMES)?.top ?? 0);
    forgetPlace();
  }, [ready]);

  const choices = [...(filters.data?.crews ?? []), ...(filters.data?.loose ? [{ id: NO_CREW, name: YOUR_GAMES_WORD.noCrew }] : [])];
  const open = (g: FinishedGame) => {
    openedFrom(g.id, { page: YOUR_GAMES, choice: crew, top: page.current?.scrollTop ?? 0 });
    if (isGolf(g)) rememberGolf({ gameId: g.id, format: g.gameTypeId as GolfFormat, finished: true });
  };
  return (
    <TabScreen ref={page} tab="you" band={<HeaderBand title={YOUR_GAMES_WORD.title} back={YOU} />}>
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
        {choices.length > 1 && (
          <div role="radiogroup" aria-label={YOUR_GAMES_WORD.filter} className="flex flex-wrap gap-1.5">
            {[{ id: null, name: YOUR_GAMES_WORD.all }, ...choices].map((c) => <Choice key={c.id} label={c.name} on={c.id === crew} onPick={() => setCrew(c.id)} />)}
          </div>
        )}
        {list.error && !games && (
          <div className="flex flex-col items-start gap-3 px-1">
            <p className="type-body">{HOME_WORD.failed}</p>
            <Button kind="outline" onClick={() => void list.refetch()}>{SHEET_WORD.tryAgain}</Button>
          </div>
        )}
        {games?.length === 0 && <p className="px-1 type-sub text-quiet">{YOUR_GAMES_WORD.empty}</p>}
        {byMonth(games ?? [], (at) => YOUR_GAMES_WORD.month(at)).map(({ month, games }) => (
          <section key={month} className="flex flex-col gap-2">
            <div className="px-1"><SectionLabel>{month}</SectionLabel></div>
            <ul className="overflow-hidden rounded-[14px] border-[1.5px] border-line bg-card">
              {games.map((g) => (
                <li key={g.id} className="border-b border-line last:border-b-0">
                  <FinishedRow
                    href={gamePath(g.id)} art={artOf(g)} name={titleOf({ ...g, name: g.title })} line={YOUR_GAMES_WORD.line(g)} day={dayWords(new Date(g.at), new Date(g.at))} inReview={g.correctionsOpen}
                    onPress={() => void utils.play.get.prefetch({ gameId: g.id }, { staleTime: PRESS_MS, gcTime: PRESS_MS })}
                    onOpen={() => open(g)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
        {list.hasNextPage && (
          <Button kind="outline" size="full" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {list.isFetchingNextPage ? YOUR_GAMES_WORD.loading : list.isFetchNextPageError ? SHEET_WORD.tryAgain : YOUR_GAMES_WORD.more}
          </Button>
        )}
      </div>
    </TabScreen>
  );
}

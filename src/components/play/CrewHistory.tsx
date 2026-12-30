"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { Button } from "@/components/parts/Button";
import { Choice } from "@/components/parts/Choice";
import { RecentRow } from "@/components/parts/GameRow";
import { ResultColumns } from "@/components/parts/ResultColumns";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { COLUMNS, inColumns, rowLine, spokenLine, type CrewGame } from "@/lib/crewHistory";
import { artOf, titleOf } from "@/lib/gameArt";
import { isGolf, type GolfFormat } from "@/lib/golf";
import { trpc } from "@/lib/trpc-client";
import { CREWS_WORD, dayWords, SHEET_WORD } from "@/lib/vocabulary";
import { PRESS_MS } from "./CurrentGame";
import { Failed } from "./Failed";
import { rememberGolf } from "./golfSeen";
import { forgetPlace, openedFrom, placeLeft } from "./openedFrom";
import { crewPath, gamePath } from "./paths";

const ALL = "all";

/** A crew's finished games, the newest first. It begins on the ones I played in. */
export function CrewHistory({ crewId, people, page }: { crewId: string; people: { count: number; faces: { id: string; name: string }[] }; page: RefObject<HTMLElement | null> }) {
  const utils = trpc.useUtils();
  const here = crewPath(crewId, "history");
  const [mine, setMine] = useState(() => placeLeft(here)?.choice !== ALL);
  const list = trpc.crewPage.history.useInfiniteQuery({ crewId, mine }, { staleTime: 0, getNextPageParam: (last) => last.nextCursor });
  const games = list.data?.pages.flatMap((p) => p.games);
  const ready = !!games;
  useLayoutEffect(() => {
    if (!ready) return;
    const left = placeLeft(here);
    if (left) page.current?.scrollTo(0, left.top);
    forgetPlace();
  }, [ready, here, page]);

  const nameOf = (g: CrewGame) => titleOf({ ...g, name: g.title });
  const opens = (g: CrewGame) => ({
    href: gamePath(g.id),
    onPress: () => void utils.play.get.prefetch({ gameId: g.id }, { staleTime: PRESS_MS, gcTime: PRESS_MS }),
    onOpen: () => {
      openedFrom(g.id, { page: here, choice: mine ? null : ALL, top: page.current?.scrollTop ?? 0 });
      if (isGolf(g)) rememberGolf({ gameId: g.id, format: g.gameTypeId as GolfFormat, finished: true });
    },
  });
  return (
    <section className="flex w-full max-w-[680px] flex-col gap-1.5 max-xl:mx-auto">
      <div className="flex items-center justify-between px-1">
        <SectionLabel>{CREWS_WORD.games}</SectionLabel>
        <div role="radiogroup" aria-label={CREWS_WORD.which} className="flex gap-1.5">
          <Choice label={CREWS_WORD.mine} on={mine} onPick={() => setMine(true)} />
          <Choice label={CREWS_WORD.all} on={!mine} onPick={() => setMine(false)} />
        </div>
      </div>
      {list.error && !games && <Failed onRetry={() => void list.refetch()} />}
      {games?.length === 0 && <p className="px-1 type-sub text-quiet">{mine ? CREWS_WORD.noneOfMine : CREWS_WORD.noHistory}</p>}
      {!!games?.length && (people.count <= COLUMNS ? (
        <ResultColumns people={people.faces} rows={games.map((g) => ({ id: g.id, name: nameOf(g), ...inColumns(g, people.faces), inReview: g.correctionsOpen, says: `${nameOf(g)}, ${dayWords(new Date(g.at))}: ${spokenLine(g)}`, ...opens(g) }))} />
      ) : (
        <ul className="overflow-hidden rounded-[14px] bg-card py-0.5">
          {games.map((g) => (
            <li key={g.id} className="group"><RecentRow art={artOf(g)} name={[nameOf(g), g.course].filter(Boolean).join(" \u00b7 ")} crew={rowLine(g)} day={dayWords(new Date(g.at))} inReview={g.correctionsOpen} {...opens(g)} /></li>
          ))}
        </ul>
      ))}
      {list.hasNextPage && (
        <Button kind="outline" size="full" className="mt-2" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? CREWS_WORD.loading : list.isFetchNextPageError ? SHEET_WORD.tryAgain : CREWS_WORD.more}
        </Button>
      )}
    </section>
  );
}

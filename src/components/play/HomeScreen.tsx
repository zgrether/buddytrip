"use client";

import { Button } from "@/components/parts/Button";
import { GameRow, RecentRow } from "@/components/parts/GameRow";
import { SectionLabel } from "@/components/parts/SectionLabel";
import { showOverlay } from "@/hooks/useOverlay";
import { useAuthUser } from "@/lib/auth-context";
import { artOf } from "@/lib/gameArt";
import type { HomeItem } from "@/lib/home";
import { sheetById } from "@/lib/sheets/library";
import { trpc } from "@/lib/trpc-client";
import { dayWords, HOME_WORD, nameList, SHEET_WORD } from "@/lib/vocabulary";
import { gamePath, START } from "./paths";
import { TabScreen } from "./TabScreen";

const COLUMN = "flex w-full max-w-[680px] flex-col gap-1.5 max-xl:mx-auto";
/** Today where the reader is, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA");
/** What has a screen so far: a game on a score sheet. */
const playable = (i: HomeItem) => i.kind === "game" && !!i.sheet;
const nameOf = (i: HomeItem) => i.title ?? sheetById(i.sheet)?.name ?? "";

/** Home, at /: what's on, and the last few games. */
export function HomeScreen() {
  const user = useAuthUser();
  // Never an old copy: a game just finished has moved.
  const { data, error, refetch } = trpc.home.get.useQuery({ today: today() }, { enabled: !!user, staleTime: 0 });
  const current = data?.current.filter(playable) ?? [];
  const recent = data?.recent.filter(playable) ?? [];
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
            <GameRow key={g.id} href={gamePath(g.id)} art={artOf(g)} name={nameOf(g)} sub={nameList(g.players)} crew={g.crew?.color} />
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
          <div className="px-1"><SectionLabel>{HOME_WORD.recent}</SectionLabel></div>
          <ul>
            {recent.map((g) => (
              <li key={g.id} className="group"><RecentRow href={gamePath(g.id)} art={artOf(g)} name={nameOf(g)} crew={g.crew?.name} day={dayWords(new Date(g.at))} /></li>
            ))}
          </ul>
        </section>
      )}
    </TabScreen>
  );
}

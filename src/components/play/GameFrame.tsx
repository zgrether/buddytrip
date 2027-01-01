"use client";

import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { titleOf } from "@/lib/gameArt";
import { playedOf, type HomeItem } from "@/lib/home";
import { isGolf } from "@/lib/golf";
import { gameLockState } from "@/lib/gameLifecycle";
import { scoresFor } from "@/lib/playedGame";
import { trpc } from "@/lib/trpc-client";
import { SHEET_WORD } from "@/lib/vocabulary";
import type { AppRouter } from "@/server/router";
import { AfterButtons, Correcting, Result, SaveButtons } from "./Finished";
import { SheetIcons } from "./GameScreen";
import { GolfFinishedFrame } from "./GolfFinished";
import { GolfRound } from "./GolfRound";
import { useGolfSeen } from "./golfSeen";
import { useWayBack } from "./openedFrom";
import { gamePath, settingsPath } from "./paths";
import { ScoreSheet } from "./ScoreSheet";
import { Screen } from "./Screen";

/** How long before it says it's loading. Most games are in well before that. */
const SAY_AFTER_MS = 1000;
/** The game being opened, and since when: opened from Home, one of these is Home's and the next is the game's. */
let opening = { gameId: "", at: 0 };

/**
 * A game on its way: the real sheet at once, from what Home already has, so nothing moves when the rest is in
 * (GAME_LOOP.md, Part B). Opened by its address there's nothing to go on, and it's the same sheet with no names.
 *
 * `PlayFrame` draws it on the tap, because the game's own page is an answer from the server away.
 */
export function GameFrame({ gameId, known, onBack }: { gameId: string; known: HomeItem | null; onBack?: () => void }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const now = Date.now();
    if (opening.gameId !== gameId || now - opening.at > 10 * SAY_AFTER_MS) opening = { gameId, at: now };
    const timer = setTimeout(() => setLate(true), opening.at + SAY_AFTER_MS - now);
    return () => clearTimeout(timer);
  }, [gameId]);

  const seen = useGolfSeen(gameId);
  const game = playedOf(known);
  const golf = known ? isGolf(game) : !!seen;
  const waiting = { says: late ? SHEET_WORD.loading : null };
  const { isLocked: locked, isCorrecting: correcting } = gameLockState(game);
  const manage = !!known?.game?.manage;
  const mine = scoresFor(game, { manage, meId: known?.game?.meId ?? null });
  const back = useWayBack(gameId);
  return (
    <Screen title={nameOf(known)} crew={known?.crew?.color} back={back} onBack={onBack} right={known && <SheetIcons gameId={known.id} manage={manage} rules={!!known.game?.hasRules} crew={known.crew} mine={manage} />}>
      {golf ? (
        // A finished round's scores aren't on Home.
        (known ? locked : seen?.finished) ? <GolfFinishedFrame correct={manage} says={waiting.says} />
        : <GolfRound game={known ? game : { ...game, gameTypeId: seen!.format }} mayScore={(id) => !locked && mine(id)} onEnter={() => {}} onFinish={manage ? () => {} : undefined} cancel={{}} waiting={waiting} />
      ) : <ScoreSheet
        game={game}
        mayScore={(unitId) => !locked && mine(unitId)}
        onEnter={() => {}}
        onFinish={manage && !correcting ? () => {} : undefined}
        top={locked ? <Result game={{ ...game, finishedAt: known!.at }} /> : correcting && <Correcting />}
        foot={locked ? <AfterButtons correct={manage} /> : correcting && manage && <SaveButtons cancel={{}} />}
        waiting={waiting}
      />}
    </Screen>
  );
}

/** The same, on the game's own page, where what Home had is still in the cache. */
export function PageFrame({ gameId }: { gameId: string }) {
  const settings = usePathname() === settingsPath(gameId);
  const queries = useQueryClient();
  const [known] = useState(() => {
    const homes = queries.getQueriesData<inferRouterOutputs<AppRouter>["home"]["get"]>({ queryKey: getQueryKey(trpc.home.get) });
    return homes.flatMap(([, home]) => (home ? [...home.current, ...home.recent] : [])).find((i) => i.id === gameId) ?? null;
  });
  return settings ? <Screen title={nameOf(known)} back={gamePath(gameId)} crew={known?.crew?.color} /> : <GameFrame gameId={gameId} known={known} />;
}

const nameOf = (known: HomeItem | null) => (known ? titleOf({ ...known, name: known.title }) : "");

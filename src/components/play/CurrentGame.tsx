"use client";

import { useRouter } from "next/navigation";
import { GameRow } from "@/components/parts/GameRow";
import { StandingsLine } from "@/components/parts/StandingsLine";
import { artOf, titleOf } from "@/lib/gameArt";
import { isGolf } from "@/lib/golf";
import { standingsOf, type HomeItem } from "@/lib/home";
import { trpc } from "@/lib/trpc-client";
import { nameList } from "@/lib/vocabulary";
import { goToGame } from "./arriving";
import { gamePath } from "./paths";

/** How long a game read on a press waits to be opened. */
export const PRESS_MS = 3000;
/** What has a screen so far. */
export const playable = (i: HomeItem) => i.kind === "game" && (!!i.sheet || isGolf(i));
export const nameOf = (i: HomeItem) => titleOf({ ...i, name: i.title });

/** A live game's standings, and who's in it until there are any. */
function lineOf(item: HomeItem) {
  const standings = item.state === "active" && item.game && standingsOf(item);
  return standings ? <StandingsLine {...standings} /> : nameList(item.game?.players.map((p) => p.name) ?? []);
}

/** The game starts loading as the finger goes down, and is asked for once however often that happens. `onLeave` says where ‹ goes back to. */
export function useOpenGame(onLeave: (gameId: string) => void) {
  const utils = trpc.useUtils();
  const router = useRouter();
  return (game: HomeItem) => ({
    onPress: () => void utils.play.get.prefetch({ gameId: game.id }, { staleTime: PRESS_MS, gcTime: PRESS_MS }),
    onOpen: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      onLeave(game.id);
      goToGame(router, game);
    },
  });
}

/** A game that's on. Outside its crew it says which one. */
export const CurrentGame = ({ game, inCrew = false, ...opens }: { game: HomeItem; inCrew?: boolean } & ReturnType<ReturnType<typeof useOpenGame>>) => (
  <GameRow
    href={gamePath(game.id)} art={artOf(game)} name={nameOf(game)} live={game.state === "active"} line={lineOf(game)}
    crew={inCrew ? undefined : game.crew?.color} crewName={inCrew ? undefined : game.crew?.name} {...opens}
  />
);

"use client";

import { usePathname, useRouter } from "next/navigation";
import { closeOverlay, useOverlay } from "@/hooks/useOverlay";
import type { HomeItem } from "@/lib/home";
import { isGolf, type GolfFormat } from "@/lib/golf";
import { goToGame } from "./arriving";
import { GolfStart } from "./GolfStart";
import { rememberGolf } from "./golfSeen";
import { makingCrewFrom } from "./lastCrew";
import { startAt } from "./paths";
import { StartStep } from "./StartStep";
import { WhoStep } from "./WhoStep";

/** + Start, over whatever page it was opened on. A new page starts it afresh. */
export function StartLayer() {
  return <Layer key={usePathname()} />;
}

/** The game that was started, and whether a crew is made from it next. */
export type OnStarted = (game: HomeItem, newCrew: boolean) => void;

/** Twice: the first runs before the frame is drawn. */
const onceDrawn = (then: () => void) => requestAnimationFrame(() => requestAnimationFrame(then));

function Layer() {
  const { open } = useOverlay();
  const router = useRouter();
  const at = startAt(open);
  if (at?.step === "what") return <StartStep crewsOpen={at.crews} />;
  if (!at) return null;
  const onStarted: OnStarted = (game, newCrew) => {
    if (newCrew) makingCrewFrom(game.id);
    if (isGolf(game)) rememberGolf({ gameId: game.id, format: game.gameTypeId as GolfFormat, finished: false });
    // The bare page is drawn before it's left, so that it is what a swipe back shows (P2-22).
    closeOverlay(() => onceDrawn(() => goToGame(router, game)));
  };
  return at.step === "golf" ? <GolfStart on={at.on} crewId={at.crewId} onStarted={onStarted} /> : <WhoStep sheetId={at.sheetId} crewId={at.crewId} ask={at.ask} onStarted={onStarted} />;
}

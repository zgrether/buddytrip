"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { closeOverlay, showOverlay, useOverlay } from "@/hooks/useOverlay";
import type { GolfFormat } from "@/lib/golf";
import { GolfStart } from "./GolfStart";
import { rememberGolf } from "./golfSeen";
import { makingCrewFrom } from "./lastCrew";
import { CREW_NEW, gamePath, startAt, type StartAt } from "./paths";
import { StartStep } from "./StartStep";
import { WhoStep } from "./WhoStep";

/**
 * A game started to make a crew from: New crew opens once its page is there. Kept out here because Home and a game are in
 * different frames, and this layer is a new one in each.
 */
const making: { gameId: string | null } = { gameId: null };
function makeCrewIn(path: string) {
  if (!making.gameId || path !== gamePath(making.gameId)) return;
  making.gameId = null;
  showOverlay(CREW_NEW);
}

/** + Start, over whatever page it was opened on. A new page starts it afresh. */
export function StartLayer() {
  const path = usePathname();
  useEffect(() => makeCrewIn(path), [path]);
  return <Layer key={path} />;
}

export interface Started {
  format?: GolfFormat;
  newCrew: boolean;
}
function Layer() {
  const { open } = useOverlay();
  const router = useRouter();
  /** The step Start was tapped on, kept up until the new game is there. */
  const [started, setStarted] = useState<StartAt | null>(null);
  const at = startAt(open) ?? started;
  if (at?.step === "what") return <StartStep crewsOpen={at.crews} />;
  if (!at) return null;
  const onStarted = (gameId: string, { format, newCrew }: Started) => {
    setStarted(at);
    if (newCrew) {
      making.gameId = gameId;
      makingCrewFrom(gameId);
    }
    if (format) rememberGolf({ gameId, format, finished: false });
    closeOverlay(() => router.push(gamePath(gameId)));
  };
  return at.step === "golf" ? <GolfStart on={at.on} crewId={at.crewId} onStarted={onStarted} /> : <WhoStep sheetId={at.sheetId} crewId={at.crewId} ask={at.ask} onStarted={onStarted} />;
}

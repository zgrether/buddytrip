"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { closeOverlay, useOverlay } from "@/hooks/useOverlay";
import type { GolfFormat } from "@/lib/golf";
import { GolfStart } from "./GolfStart";
import { rememberGolf } from "./golfSeen";
import { gamePath, startAt, type StartAt } from "./paths";
import { StartStep } from "./StartStep";
import { WhoStep } from "./WhoStep";

/** + Start, over whatever page it was opened on. A new page starts it afresh. */
export function StartLayer() {
  return <Layer key={usePathname()} />;
}

function Layer() {
  const { open } = useOverlay();
  const router = useRouter();
  /** The step Start was tapped on, kept up until the new game is there. */
  const [started, setStarted] = useState<StartAt | null>(null);
  const at = startAt(open) ?? started;
  if (at?.step === "what") return <StartStep crewsOpen={at.crews} />;
  if (!at) return null;
  const onStarted = (gameId: string, format?: GolfFormat) => {
    setStarted(at);
    if (format) rememberGolf({ gameId, format, finished: false });
    closeOverlay(() => router.push(gamePath(gameId)));
  };
  return at.step === "golf" ? <GolfStart on={at.on} crewId={at.crewId} onStarted={onStarted} /> : <WhoStep sheetId={at.sheetId} crewId={at.crewId} onStarted={onStarted} />;
}
